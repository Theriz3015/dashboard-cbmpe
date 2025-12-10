// static/js/app.js - Dashboard CBMPE (Incêndios e Produtos Perigosos)

// Variáveis globais
let chartTipos, chartRiscos, chartImportancia, chartTendencia, chartBairros;
let ocorrenciasData = [];
const API_BASE = 'http://localhost:5000/api';

// Inicializar aplicação
document.addEventListener('DOMContentLoaded', function() {
    init();
    atualizarHora();
    setInterval(atualizarHora, 1000);
    setInterval(carregarDados, 30000); 
    
    
});

async function init() {
    // Carregar dados iniciais
    await carregarDados();
    await carregarEstatisticas();
    await carregarImportancia();
    await carregarTendencia();
    
    // Configurar eventos
    configurarEventos();
    
    // Popular banco com dados de exemplo (apenas se vazio)
    try {
        const response = await fetch(`${API_BASE}/estatisticas`);
        const stats = await response.json();
        if (stats.total_ocorrencias === 0) {
            if (confirm('Banco de dados vazio. Deseja popular com dados de exemplo (Incêndios e Produtos Perigosos)?')) {
                await seedData();
            }
        }
    } catch (error) {
        console.error('Erro ao verificar banco:', error);
    }
}

// Atualizar hora atual
function atualizarHora() {
    const agora = new Date();
    const horaFormatada = agora.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
    const dataFormatada = agora.toLocaleDateString('pt-BR', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    
    document.getElementById('hora-atual').innerHTML = `
        <div style="font-size: 2rem; font-weight: bold; color: #FFD700;">${horaFormatada}</div>
        <div style="font-size: 0.9rem; opacity: 0.9;">${dataFormatada}</div>
    `;
}

// Carregar dados principais
async function carregarDados() {
    try {
        // Carregar ocorrências
        const response = await fetch(`${API_BASE}/ocorrencias`);
        ocorrenciasData = await response.json();
        atualizarTabelaOcorrencias();
        
        // Carregar estatísticas
        await carregarEstatisticas();
        
        // Atualizar gráficos
        atualizarGraficos();
        
        // Verificar ocorrências críticas recentes
        verificarOcorrenciasCriticas();
        
    } catch (error) {
        console.error('Erro ao carregar dados:', error);
        showAlert(' Erro ao conectar com o servidor. Verifique se o Flask está rodando.', 'error');
    }
}

// Carregar estatísticas
async function carregarEstatisticas() {
    try {
        const response = await fetch(`${API_BASE}/estatisticas`);
        const stats = await response.json();
        
        // Atualizar cards (apenas se os elementos existirem)
        const updateCard = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.querySelector('.stat-number').textContent = value;
        };

        updateCard('total-casos', stats.total_ocorrencias.toLocaleString());
        updateCard('ocorrencias-hoje', stats.ocorrencias_hoje);
        updateCard('total-vitimas', stats.total_vitimas);
        updateCard('tempo-medio', `${stats.media_tempo_resposta?.toFixed(1) || '0.0'} min`);
        updateCard('area-total', `${stats.area_total_afetada?.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) || '0'} m²`);
        
        // Função auxiliar segura para atualizar gráficos
        const atualizarGraficoSeguro = (canvasId, dados, funcaoCriarGrafico) => {
            const canvas = document.getElementById(canvasId);
            
            if (dados && dados.length > 0) {
                // Se tem dados e o canvas existe, desenha
                if (canvas) {
                    funcaoCriarGrafico();
                } else {
                    // Se tem dados mas o canvas sumiu (foi substituído pelo aviso antes),
                    // infelizmente precisamos recarregar a página ou recriar o elemento.
                    // Para a apresentação, o usuário dará F5 se necessário.
                    console.log(`Canvas ${canvasId} não encontrado (provavelmente substituído por aviso).`);
                }
            } else {
                // Se NÃO tem dados, mostramos o aviso, mas SÓ SE o canvas ainda estiver lá
                // Isso impede o erro de tentar substituir o que já foi substituído
                if (canvas) {
                    canvas.parentElement.innerHTML = '<div class="alert alert-info" style="margin-top: 20px;">Sem dados para exibir gráfico</div>';
                }
            }
        };

        // Aplica a lógica segura para todos os gráficos
        atualizarGraficoSeguro('chart-tipos', stats.tipos_ocorrencia, 
            () => criarGraficoTipos(stats.tipos_ocorrencia, stats.cores_tipos || {}));

        atualizarGraficoSeguro('chart-riscos', stats.classificacoes_risco, 
            () => criarGraficoRiscos(stats.classificacoes_risco));

        atualizarGraficoSeguro('chart-bairros', stats.bairros, 
            () => criarGraficoBairros(stats.bairros));

        // Gráfico de Turnos (se existir a função no seu código original)
        if (typeof criarGraficoTurnos === 'function') {
             atualizarGraficoSeguro('chart-turnos', stats.turnos, 
                () => criarGraficoTurnos(stats.turnos));
        }
        
    } catch (error) {
        console.error('Erro ao carregar estatísticas:', error);
        // Comentei o alerta para não ficar pipocando na tela se der erro silencioso
        // showAlert('⚠️ Erro ao carregar estatísticas', 'warning');
    }
}

