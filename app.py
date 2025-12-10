from flask import Flask, request, jsonify, render_template
from flask_cors import CORS
from datetime import datetime, timedelta
import joblib
import pandas as pd
import numpy as np
from pymongo import MongoClient
import json
from bson import json_util
from bson.objectid import ObjectId
import random

app = Flask(__name__)
CORS(app)

# Conexão com MongoDB
client = MongoClient('mongodb://localhost:27017/', serverSelectionTimeoutMS=5000)
db = client['dashboard_cbmpe']
collection = db['ocorrencias']

# Carregar modelo XGBoost
try:
    modelo = joblib.load('modelo_xgboost.joblib')
    print(" Modelo XGBoost carregado com sucesso!")
except:
    print(" Modelo não encontrado. Execute train_model.py primeiro.")
    modelo = None

# Variáveis para encoding - CBMPE (Foco em Incêndios e Produtos Perigosos)
tipo_ocorrencia_encoder = {
    'Incêndio em Edificação Residencial': 0,
    'Incêndio em Edificação Comercial': 1,
    'Incêndio em Veículo': 2,
    'Incêndio em Área Verde': 3,
    'Incêndio Florestal': 4,
    'Incêndio em Depósito': 5,
    'Vazamento de Gás (GLP/GN)': 6,
    'Vazamento de Produto Químico': 7,
    'Emergência com Produtos Inflamáveis': 8,
    'Emergência com Corrosivos': 9,
    'Emergência com Tóxicos': 10,
    'Emergência com Radioativos': 11,
    'Combustível Derramado': 12,
    'Produto Químico Desconhecido': 13,
    'Outros': 14
}

# Classificação de risco (baseado na NR-20 e Ficha de Emergência)
classificacao_risco_encoder = {
    'Classe A (Sólidos Inflamáveis)': 0,
    'Classe B (Líquidos Inflamáveis)': 1,
    'Classe C (Gases Inflamáveis)': 2,
    'Classe D (Metais Combustíveis)': 3,
    'Classe K (Cozinhas)': 4,
    'Produto Não Classificado': 5
}

# Bairros de Recife
bairro_encoder = {
    'Boa Viagem': 0,
    'Boa Vista': 1,
    'Casa Amarela': 2,
    'Caxangá': 3,
    'Cidade Universitária': 4,
    'Ibura': 5,
    'Ilha do Leite': 6,
    'Imbiribeira': 7,
    'Iputinga': 8,
    'Madalena': 9,
    'Pina': 10,
    'Recife Antigo': 11,
    'San Martin': 12,
    'Santo Amaro': 13,
    'Setúbal': 14,
    'Várzea': 15,
    'Afogados': 16,
    'Areias': 17,
    'Campo Grande': 18,
    'Casa Forte': 19,
    'Derby': 20,
    'Espinheiro': 21,
    'Graças': 22,
    'Jaqueira': 23,
    'Paissandu': 24,
    'Rosarinho': 25,
    'Santana': 26,
    'Tamarineira': 27
}

gravidade_encoder = {'Baixa': 0, 'Média': 1, 'Alta': 2, 'Crítica': 3}
turno_encoder = {'Manhã': 0, 'Tarde': 1, 'Noite': 2, 'Madrugada': 3}

# Decoders para visualização
tipo_ocorrencia_decoder = {v: k for k, v in tipo_ocorrencia_encoder.items()}
classificacao_risco_decoder = {v: k for k, v in classificacao_risco_encoder.items()}
bairro_decoder = {v: k for k, v in bairro_encoder.items()}
gravidade_decoder = {v: k for k, v in gravidade_encoder.items()}
turno_decoder = {v: k for k, v in turno_encoder.items()}

# Cores para tipos de ocorrência
cores_tipos = {
    'Incêndio em Edificação Residencial': '#FF6B6B',
    'Incêndio em Edificação Comercial': '#FF8A65',
    'Incêndio em Veículo': '#FFD54F',
    'Incêndio em Área Verde': '#81C784',
    'Incêndio Florestal': '#4CAF50',
    'Incêndio em Depósito': '#A1887F',
    'Vazamento de Gás (GLP/GN)': '#FF9800',
    'Vazamento de Produto Químico': '#F44336',
    'Emergência com Produtos Inflamáveis': '#E53935',
    'Emergência com Corrosivos': '#8E24AA',
    'Emergência com Tóxicos': '#3949AB',
    'Emergência com Radioativos': '#00897B',
    'Combustível Derramado': '#5D4037',
    'Produto Químico Desconhecido': '#607D8B',
    'Outros': '#BDBDBD'
}

