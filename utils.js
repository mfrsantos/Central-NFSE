// utils.js - Funções utilitárias
export const fmtMoeda = (v) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

export const esc = (v) => String(v ?? '').replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

export const REGRAS_SENHA = [
    { id: 'tamanho', texto: 'Mínimo de 10 caracteres', ok: (s) => s.length >= 10 },
    { id: 'maiuscula', texto: 'Uma letra maiúscula', ok: (s) => /[A-Z]/.test(s) },
    { id: 'numero', texto: 'Um número', ok: (s) => /\d/.test(s) },
    { id: 'especial', texto: 'Um caractere especial (!@#$%&*+-.)', ok: (s) => /[!@#$%&*+\-.]/.test(s) }
];

export const senhaValida = (senha) => REGRAS_SENHA.every((r) => r.ok(senha));

export const requisitosFaltantes = (senha) => REGRAS_SENHA.filter((r) => !r.ok(senha)).map((r) => r.texto);

export const parseMoeda = (s) => {
    if (typeof s === 'number') return s;
    if (s == null) return 0;
    
    let limpo = String(s).trim();
    
    // Se tem vírgula e ponto, determinar qual é o separador decimal
    // Baseado na posição do último separador
    if (limpo.includes(',') && limpo.includes('.')) {
        const ultimoVirgula = limpo.lastIndexOf(',');
        const ultimoPonto = limpo.lastIndexOf('.');
        
        if (ultimoVirgula > ultimoPonto) {
            // Formato brasileiro: 1.234,56
            limpo = limpo.replace(/\./g, '').replace(',', '.');
        } else {
            // Formato internacional: 1,234.56
            limpo = limpo.replace(/,/g, '');
        }
    } else if (limpo.includes(',')) {
        // Só vírgula - formato brasileiro
        limpo = limpo.replace(',', '.');
    }
    // Se só tem ponto, deixar como está (formato internacional)
    
    limpo = limpo.replace(/[^\d.-]/g, '');
    return parseFloat(limpo) || 0;
};

export const parseValorAE = (texto) => {
    const valor = texto.trim();
    if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)$/.test(valor)) return null;
    const numero = /^\d{1,3}(?:\.\d{3})+$/.test(valor)
        ? Number(valor.replace(/\./g, ''))
        : parseMoeda(valor);
    return numero > 0 && numero < 100000000 ? numero : null;
};

export const correspondeCompetencia = (item, mes, ano) =>
    item.mes === mes && (item.ano ?? 2026) === ano;

export const gerarParcelasAE = (inicio, meses, padrao, hoje) => {
    const [ano, mes] = inicio.split('-').map(Number);
    const parcelas = {};
    for (let indice = 0; indice < meses; indice++) {
        const data = new Date(ano, mes - 1 + indice, 1);
        const competencia = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
        const anterior = competencia < hoje.slice(0, 7);
        parcelas[competencia] = {
            ...padrao,
            vencimento: '',
            status: anterior ? 'Enviado ao CSC' : 'Pendente',
            statusAutomatico: anterior
        };
    }
    return parcelas;
};

export const validarData = (dataStr, anoPadrao = new Date().getFullYear()) => {
    const regex = /^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/;
    const match = regex.exec(dataStr);
    if (!match) return false;

    const dia = Number(match[1]);
    const mes = Number(match[2]);
    const ano = match[3] ? Number(match[3]) : anoPadrao;
    const data = new Date(ano, mes - 1, dia);

    return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
};

export const vencimentoParaCalendario = (valor, anoCompetencia) => {
    if (!valor) return { data: '', presumido: false };
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
    const brasileiro = /^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/.exec(valor);
    if (!iso && !brasileiro) return null;
    const dia = iso ? iso[3] : brasileiro[1];
    const mes = iso ? iso[2] : brasileiro[2];
    const ano = iso ? iso[1] : brasileiro[3] || String(anoCompetencia);
    if (!/^\d{4}$/.test(ano) || !validarData(`${dia}/${mes}/${ano}`)) return null;
    return { data: `${ano}-${mes}-${dia}`, presumido: Boolean(brasileiro && !brasileiro[3]) };
};

export const validarValor = (valor) => {
    const num = parseMoeda(valor);
    return !isNaN(num) && num >= 0;
};

export const mostrarErro = (mensagem) => {
    mostrarNotificacao(mensagem, 'erro', 'ERRO');
};

export const mostrarSucesso = (mensagem) => {
    mostrarNotificacao(mensagem, 'sucesso', 'SUCESSO');
};

export const mostrarAviso = (mensagem) => {
    mostrarNotificacao(mensagem, 'aviso', 'AVISO');
};

export const mostrarNotificacao = (mensagem, tipo = 'sucesso', titulo = '', duracao = 8000) => {
    const container = document.getElementById('notificacaoContainer');
    if (!container) return;

    const notificacao = document.createElement('div');
    notificacao.className = `notificacao notificacao-${tipo}`;
    
    let icone = '✓';
    if (tipo === 'erro') icone = '✕';
    if (tipo === 'aviso') icone = '⚠';

    const tituloHtml = titulo ? `<div class="notificacao-titulo">${esc(titulo)}</div>` : '';
    
    notificacao.innerHTML = `
        <div class="notificacao-icone">${icone}</div>
        <div class="notificacao-conteudo">
            ${tituloHtml}
            <div class="notificacao-mensagem">${esc(mensagem)}</div>
        </div>
        <button class="notificacao-fechar">×</button>
    `;

    container.appendChild(notificacao);

    notificacao.querySelector('.notificacao-fechar').addEventListener('click', () => {
        fecharNotificacao(notificacao);
    });

    if (duracao > 0) {
        setTimeout(() => {
            fecharNotificacao(notificacao);
        }, duracao);
    }
};

const fecharNotificacao = (notificacao) => {
    notificacao.classList.add('saindo');
    setTimeout(() => {
        notificacao.remove();
    }, 300);
};

export const parseCSV = (csvText) => {
    const linhas = csvText.split(/\r?\n/).filter(l => l.trim());
    if (linhas.length < 2) return [];
    
    // Parse header
    const cabecalhos = linhas[0].split(';').map(h => 
        h.trim().replace(/\ufeff/g, '').replace(/^"|"$/g, '')
    );
    
    // Parse data rows
    const dados = linhas.slice(1).map(linha => {
        // Handle quoted values with semicolons inside
        const valores = [];
        let valor = '';
        let dentro_aspas = false;
        
        for (let i = 0; i < linha.length; i++) {
            const char = linha[i];
            
            if (char === '"') {
                dentro_aspas = !dentro_aspas;
            } else if (char === ';' && !dentro_aspas) {
                valores.push(valor.trim().replace(/^"|"$/g, ''));
                valor = '';
            } else {
                valor += char;
            }
        }
        valores.push(valor.trim().replace(/^"|"$/g, ''));
        
        const obj = {};
        cabecalhos.forEach((h, i) => obj[h] = valores[i] || '');
        return obj;
    });
    return dados;
};