// Carregar importância das variáveis
async function carregarImportancia() {
    try {
        const response = await fetch(`${API_BASE}/modelo/importancia`);
        const data = await response.json();
        
        if (data.modelo_treinado && data.importancia) {
            criarGraficoImportancia(data.importancia);
        } else {
            document.getElementById('chart-importancia').parentElement.innerHTML = `
                <div class="alert alert-info">
                    <i class="fas fa-brain"></i>
                    <strong>Modelo não treinado</strong><br>
                    Adicione mais ocorrências e treine o modelo para análise preditiva.
                    <button onclick="treinarModelo()" class="btn-cbmpe" style="margin-top: 15px;">
                        <i class="fas fa-cogs"></i> Treinar Modelo XGBoost
                    </button>
                </div>
            `;
        }
    } catch (error) {
        console.error('Erro ao carregar importância:', error);
    }
}

// Carregar tendência
async function carregarTendencia() {
    try {
        const response = await fetch(`${API_BASE}/tendencia`);
        const data = await response.json();
        
        if (data.tendencia) {
            criarGraficoTendencia(data.tendencia);
        }
    } catch (error) {
        console.error('Erro ao carregar tendência:', error);
    }
}

// Criar gráfico de tipos de ocorrência
function criarGraficoTipos(dados, coresMap) {
    const ctx = document.getElementById('chart-tipos').getContext('2d');
    
    if (chartTipos) chartTipos.destroy();
    
    // Limitar a 10 tipos para melhor visualização
    const dadosLimitados = dados.slice(0, 10);
    const labels = dadosLimitados.map(d => d._id);
    const data = dadosLimitados.map(d => d.count);
    const cores = dadosLimitados.map(d => coresMap[d._id] || '#BDBDBD');
    
    chartTipos = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: cores,
                borderWidth: 2,
                borderColor: '#1a1a1a',
                hoverOffset: 15
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: '#FFD700',
                        padding: 20,
                        usePointStyle: true,
                        font: {
                            size: 11
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#FFD700',
                    bodyColor: '#ffffff',
                    borderColor: '#FF4500',
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            const label = context.label || '';
                            const value = context.raw || 0;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const percentage = Math.round((value / total) * 100);
                            return `${label}: ${value} ocorrências (${percentage}%)`;
                        }
                    }
                }
            },
            cutout: '60%',
            animation: {
                animateScale: true,
                animateRotate: true
            }
        }
    });
}

// Criar gráfico de classificação de risco
function criarGraficoRiscos(dados) {
    const ctx = document.getElementById('chart-riscos').getContext('2d');
    
    if (chartRiscos) chartRiscos.destroy();
    
    const labels = dados.map(d => d._id);
    const data = dados.map(d => d.count);
    
    // Cores para classificação de risco
    const coresRisco = {
        'Classe A (Sólidos Inflamáveis)': '#FF6B6B',
        'Classe B (Líquidos Inflamáveis)': '#FFD54F',
        'Classe C (Gases Inflamáveis)': '#42A5F5',
        'Classe D (Metais Combustíveis)': '#7E57C2',
        'Classe K (Cozinhas)': '#FF8A65',
        'Produto Não Classificado': '#BDBDBD'
    };
    
    const cores = dados.map(d => coresRisco[d._id] || '#BDBDBD');
    
    chartRiscos = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Ocorrências',
                data: data,
                backgroundColor: cores,
                borderColor: cores.map(cor => cor.replace('0.8', '1')),
                borderWidth: 1,
                borderRadius: 5,
                borderSkipped: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#FFD700',
                    bodyColor: '#ffffff',
                    borderColor: '#FF4500',
                    borderWidth: 1
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#FFD700',
                        precision: 0
                    },
                    title: {
                        display: true,
                        text: 'Número de Ocorrências',
                        color: '#FFD700'
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#FFD700',
                        maxRotation: 45,
                        minRotation: 45
                    }
                }
            }
        }
    });
}