@app.route('/')
def index():
    return render_template('index.html')

# API Endpoints - CBMPE (Incêndios e Produtos Perigosos)
@app.route('/api/ocorrencias', methods=['GET'])
def get_ocorrencias():
    try:
        data_inicio = request.args.get('data_inicio')
        data_fim = request.args.get('data_fim')
        tipo = request.args.get('tipo')
        gravidade = request.args.get('gravidade')
        classificacao_risco = request.args.get('classificacao_risco')
        
        query = {}
        if data_inicio and data_fim:
            query['data_hora'] = {
                '$gte': data_inicio + 'T00:00:00',
                '$lte': data_fim + 'T23:59:59'
            }
        if tipo:
            query['tipo_ocorrencia'] = tipo
        if gravidade:
            query['gravidade'] = gravidade
        if classificacao_risco:
            query['classificacao_risco'] = classificacao_risco
        
        ocorrencias = list(collection.find(query).sort('data_hora', -1).limit(200))
        return json.loads(json_util.dumps(ocorrencias))
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/ocorrencias', methods=['POST'])
def add_ocorrencia():
    try:
        data = request.json
        data['data_registro'] = datetime.now().isoformat()
        
        # Validar dados obrigatórios
        required_fields = ['data_hora', 'tipo_ocorrencia', 'bairro', 'gravidade', 'vitimas']
        for field in required_fields:
            if field not in data:
                return jsonify({'error': f'Campo obrigatório faltando: {field}'}), 400
        
        # Adicionar classificação de risco baseada no tipo
        if 'classificacao_risco' not in data:
            data['classificacao_risco'] = obter_classificacao_risco(data['tipo_ocorrencia'])
        
        result = collection.insert_one(data)
        return jsonify({
            'message': 'Ocorrência registrada com sucesso',
            'id': str(result.inserted_id)
        }), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def obter_classificacao_risco(tipo_ocorrencia):
    """Determina a classificação de risco baseada no tipo de ocorrência"""
    classificacoes = {
        'Incêndio em Edificação Residencial': 'Classe A (Sólidos Inflamáveis)',
        'Incêndio em Edificação Comercial': 'Classe A (Sólidos Inflamáveis)',
        'Incêndio em Veículo': 'Classe B (Líquidos Inflamáveis)',
        'Incêndio Florestal': 'Classe A (Sólidos Inflamáveis)',
        'Vazamento de Gás (GLP/GN)': 'Classe C (Gases Inflamáveis)',
        'Vazamento de Produto Químico': 'Produto Não Classificado',
        'Emergência com Produtos Inflamáveis': 'Classe B (Líquidos Inflamáveis)',
        'Emergência com Corrosivos': 'Produto Não Classificado',
        'Combustível Derramado': 'Classe B (Líquidos Inflamáveis)'
    }
    return classificacoes.get(tipo_ocorrencia, 'Produto Não Classificado')

