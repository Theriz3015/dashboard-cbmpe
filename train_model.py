import pandas as pd
import numpy as np
from xgboost import XGBClassifier
import joblib
from pymongo import MongoClient
from datetime import datetime, timedelta
import random

# Conexão com MongoDB
client = MongoClient('mongodb://localhost:27017/')
db = client['dashboard_cbmpe']
collection = db['ocorrencias']

# Mapeamentos para encoding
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

classificacao_risco_encoder = {
    'Classe A (Sólidos Inflamáveis)': 0,
    'Classe B (Líquidos Inflamáveis)': 1,
    'Classe C (Gases Inflamáveis)': 2,
    'Classe D (Metais Combustíveis)': 3,
    'Classe K (Cozinhas)': 4,
    'Produto Não Classificado': 5
}

bairro_encoder = {
    'Boa Viagem': 0, 'Boa Vista': 1, 'Casa Amarela': 2, 'Caxangá': 3,
    'Cidade Universitária': 4, 'Ibura': 5, 'Ilha do Leite': 6, 'Imbiribeira': 7,
    'Iputinga': 8, 'Madalena': 9, 'Pina': 10, 'Recife Antigo': 11,
    'San Martin': 12, 'Santo Amaro': 13, 'Setúbal': 14, 'Várzea': 15
}

gravidade_encoder = {'Baixa': 0, 'Média': 1, 'Alta': 2, 'Crítica': 3}
turno_encoder = {'Manhã': 0, 'Tarde': 1, 'Noite': 2, 'Madrugada': 3}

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

# Gerar dados de exemplo se o banco estiver vazio
if collection.count_documents({}) == 0:
    print(" Gerando dados de exemplo para treinamento (Incêndios e Produtos Perigosos)...")
    
    dados_exemplo = []
    hoje = datetime.now()
    
    tipos_ocorrencia = list(tipo_ocorrencia_encoder.keys())[:-1]
    bairros = list(bairro_encoder.keys())
    gravidades = list(gravidade_encoder.keys())
    
    for i in range(250):
        data = hoje - timedelta(days=random.randint(0, 365))
        hora = random.randint(0, 23)
        minuto = random.randint(0, 59)
        data_hora = data.replace(hour=hora, minute=minuto, second=0).isoformat()
        
        tipo = random.choice(tipos_ocorrencia)
        bairro = random.choice(bairros)
        gravidade = random.choice(gravidades)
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
            'descricao': f'Ocorrência de {tipo.lower()} no bairro {bairro}',
            'status': 'Finalizada',
            'unidade_responsavel': f'GB-{random.randint(1, 8)}'
        })
    
    collection.insert_many(dados_exemplo)
    print(f" {len(dados_exemplo)} registros de exemplo inseridos no MongoDB")

# Coletar dados para treinamento
dados = list(collection.find({}))

if len(dados) > 0:
    print(f" Coletando {len(dados)} registros para treinamento...")
    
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
            print(f" Dados incompletos: {e}")
            continue
    
    if df_data:
        df = pd.DataFrame(df_data)
        print(f" Total de registros válidos: {len(df)}")
        
        # Análise descritiva
        print(f"\n Análise Descritiva dos Dados:")
        print(f"Distribuição de Gravidade:")
        print(df['gravidade'].value_counts())
        print(f"\nTipos de Ocorrência mais comuns:")
        print(df['tipo_ocorrencia'].value_counts().head(10))
        print(f"\nClassificação de Risco mais frequente:")
        print(df['classificacao_risco'].value_counts())
        
        # Verificar se temos dados suficientes
        if len(df) >= 50:
            # Separar features e target
            X = df[['tipo_ocorrencia', 'classificacao_risco', 'bairro', 'turno', 'vitimas', 'area_afetada', 'feriado']]
            y = df['gravidade']
            
            print(f"\n🔧 Features utilizadas no modelo:")
            for i, feature in enumerate(X.columns, 1):
                print(f"{i}. {feature}")
            
            # Treinar modelo
            from sklearn.model_selection import train_test_split
            
            X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
            
            modelo = XGBClassifier(
                n_estimators=150,
                max_depth=7,
                learning_rate=0.1,
                random_state=42,
                objective='multi:softprob',
                num_class=4,
                eval_metric='mlogloss'
            )
            
            print("\n Treinando modelo XGBoost para Incêndios e Produtos Perigosos...")
            modelo.fit(X_train, y_train)
            
            # Salvar modelo
            joblib.dump(modelo, 'modelo_xgboost.joblib')
            print(" Modelo XGBoost treinado e salvo com sucesso!")
            
            # Avaliar modelo
            from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
            
            y_pred = modelo.predict(X_test)
            accuracy = accuracy_score(y_test, y_pred)
            
            print(f"\n Resultados do Treinamento:")
            print(f"Acurácia do modelo: {accuracy:.2%}")
            
            print("\n Relatório de Classificação Detalhado:")
            print(classification_report(y_test, y_pred, 
                                        target_names=['Baixa', 'Média', 'Alta', 'Crítica'],
                                        digits=3))
            
            # Matriz de confusão
            cm = confusion_matrix(y_test, y_pred)
            print("\n Matriz de Confusão:")
            print("      Baixa  Média   Alta   Crítica")
            for i, row in enumerate(cm):
                label = ['Baixa', 'Média', 'Alta', 'Crítica'][i]
                print(f"{label}: {row}")
            
            # Mostrar importância das features
            print("\n Importância das Variáveis (XGBoost):")
            feature_importance = modelo.feature_importances_
            
            # Criar DataFrame para melhor visualização
            importance_df = pd.DataFrame({
                'Feature': X.columns,
                'Importance': feature_importance,
                'Importance_%': (feature_importance / feature_importance.sum()) * 100
            })
            importance_df = importance_df.sort_values('Importance_%', ascending=False)
            
            print(importance_df.to_string(index=False))
            
            # Traduzir features para português
            feature_translation = {
                'tipo_ocorrencia': 'Tipo de Ocorrência',
                'classificacao_risco': 'Classificação de Risco',
                'bairro': 'Bairro',
                'turno': 'Turno',
                'vitimas': 'Número de Vítimas',
                'area_afetada': 'Área Afetada (m²)',
                'feriado': 'Fim de Semana/Feriado'
            }
            
            print("\n Importância Normalizada (%):")
            for feature, importance in zip(X.columns, feature_importance):
                importancia_percent = (importance / feature_importance.sum()) * 100
                nome_traduzido = feature_translation.get(feature, feature)
                print(f"• {nome_traduzido}: {importancia_percent:.2f}%")
            
            print("\n Modelo pronto para uso no Dashboard CBMPE!")
            print(" Funcionalidades do modelo:")
            print("1. Previsão de gravidade de ocorrências")
            print("2. Identificação dos fatores mais importantes")
            print("3. Recomendações de recursos e procedimentos")
            print("4. Análise preditiva para planejamento operacional")
                
        else:
            print(f" Dados insuficientes para treinar o modelo. Necessário no mínimo 50, temos {len(df)}.")
            print("Execute novamente após popular o banco com mais dados.")
    else:
        print(" Nenhum dado válido encontrado no banco.")
else:
    print(" Nenhum dado no banco de dados.")