// Criar gráfico de bairros
function criarGraficoBairros(dados) {
    const ctx = document.getElementById('chart-bairros').getContext('2d');
    
    if (chartBairros) chartBairros.destroy();
    
    const labels = dados.map(d => d._id);
    const data = dados.map(d => d.count);
    
    // Cores gradiente
    const gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, '#FF6B6B');
    gradient.addColorStop(1, '#FF4500');
    
    chartBairros = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Ocorrências',
                data: data,
                backgroundColor: gradient,
                borderColor: '#FF4500',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#FFD700',
                    bodyColor: '#ffffff',
                    borderColor: '#FF4500',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#FFD700',
                        precision: 0
                    }
                },
                y: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#FFD700'
                    }
                }
            }
        }
    });
}

// Criar gráfico de importância
function criarGraficoImportancia(importancia) {
    const ctx = document.getElementById('chart-importancia').getContext('2d');
    
    if (chartImportancia) chartImportancia.destroy();
    
    // Traduzir labels
    const traducoes = {
        'tipo_ocorrencia': 'Tipo de Ocorrência',
        'classificacao_risco': 'Classificação de Risco',
        'bairro': 'Bairro',
        'turno': 'Turno',
        'vitimas': 'Nº de Vítimas',
        'area_afetada': 'Área Afetada (m²)'
    };
    
    const labels = importancia.map(item => traducoes[item.feature] || item.feature);
    const data = importancia.map(item => item.importance * 100);
    
    chartImportancia = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Importância na Previsão (%)',
                data: data,
                backgroundColor: '#FF4500',
                borderColor: '#B22222',
                borderWidth: 1,
                borderRadius: 5
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        color: '#FFD700',
                        callback: function(value) {
                            return value + '%';
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    title: {
                        display: true,
                        text: 'Importância (%)',
                        color: '#FFD700'
                    }
                },
                y: {
                    ticks: {
                        color: '#FFD700'
                    },
                    grid: {
                        display: false
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#FFD700',
                    bodyColor: '#ffffff',
                    borderColor: '#FF4500',
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            return `Importância: ${context.raw.toFixed(1)}%`;
                        }
                    }
                }
            }
        }
    });
}

// Criar gráfico de tendência
function criarGraficoTendencia(tendencia) {
    const ctx = document.getElementById('chart-tendencia').getContext('2d');
    
    if (chartTendencia) chartTendencia.destroy();
    
    const labels = tendencia.map(d => {
        const date = new Date(d._id);
        return date.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' });
    });
    
    const ocorrencias = tendencia.map(d => d.count);
    const vitimas = tendencia.map(d => d.vitimas);
    const area = tendencia.map(d => d.area_afetada / 100); // Normalizar
    
    chartTendencia = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Ocorrências',
                    data: ocorrencias,
                    borderColor: '#FF4500',
                    backgroundColor: 'rgba(255, 69, 0, 0.1)',
                    borderWidth: 3,
                    fill: true,
                    tension: 0.4,
                    pointBackgroundColor: '#FF4500',
                    pointBorderColor: '#FFFFFF',
                    pointBorderWidth: 2,
                    pointRadius: 5
                },
                {
                    label: 'Vítimas',
                    data: vitimas,
                    borderColor: '#FFD700',
                    backgroundColor: 'rgba(255, 215, 0, 0.1)',
                    borderWidth: 2,
                    borderDash: [5, 5],
                    tension: 0.4,
                    pointBackgroundColor: '#FFD700',
                    pointBorderColor: '#FFFFFF',
                    pointBorderWidth: 2,
                    pointRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#FFD700',
                        precision: 0
                    },
                    title: {
                        display: true,
                        text: 'Quantidade',
                        color: '#FFD700'
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#FFD700'
                    }
                }
            },
            plugins: {
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#FFD700',
                    bodyColor: '#ffffff',
                    borderColor: '#FF4500',
                    borderWidth: 1,
                    mode: 'index',
                    intersect: false
                },
                legend: {
                    labels: {
                        color: '#FFD700',
                        usePointStyle: true
                    }
                }
            }
        }
    });
}