@app.route('/api/estatisticas', methods=['GET'])
def get_estatisticas():
    try:
        # Estatísticas básicas
        total_ocorrencias = collection.count_documents({})
        
        # Ocorrências hoje
        hoje = datetime.now().date()
        ocorrencias_hoje = collection.count_documents({
            'data_hora': {
                '$gte': hoje.isoformat() + 'T00:00:00',
                '$lte': hoje.isoformat() + 'T23:59:59'
            }
        })
        
        # Distribuição por tipo de ocorrência (Incêndios vs Produtos Perigosos)
        pipeline_tipo = [
            {'$group': {'_id': '$tipo_ocorrencia', 'count': {'$sum': 1}}},
            {'$sort': {'count': -1}}
        ]
        tipos_ocorrencia = list(collection.aggregate(pipeline_tipo))
        
        # Distribuição por classificação de risco
        pipeline_risco = [
            {'$group': {'_id': '$classificacao_risco', 'count': {'$sum': 1}}},
            {'$sort': {'count': -1}}
        ]
        classificacoes_risco = list(collection.aggregate(pipeline_risco))
        
        # Distribuição por gravidade
        pipeline_gravidade = [
            {'$group': {'_id': '$gravidade', 'count': {'$sum': 1}}},
            {'$sort': {'count': -1}}
        ]
        gravidades = list(collection.aggregate(pipeline_gravidade))
        
        # Distribuição por bairro (top 10)
        pipeline_bairro = [
            {'$group': {'_id': '$bairro', 'count': {'$sum': 1}}},
            {'$sort': {'count': -1}},
            {'$limit': 10}
        ]
        bairros = list(collection.aggregate(pipeline_bairro))
        
        # Total de vítimas
        pipeline_vitimas = [
            {'$group': {'_id': None, 'total_vitimas': {'$sum': '$vitimas'}}}
        ]
        vitimas_result = list(collection.aggregate(pipeline_vitimas))
        total_vitimas = vitimas_result[0]['total_vitimas'] if vitimas_result else 0
        
        # Média de tempo de resposta
        pipeline_tempo = [
            {'$group': {'_id': None, 'media_tempo': {'$avg': '$tempo_resposta'}}}
        ]
        tempo_result = list(collection.aggregate(pipeline_tempo))
        media_tempo = tempo_result[0]['media_tempo'] if tempo_result else 0
        
        # Ocorrências por turno
        pipeline_turno = [
            {'$group': {'_id': '$turno', 'count': {'$sum': 1}}},
            {'$sort': {'count': -1}}
        ]
        turnos = list(collection.aggregate(pipeline_turno))
        
        # Área total afetada (em m²)
        pipeline_area = [
            {'$group': {'_id': None, 'area_total': {'$sum': '$area_afetada'}}}
        ]
        area_result = list(collection.aggregate(pipeline_area))
        area_total = area_result[0]['area_total'] if area_result else 0
        
        return jsonify({
            'total_ocorrencias': total_ocorrencias,
            'ocorrencias_hoje': ocorrencias_hoje,
            'tipos_ocorrencia': json.loads(json_util.dumps(tipos_ocorrencia)),
            'classificacoes_risco': json.loads(json_util.dumps(classificacoes_risco)),
            'gravidades': json.loads(json_util.dumps(gravidades)),
            'bairros': json.loads(json_util.dumps(bairros)),
            'total_vitimas': total_vitimas,
            'media_tempo_resposta': float(media_tempo),
            'turnos': json.loads(json_util.dumps(turnos)),
            'area_total_afetada': float(area_total),
            'cores_tipos': cores_tipos
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/tendencia', methods=['GET'])
def get_tendencia():
    try:
        # Últimos 7 dias
        fim = datetime.now()
        inicio = fim - timedelta(days=7)
        
        pipeline = [
            {
                '$match': {
                    'data_hora': {
                        '$gte': inicio.isoformat(),
                        '$lte': fim.isoformat()
                    }
                }
            },
            {
                '$group': {
                    '_id': {
                        '$dateToString': {
                            'format': '%Y-%m-%d',
                            'date': {'$toDate': '$data_hora'}
                        }
                    },
                    'count': {'$sum': 1},
                    'vitimas': {'$sum': '$vitimas'},
                    'area_afetada': {'$sum': '$area_afetada'}
                }
            },
            {'$sort': {'_id': 1}}
        ]
        
        tendencia = list(collection.aggregate(pipeline))
        
        # Preencher dias sem ocorrências
        datas_completas = []
        for i in range(7):
            data = (inicio + timedelta(days=i)).date().isoformat()
            encontrado = False
            for item in tendencia:
                if item['_id'] == data:
                    datas_completas.append(item)
                    encontrado = True
                    break
            if not encontrado:
                datas_completas.append({'_id': data, 'count': 0, 'vitimas': 0, 'area_afetada': 0})
        
        return jsonify({
            'tendencia': json.loads(json_util.dumps(datas_completas))
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/modelo/importancia', methods=['GET'])
def get_importancia():
    if modelo is None:
        return jsonify({'error': 'Modelo não disponível'}), 500
    
    try:
        # Importância das variáveis
        feature_importance = modelo.feature_importances_
        features = ['tipo_ocorrencia', 'classificacao_risco', 'bairro', 'turno', 'vitimas', 'area_afetada']
        
        # Normalizar importância
        importance_normalized = feature_importance / feature_importance.sum()
        
        importancia = []
        for feature, importance in zip(features, importance_normalized):
            importancia.append({
                'feature': feature,
                'importance': float(importance)
            })
        
        # Ordenar por importância
        importancia.sort(key=lambda x: x['importance'], reverse=True)
        
        return jsonify({
            'importancia': importancia,
            'modelo_treinado': True
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def obter_recomendacoes(gravidade, tipo_ocorrencia, classificacao_risco):
    """Retorna recomendações específicas baseadas na gravidade, tipo e classificação"""
    
    # Recomendações gerais por gravidade
    recomendacoes_gerais = {
        'Baixa': 'Despachar 1 viatura ABT, 3 bombeiros. Isolamento de 50m.',
        'Média': 'Despachar 2 viaturas (ABT + Auto Bomba), 6 bombeiros. Isolamento de 100m.',
        'Alta': 'Despachar 3+ viaturas (ABT + Auto Bomba + CIPA), 9+ bombeiros. Isolamento de 200m.',
        'Crítica': 'Despachar 4+ viaturas, 12+ bombeiros, Unidade de Comando. Isolamento de 500m.'
    }
    
    # Recursos específicos por tipo
    recursos_por_tipo = {
        'Incêndio em Edificação Residencial': ['Mangueiras 1.5" e 2.5"', 'Escadas', 'Ventiladores', 'EPI completo', 'Kit resgate'],
        'Incêndio Florestal': ['Motosserras', 'Abafadores', 'Pulverizadores', 'Equipe terrestre', 'Bomba costal'],
        'Vazamento de Gás (GLP/GN)': ['Detector de gás', 'Ventiladores', 'Kit vazamento', 'EPI químico', 'Espuma'],
        'Vazamento de Produto Químico': ['EPI nível B/C', 'Kit absorvente', 'Contêiner de contenção', 'Bombas de transferência'],
        'Emergência com Produtos Inflamáveis': ['Espuma AFFF', 'Extintores', 'Lança monitor', 'Barreiras de contenção']
    }
    
    # Procedimentos por classificação de risco
    procedimentos_por_risco = {
        'Classe A (Sólidos Inflamáveis)': ['Usar água em jato sólido', 'Remover materiais combustíveis próximos', 'Resfriar estruturas adjacentes'],
        'Classe B (Líquidos Inflamáveis)': ['Usar espuma AFFF', 'Não usar água em jato direto', 'Contenção do produto'],
        'Classe C (Gases Inflamáveis)': ['Ventilação natural ou forçada', 'Eliminar fontes de ignição', 'Controle do vazamento'],
        'Classe D (Metais Combustíveis)': ['Usar pó químico especial', 'Não usar água', 'Isolamento total'],
        'Produto Não Classificado': ['Consultar ficha de emergência', 'Isolamento máximo', 'Aguardar especialista']
    }
    
    # Determinar recursos
    # Adicionamos verificação para gravidade_encoder caso não esteja global
    nivel_gravidade = gravidade_encoder.get(gravidade, 1) if 'gravidade_encoder' in globals() else 1
    recursos = []
    recursos.extend(['Viatura ABT', f'Equipe {3 + nivel_gravidade * 3} bombeiros', 'Comunicação rádio'])
    
    if tipo_ocorrencia in recursos_por_tipo:
        recursos.extend(recursos_por_tipo[tipo_ocorrencia])
    
    # Determinar procedimentos
    procedimentos = []
    if classificacao_risco in procedimentos_por_risco:
        procedimentos.extend(procedimentos_por_risco[classificacao_risco])
    procedimentos.extend(['Isolamento da área', 'Controle de acesso', 'Avaliação contínua'])
    
    return {
        'geral': recomendacoes_gerais.get(gravidade, 'Avaliar situação'),
        'recursos': recursos,
        'procedimentos': procedimentos
    }

@app.route('/api/predizer/gravidade', methods=['POST'])
def predizer_gravidade():
    if modelo is None:
        return jsonify({'error': 'Modelo não disponível'}), 500
    
    try:
        data = request.json
        
        # 1. CORREÇÃO DA DATA (Remove o "Z" se existir)
        data_str = data.get('data_hora', datetime.now().isoformat())
        if data_str.endswith('Z'):
            data_str = data_str[:-1]  # Remove o último caractere 'Z'
        
        try:
            data_hora = datetime.fromisoformat(data_str)
        except ValueError:
            # Fallback se o formato for inválido, usa data atual
            data_hora = datetime.now()

        # 2. DEFINIÇÃO EXPLÍCITA DE TODAS AS VARIÁVEIS
        tipo = tipo_ocorrencia_encoder.get(data.get('tipo_ocorrencia', 'Incêndio em Edificação Residencial'), 0)
        classificacao = classificacao_risco_encoder.get(data.get('classificacao_risco', 'Classe A (Sólidos Inflamáveis)'), 0)
        bairro = bairro_encoder.get(data.get('bairro', 'Boa Viagem'), 0)
        
        # Turno (Lógica corrigida)
        turno_nome = data.get('turno')
        if not turno_nome:
            hora = data_hora.hour
            if 6 <= hora < 12: turno_nome = 'Manhã'
            elif 12 <= hora < 18: turno_nome = 'Tarde'
            elif 18 <= hora < 24: turno_nome = 'Noite'
            else: turno_nome = 'Madrugada'
        turno = turno_encoder.get(turno_nome, 1)

        vitimas = int(data.get('vitimas', 0))
        area_afetada = float(data.get('area_afetada', 0))
        
        # 3. CORREÇÃO DO FERIADO (Garante que a variável existe)
        # 5 = Sábado, 6 = Domingo
        feriado = 1 if data_hora.weekday() >= 5 else 0
        
        # Criar array de features
        features = np.array([[tipo, classificacao, bairro, turno, vitimas, area_afetada, feriado]])
        
        # Fazer predição
        predicao = modelo.predict(features)[0]
        probabilidades = modelo.predict_proba(features)[0]
        
        # Decodificar predição
        gravidade_predita = gravidade_decoder.get(predicao, 'Média')
        
        # Criar resposta com probabilidades
        probabilidades_dict = {}
        for i, prob in enumerate(probabilidades):
            gravidade_label = gravidade_decoder.get(i, f'Nível {i}')
            probabilidades_dict[gravidade_label] = float(prob)
        
        # Recomendações
        recomendacoes = obter_recomendacoes(gravidade_predita, 
                                          data.get('tipo_ocorrencia'), 
                                          data.get('classificacao_risco'))
        
        return jsonify({
            'predicao': gravidade_predita,
            'probabilidades': probabilidades_dict,
            'confianca': float(max(probabilidades)),
            'recomendacao': recomendacoes['geral'],
            'codigo_operacao': f'CBMPE-OP-{datetime.now().strftime("%Y%m%d-%H%M")}',
            'recursos_sugeridos': recomendacoes['recursos'],
            'procedimentos': recomendacoes['procedimentos']
        })

    except Exception as e:
        print(f"Erro na predição: {str(e)}") # Log no terminal para debug
        return jsonify({'error': f"Erro interno: {str(e)}"}), 500

@app.route('/api/train', methods=['POST'])
def train_model():
    try:
        # Coletar dados do MongoDB
        dados = list(collection.find({}))
        
        if len(dados) < 20:
            return jsonify({'error': 'Dados insuficientes para treinamento'}), 400
        
        # Converter para DataFrame
        df_data = []
        for doc in dados:
            try:
                # Extrair turno da hora
                data_hora = datetime.fromisoformat(doc['data_hora'])
                hora = data_hora.hour
                if 6 <= hora < 12:
                    turno = 'Manhã'
                elif 12 <= hora < 18:
                    turno = 'Tarde'
                elif 18 <= hora < 24:
                    turno = 'Noite'
                else:
                    turno = 'Madrugada'
                
                # Verificar se é fim de semana
                feriado = 1 if data_hora.weekday() >= 5 else 0
                
                df_data.append({
                    'tipo_ocorrencia': tipo_ocorrencia_encoder.get(doc['tipo_ocorrencia'], 14),
                    'classificacao_risco': classificacao_risco_encoder.get(doc.get('classificacao_risco', 'Produto Não Classificado'), 5),
                    'bairro': bairro_encoder.get(doc['bairro'], 0),
                    'gravidade': gravidade_encoder.get(doc['gravidade'], 1),
                    'turno': turno_encoder.get(turno, 1),
                    'vitimas': int(doc['vitimas']),
                    'area_afetada': float(doc.get('area_afetada', 0)),
                    'feriado': feriado
                })
            except KeyError as e:
                print(f"Dados incompletos: {e}")
                continue
        
        df = pd.DataFrame(df_data)
        
        # Separar features e target (gravidade como target)
        X = df[['tipo_ocorrencia', 'classificacao_risco', 'bairro', 'turno', 'vitimas', 'area_afetada', 'feriado']]
        y = df['gravidade']
        
        # Treinar modelo
        from xgboost import XGBClassifier
        from sklearn.model_selection import train_test_split
        
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
        
        global modelo
        modelo = XGBClassifier(
            n_estimators=100,
            max_depth=6,
            learning_rate=0.1,
            random_state=42,
            objective='multi:softprob',
            num_class=4
        )
        modelo.fit(X_train, y_train)
        
        # Salvar modelo
        joblib.dump(modelo, 'modelo_xgboost.joblib')
        
        # Calcular métricas
        from sklearn.metrics import accuracy_score
        y_pred = modelo.predict(X_test)
        accuracy = accuracy_score(y_test, y_pred)
        
        return jsonify({
            'message': ' Modelo treinado com sucesso!',
            'accuracy': float(accuracy),
            'samples': len(df),
            'features': list(X.columns),
            'target_distribution': y.value_counts().to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/dados/seed', methods=['POST'])
def seed_data():
    """Popular banco com dados de exemplo do CBMPE (Incêndios e Produtos Perigosos)"""
    try:
        # Dados de exemplo realistas para CBMPE
        dados_exemplo = []
        hoje = datetime.now()
        
        tipos_ocorrencia = list(tipo_ocorrencia_encoder.keys())[:-1]
        bairros = list(bairro_encoder.keys())[:15]
        gravidades = list(gravidade_encoder.keys())
        classificacoes = list(classificacao_risco_encoder.keys())
        
        for i in range(150):
            data = hoje - timedelta(days=random.randint(0, 180))
            hora = random.randint(0, 23)
            minuto = random.randint(0, 59)
            data_hora = data.replace(hour=hora, minute=minuto, second=0).isoformat()
            
            tipo = random.choice(tipos_ocorrencia)
            bairro = random.choice(bairros)
            gravidade = random.choice(
                gravidades, 
                weights=[0.40, 0.30, 0.20, 0.10], 
                k=1
            )[0]
            
            # Determinar classificação de risco baseada no tipo
            classificacao = obter_classificacao_risco(tipo)
            
            # Número de vítimas baseado na gravidade
            if gravidade == 'Baixa':
                vitimas = random.randint(0, 1)
                tempo_resposta = random.uniform(5, 15)
                area_afetada = random.uniform(10, 50)
            elif gravidade == 'Média':
                vitimas = random.randint(1, 3)
                tempo_resposta = random.uniform(8, 20)
                area_afetada = random.uniform(50, 200)
            elif gravidade == 'Alta':
                vitimas = random.randint(3, 6)
                tempo_resposta = random.uniform(10, 25)
                area_afetada = random.uniform(200, 1000)
            else:  # Crítica
                vitimas = random.randint(6, 15)
                tempo_resposta = random.uniform(12, 30)
                area_afetada = random.uniform(1000, 5000)
            
            # Determinar turno
            if 6 <= hora < 12:
                turno = 'Manhã'
            elif 12 <= hora < 18:
                turno = 'Tarde'
            elif 18 <= hora < 24:
                turno = 'Noite'
            else:
                turno = 'Madrugada'
            
            dados_exemplo.append({
                'data_hora': data_hora,
                'tipo_ocorrencia': tipo,
                'classificacao_risco': classificacao,
                'bairro': bairro,
                'gravidade': gravidade,
                'vitimas': vitimas,
                'area_afetada': round(area_afetada, 2),
                'tempo_resposta': round(tempo_resposta, 2),
                'turno': turno,
                'localizacao': {
                    'lat': -8.05 + random.uniform(-0.05, 0.05),
                    'lng': -34.88 + random.uniform(-0.05, 0.05)
                },
                'descricao': f'Ocorrência de {tipo.lower()} no bairro {bairro}. Classificação: {classificacao}',
                'status': 'Finalizada',
                'unidade_responsavel': f'GB-{random.randint(1, 8)}',
                'data_registro': datetime.now().isoformat()
            })
        
        # Inserir dados
        if collection.count_documents({}) == 0:
            collection.insert_many(dados_exemplo)
            return jsonify({
                'message': f' {len(dados_exemplo)} registros de exemplo inseridos (Incêndios e Produtos Perigosos)',
                'total': collection.count_documents({})
            })
        else:
            return jsonify({
                'message': f'⚠️ Banco já possui {collection.count_documents({})} registros',
                'total': collection.count_documents({})
            })
    except Exception as e:
        return jsonify({'error': str(e)}), 500
 
@app.route('/api/ocorrencias/delete', methods=['POST'])
def delete_ocorrencia():
    try:
        data = request.json
        oid = data.get('id')
        if not oid:
            return jsonify({'error': 'ID não fornecido'}), 400
            
        result = collection.delete_one({'_id': ObjectId(oid)})
        
        if result.deleted_count > 0:
            return jsonify({'message': 'Ocorrência removida com sucesso'})
        else:
            return jsonify({'error': 'Ocorrência não encontrada'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500 

if __name__ == '__main__':
    app.run(debug=True, port=5000)
 