// Atualizar tabela de ocorrências
function atualizarTabelaOcorrencias() {
    const tbody = document.getElementById('tabela-corpo');
    tbody.innerHTML = '';
    
    ocorrenciasData.slice(0, 10).forEach(ocorrencia => {
        const row = document.createElement('tr');
        
        // Formatar data
        const data = new Date(ocorrencia.data_hora);
        const dataFormatada = data.toLocaleDateString('pt-BR');
        const horaFormatada = data.toLocaleTimeString('pt-BR', { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
        
        // Classe de gravidade
        const gravidadeClass = {
            'Baixa': 'badge-baixo',
            'Média': 'badge-medio',
            'Alta': 'badge-alto',
            'Crítica': 'badge-critico'
        }[ocorrencia.gravidade] || 'badge-medio';
        
        // Classe de risco
        const riscoClass = {
            'Classe A (Sólidos Inflamáveis)': 'badge-classe-a',
            'Classe B (Líquidos Inflamáveis)': 'badge-classe-b',
            'Classe C (Gases Inflamáveis)': 'badge-classe-c',
            'Classe D (Metais Combustíveis)': 'badge-classe-d',
            'Classe K (Cozinhas)': 'badge-classe-a',
            'Produto Não Classificado': 'badge-nao-classificado'
        }[ocorrencia.classificacao_risco] || 'badge-nao-classificado';
        
        row.innerHTML = `
            <td>
                <div class="data-hora">
                    <strong>${dataFormatada}</strong><br>
                    <small>${horaFormatada}</small>
                </div>
            </td>
            <td>
                <div class="tipo-gravidade">
                    <span class="badge ${gravidadeClass}" style="margin-bottom: 5px;">
                        ${ocorrencia.gravidade}
                    </span><br>
                    <small>${ocorrencia.tipo_ocorrencia}</small>
                </div>
            </td>
            <td>
                <span class="badge-risco ${riscoClass}">
                    ${ocorrencia.classificacao_risco.split(' ')[0]}
                </span>
            </td>
            <td>
                <div class="localizacao">
                    <strong>${ocorrencia.bairro}</strong><br>
                    <small>${ocorrencia.vitimas} vítima(s)</small>
                </div>
            </td>
            <td>
                <div class="estatisticas">
                    <div>${ocorrencia.area_afetada ? ocorrencia.area_afetada.toFixed(0) + ' m²' : 'N/A'}</div>
                    <small>${ocorrencia.turno}</small>
                </div>
            </td>
            <td>
                <div class="acoes">
                    <button onclick="verDetalhes('${ocorrencia._id.$oid}')" class="btn-icon" title="Ver detalhes">
                        <i class="fas fa-search"></i>
                    </button>
                    <button onclick="deletarOcorrencia('${ocorrencia._id.$oid}')" class="btn-icon btn-danger" title="Excluir">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// Configurar eventos
function configurarEventos() {
    // Formulário de nova ocorrência
    document.getElementById('form-caso').addEventListener('submit', async function(e) {
        e.preventDefault();
        await adicionarOcorrencia();
    });
    
    // Formulário de previsão
    document.getElementById('form-predicao').addEventListener('submit', async function(e) {
        e.preventDefault();
        await fazerPredicao();
    });
    
    // Botão de treinar modelo
    document.querySelectorAll('.btn-treinar').forEach(btn => {
        btn.addEventListener('click', treinarModelo);
    });
    
    // Filtros
    document.getElementById('btn-filtrar').addEventListener('click', aplicarFiltros);
    document.getElementById('btn-limpar').addEventListener('click', limparFiltros);
    
    // Botão de seed data
    document.getElementById('btn-seed').addEventListener('click', seedData);
    
    // Atualizar classificação de risco quando tipo mudar
    document.getElementById('tipo-caso').addEventListener('change', function() {
        atualizarClassificacaoRisco(this.value);
    });
    
    document.getElementById('pred-tipo').addEventListener('change', function() {
        atualizarClassificacaoRisco(this.value, 'pred-');
    });
}

// Atualizar classificação de risco baseada no tipo
function atualizarClassificacaoRisco(tipoOcorrencia, prefix = '') {
    const classificacoes = {
        'Incêndio em Edificação Residencial': 'Classe A (Sólidos Inflamáveis)',
        'Incêndio em Edificação Comercial': 'Classe A (Sólidos Inflamáveis)',
        'Incêndio em Veículo': 'Classe B (Líquidos Inflamáveis)',
        'Incêndio Florestal': 'Classe A (Sólidos Inflamáveis)',
        'Vazamento de Gás (GLP/GN)': 'Classe C (Gases Inflamáveis)',
        'Vazamento de Produto Químico': 'Produto Não Classificado',
        'Emergência com Produtos Inflamáveis': 'Classe B (Líquidos Inflamáveis)',
        'Emergência com Corrosivos': 'Produto Não Classificado',
        'Combustível Derramado': 'Classe B (Líquidos Inflamáveis)'
    };
    
    const classificacao = classificacoes[tipoOcorrencia] || 'Produto Não Classificado';
    
    // Encontrar e selecionar a opção correta no select
    const selectId = prefix + 'classificacao-risco';
    const selectElement = document.getElementById(selectId);
    
    if (selectElement) {
        for (let i = 0; i < selectElement.options.length; i++) {
            if (selectElement.options[i].value === classificacao) {
                selectElement.selectedIndex = i;
                break;
            }
        }
    }
}

// Adicionar nova ocorrência
async function adicionarOcorrencia() {
    const form = document.getElementById('form-caso');
    
    // Obter valores dos campos
    const dataCaso = document.getElementById('data-caso').value;
    const horaCaso = document.getElementById('hora-caso').value;
    const tipoCaso = document.getElementById('tipo-caso').value;
    const classificacaoRisco = document.getElementById('classificacao-risco').value;
    const bairro = document.getElementById('localizacao').value;
    const gravidade = document.getElementById('gravidade').value;
    const vitimas = parseInt(document.getElementById('vitimas').value) || 0;
    const areaAfetada = parseFloat(document.getElementById('area-afetada').value) || 0;
    const descricao = document.getElementById('descricao').value || '';
    const turno = document.getElementById('turno').value;
    
    // Validar campos obrigatórios
    if (!dataCaso || !horaCaso || !tipoCaso || !bairro || !gravidade) {
        showAlert(' Preencha todos os campos obrigatórios!', 'error');
        return;
    }
    
    // Preparar dados
    const formData = {
        data_hora: `${dataCaso}T${horaCaso}:00`,
        tipo_ocorrencia: tipoCaso,
        classificacao_risco: classificacaoRisco,
        bairro: bairro,
        gravidade: gravidade,
        vitimas: vitimas,
        area_afetada: areaAfetada,
        descricao: descricao,
        turno: turno,
        tempo_resposta: Math.random() * 20 + 5, // Simulado
        status: 'Registrada'
    };
    
    try {
        const response = await fetch(`${API_BASE}/ocorrencias`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });
        
        if (response.ok) {
            showAlert(' Ocorrência registrada com sucesso!', 'success');
            form.reset();
            await carregarDados(); // Recarrega tudo
            
            // Atualizar previsão automaticamente
            await fazerPredicao();
        } else {
            const error = await response.json();
            throw new Error(error.error || 'Erro ao registrar ocorrência');
        }
    } catch (error) {
        showAlert(` ${error.message}`, 'error');
    }
}

// Fazer predição
async function fazerPredicao() {
    // Obter valores
    const tipo = document.getElementById('pred-tipo').value;
    const classificacao = document.getElementById('pred-classificacao-risco').value;
    const bairro = document.getElementById('pred-localizacao').value;
    const turno = document.getElementById('pred-turno').value;
    const vitimas = parseInt(document.getElementById('pred-vitimas').value) || 0;
    const areaAfetada = parseFloat(document.getElementById('pred-area-afetada').value) || 0;
    
    // Validar
    if (!tipo || !bairro) {
        showAlert(' Selecione tipo e bairro para previsão', 'error');
        return;
    }
    
    const formData = {
        data_hora: new Date().toISOString(),
        tipo_ocorrencia: tipo,
        classificacao_risco: classificacao,
        bairro: bairro,
        turno: turno,
        vitimas: vitimas,
        area_afetada: areaAfetada
    };
    
    try {
        showAlert(' Analisando dados...', 'info');
        
        const response = await fetch(`${API_BASE}/predizer/gravidade`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });
        
        if (response.ok) {
            const resultado = await response.json();
            exibirResultadoPredicao(resultado);
        } else {
            const error = await response.json();
            throw new Error(error.error || 'Erro na previsão');
        }
    } catch (error) {
        showAlert(` ${error.message}`, 'error');
        console.error('Erro detalhado:', error);
    }
}

// Exibir resultado da predição
function exibirResultadoPredicao(resultado) {
    const container = document.getElementById('resultado-predicao');
    
    // Classe de gravidade
    const gravidadeClass = {
        'Baixa': 'badge-baixo',
        'Média': 'badge-medio',
        'Alta': 'badge-alto',
        'Crítica': 'badge-critico'
    }[resultado.predicao] || 'badge-medio';
    
    // Criar HTML do resultado
    let html = `
        <div class="prediction-result">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
                <h4 style="margin: 0; color: #FFD700;">
                    <i class="fas fa-chart-line"></i> Resultado da Análise Preditiva
                </h4>
                <span class="badge ${gravidadeClass}" style="font-size: 1.2rem; padding: 10px 20px;">
                    <i class="fas fa-exclamation-triangle"></i> ${resultado.predicao}
                </span>
            </div>
            
            <div style="background: rgba(255, 69, 0, 0.1); padding: 20px; border-radius: 10px; margin-bottom: 20px; border: 1px solid #FF4500;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
                    <div>
                        <strong><i class="fas fa-bullseye"></i> Confiança do Modelo:</strong><br>
                        <span style="font-size: 1.5rem; color: #FFD700;">${(resultado.confianca * 100).toFixed(1)}%</span>
                    </div>
                    <div>
                        <strong><i class="fas fa-hashtag"></i> Código Operação:</strong><br>
                        <code style="color: #4FC3F7;">${resultado.codigo_operacao}</code>
                    </div>
                </div>
                <div>
                    <strong><i class="fas fa-clipboard-check"></i> Recomendação:</strong><br>
                    ${resultado.recomendacao}
                </div>
            </div>
            
            <h5 style="margin-top: 25px; margin-bottom: 15px; color: #FFD700; border-bottom: 2px solid #FF4500; padding-bottom: 10px;">
                <i class="fas fa-tools"></i> Recursos Sugeridos
            </h5>
            <div class="resource-list">
    `;
    
    resultado.recursos_sugeridos.forEach(recurso => {
        html += `
            <div class="resource-item">
                <i class="fas fa-check-circle" style="color: #4CAF50;"></i>
                ${recurso}
            </div>
        `;
    });
    
    html += `
            </div>
            
            <h5 style="margin-top: 25px; margin-bottom: 15px; color: #FFD700; border-bottom: 2px solid #FF4500; padding-bottom: 10px;">
                <i class="fas fa-list-check"></i> Procedimentos Recomendados
            </h5>
            <div style="background: rgba(255, 215, 0, 0.1); padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                <ul style="margin: 0; padding-left: 20px;">
    `;
    
    resultado.procedimentos.forEach(procedimento => {
        html += `<li style="margin-bottom: 8px;">${procedimento}</li>`;
    });
    
    html += `
                </ul>
            </div>
            
            <h5 style="margin-top: 25px; margin-bottom: 15px; color: #FFD700; border-bottom: 2px solid #FF4500; padding-bottom: 10px;">
                <i class="fas fa-chart-pie"></i> Probabilidades por Gravidade
            </h5>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px;">
    `;
    
    Object.entries(resultado.probabilidades).forEach(([gravidade, prob]) => {
        const width = (prob * 100).toFixed(1);
        const barClass = {
            'Baixa': 'badge-baixo',
            'Média': 'badge-medio',
            'Alta': 'badge-alto',
            'Crítica': 'badge-critico'
        }[gravidade] || '';
        
        html += `
            <div style="background: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 8px;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                    <span style="font-weight: bold;">${gravidade}</span>
                    <span style="color: #FFD700;">${width}%</span>
                </div>
                <div style="background: #333; height: 10px; border-radius: 5px; overflow: hidden;">
                    <div class="${barClass}" style="height: 100%; width: ${width}%;"></div>
                </div>
            </div>
        `;
    });
    
    html += `</div></div>`;
    
    container.innerHTML = html;
}

// Treinar modelo
async function treinarModelo() {
    try {
        showAlert(' Iniciando treinamento do modelo XGBoost...', 'info');
        
        const response = await fetch(`${API_BASE}/train`, {
            method: 'POST'
        });
        
        if (response.ok) {
            const resultado = await response.json();
            showAlert(` ${resultado.message} Acurácia: ${(resultado.accuracy * 100).toFixed(1)}%`, 'success');
            await carregarImportancia();
        } else {
            const error = await response.json();
            throw new Error(error.error || 'Erro ao treinar modelo');
        }
    } catch (error) {
        showAlert(` ${error.message}`, 'error');
    }
}

// Aplicar filtros
async function aplicarFiltros() {
    const params = new URLSearchParams();
    
    const dataInicio = document.getElementById('data-inicio').value;
    const dataFim = document.getElementById('data-fim').value;
    const tipo = document.getElementById('filtro-tipo').value;
    const gravidade = document.getElementById('filtro-gravidade').value;
    const classificacaoRisco = document.getElementById('filtro-risco').value;
    
    if (dataInicio) params.append('data_inicio', dataInicio);
    if (dataFim) params.append('data_fim', dataFim);
    if (tipo) params.append('tipo', tipo);
    if (gravidade) params.append('gravidade', gravidade);
    if (classificacaoRisco) params.append('classificacao_risco', classificacaoRisco);
    
    try {
        showAlert(' Aplicando filtros...', 'info');
        
        const response = await fetch(`${API_BASE}/ocorrencias?${params}`);
        ocorrenciasData = await response.json();
        atualizarTabelaOcorrencias();
        atualizarGraficos();
        
        showAlert(` Filtros aplicados: ${ocorrenciasData.length} ocorrências encontradas`, 'success');
    } catch (error) {
        showAlert(' Erro ao aplicar filtros', 'error');
    }
}

// Limpar filtros
function limparFiltros() {
    document.getElementById('data-inicio').value = '';
    document.getElementById('data-fim').value = '';
    document.getElementById('filtro-tipo').value = '';
    document.getElementById('filtro-gravidade').value = '';
    document.getElementById('filtro-risco').value = '';
    
    carregarDados();
    showAlert(' Filtros removidos', 'info');
}

// Popular com dados de exemplo
async function seedData() {
    try {
        showAlert(' Populando banco com dados de exemplo...', 'info');
        
        const response = await fetch(`${API_BASE}/dados/seed`, {
            method: 'POST'
        });
        
        if (response.ok) {
            const resultado = await response.json();
            showAlert(resultado.message, 'success');
            await carregarDados();
        }
    } catch (error) {
        showAlert(' Erro ao popular dados', 'error');
    }
}

// Verificar ocorrências críticas recentes
function verificarOcorrenciasCriticas() {
    const agora = new Date();
    const umaHoraAtras = new Date(agora.getTime() - 60 * 60 * 1000);
    
    const ocorrenciasCriticas = ocorrenciasData.filter(ocorrencia => {
        const dataOcorrencia = new Date(ocorrencia.data_hora);
        return ocorrencia.gravidade === 'Crítica' && dataOcorrencia > umaHoraAtras;
    });
    
    if (ocorrenciasCriticas.length > 0) {
        mostrarAlertaEmergencia(ocorrenciasCriticas[0]);
    }
}

// Mostrar alerta de emergência
function mostrarAlertaEmergencia(ocorrencia) {
    // Tratamento robusto do ID (funciona se for objeto $oid ou string direta)
    let idReal = '';
    if (ocorrencia._id && ocorrencia._id.$oid) {
        idReal = ocorrencia._id.$oid;
    } else if (ocorrencia._id) {
        idReal = ocorrencia._id.toString();
    } else {
        return; // Sem ID, não mostra
    }

    const alertId = 'alert-' + idReal;

    // Se já existe, NÃO cria de novo
    if (document.getElementById(alertId)) {
        return; 
    }

    const alertaDiv = document.createElement('div');
    alertaDiv.id = alertId; 
    alertaDiv.className = 'emergency-alert';
    
    alertaDiv.innerHTML = `
        <i class="fas fa-exclamation-triangle fa-beat" style="font-size: 1.5rem;"></i>
        <div style="flex: 1;">
            <strong> OCORRÊNCIA CRÍTICA EM ANDAMENTO</strong><br>
            ${ocorrencia.tipo_ocorrencia} no ${ocorrencia.bairro} - ${ocorrencia.vitimas} vítima(s)
        </div>
        <button onclick="this.parentElement.remove()" style="background: none; border: none; color: white; cursor: pointer;">
            <i class="fas fa-times"></i>
        </button>
    `;
    
    const header = document.querySelector('.header-cbmpe');
    header.parentNode.insertBefore(alertaDiv, header.nextSibling);
}

// Simular alerta de emergência (para demonstração)
function simularAlertaEmergencia() {
    setTimeout(() => {
        if (Math.random() > 0.7) { // 30% de chance de mostrar alerta
            const alertaDiv = document.createElement('div');
            alertaDiv.className = 'emergency-alert';
            alertaDiv.innerHTML = `
                <i class="fas fa-exclamation-triangle fa-beat" style="font-size: 1.5rem;"></i>
                <div style="flex: 1;">
                    <strong> SIMULAÇÃO: OCORRÊNCIA CRÍTICA</strong><br>
                    Incêndio em depósito químico - Zona Industrial - 5 vítimas reportadas
                </div>
                <button onclick="this.parentElement.remove()" style="background: none; border: none; color: white; cursor: pointer;">
                    <i class="fas fa-times"></i>
                </button>
            `;
            
            const header = document.querySelector('.header-cbmpe');
            header.parentNode.insertBefore(alertaDiv, header.nextSibling);
        }
    }, 10000); // Mostrar após 10 segundos
}

// Atualizar todos os gráficos
function atualizarGraficos() {
    // Esta função será chamada automaticamente quando os dados forem carregados
    // Os gráficos principais são criados em carregarEstatisticas()
}

// Funções auxiliares
function showAlert(message, type) {
    const alertDiv = document.createElement('div');
    alertDiv.className = `alert alert-${type}`;
    alertDiv.innerHTML = `
        <i class="fas fa-${getIconForType(type)}"></i>
        ${message}
        <button onclick="this.parentElement.remove()" style="background: none; border: none; color: inherit; margin-left: auto; cursor: pointer;">
            <i class="fas fa-times"></i>
        </button>
    `;
    
    // Adicionar ao container de alertas
    const alertContainer = document.getElementById('alert-container');
    if (!alertContainer) {
        const container = document.createElement('div');
        container.id = 'alert-container';
        container.style.position = 'fixed';
        container.style.top = '20px';
        container.style.right = '20px';
        container.style.zIndex = '1000';
        container.style.maxWidth = '400px';
        document.body.appendChild(container);
        container.appendChild(alertDiv);
    } else {
        alertContainer.appendChild(alertDiv);
    }
    
    // Remover após 5 segundos
    setTimeout(() => {
        if (alertDiv.parentElement) {
            alertDiv.remove();
        }
    }, 5000);
}

function getIconForType(type) {
    const icons = {
        'success': 'check-circle',
        'error': 'exclamation-circle',
        'info': 'info-circle',
        'warning': 'exclamation-triangle'
    };
    return icons[type] || 'info-circle';
}

function verDetalhes(id) {
    const ocorrencia = ocorrenciasData.find(o => o._id.$oid === id);
    if (ocorrencia) {
        const modalHtml = `
            <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 2000;">
                <div style="background: linear-gradient(135deg, #1a1a1a, #2d2d2d); padding: 30px; border-radius: 15px; max-width: 600px; width: 90%; border: 2px solid #FF4500;">
                    <h3 style="color: #FFD700; margin-bottom: 20px; display: flex; align-items: center; gap: 10px;">
                        <i class="fas fa-file-alt"></i> Detalhes da Ocorrência
                    </h3>
                    <div style="line-height: 1.8;">
                        <p><strong>Tipo:</strong> ${ocorrencia.tipo_ocorrencia}</p>
                        <p><strong>Classificação de Risco:</strong> ${ocorrencia.classificacao_risco}</p>
                        <p><strong>Local:</strong> ${ocorrencia.bairro}</p>
                        <p><strong>Gravidade:</strong> ${ocorrencia.gravidade}</p>
                        <p><strong>Vítimas:</strong> ${ocorrencia.vitimas}</p>
                        <p><strong>Área Afetada:</strong> ${ocorrencia.area_afetada ? ocorrencia.area_afetada + ' m²' : 'N/A'}</p>
                        <p><strong>Data/Hora:</strong> ${new Date(ocorrencia.data_hora).toLocaleString('pt-BR')}</p>
                        <p><strong>Turno:</strong> ${ocorrencia.turno}</p>
                        <p><strong>Status:</strong> ${ocorrencia.status || 'Finalizada'}</p>
                        ${ocorrencia.descricao ? `<p><strong>Descrição:</strong> ${ocorrencia.descricao}</p>` : ''}
                    </div>
                    <button onclick="this.parentElement.parentElement.remove()" style="background: #FF4500; color: white; border: none; padding: 10px 20px; border-radius: 5px; margin-top: 20px; cursor: pointer; width: 100%;">
                        <i class="fas fa-times"></i> Fechar
                    </button>
                </div>
            </div>
        `;
        
        const modal = document.createElement('div');
        modal.innerHTML = modalHtml;
        document.body.appendChild(modal);
    }
}

async function deletarOcorrencia(id) {
    if (!confirm("Tem certeza que deseja excluir esta ocorrência?")) return;

    try {
        const response = await fetch('/api/ocorrencias/delete', {
            method: 'POST', // Mudamos para POST
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id: id }) // Enviamos o ID no corpo
        });

        if (response.ok) {
            alert("Ocorrência removida com sucesso!");
            // Recarrega a lista ou remove o elemento da tela
            location.reload(); 
        } else {
            const data = await response.json();
            alert("Erro ao excluir: " + (data.error || "Erro desconhecido"));
        }
    } catch (error) {
        console.error("Erro:", error);
        alert("Erro de conexão ao tentar excluir.");
    }
}