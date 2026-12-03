// ui.js - Funções de interface
import { esc, fmtMoeda, REGRAS_SENHA, senhaValida, requisitosFaltantes, mostrarErro, mostrarSucesso, mostrarAviso, parseCSV, parseMoeda, parseValorAE, gerarParcelasAE, correspondeCompetencia, validarValor, vencimentoParaCalendario } from './utils.js';
import { carregarDados, carregarContratosAE, carregarEmails, salvarItem, atualizarItem, removerItem, obterItem, verificarPedidoExistente, salvarContratoAE, atualizarContratoAE, inicializarParcelasAE, atualizarParcelaAE, removerContratoAE } from './data.js';
import { listaMeses, deParaFilial } from './config.js';
import { login, logout, registrar, redefinirSenha } from './auth.js';

let dadosCarregados = {};
let contratosAECarregados = {};
let contratoAEEditando = null;
let atualizacoesCamposPendentes = 0;
const rascunhosParcelasAE = new Map();
const THEME_STORAGE_KEY = 'erp_vaccinar_theme';
const MANUAL_HISTORY_KEY = 'erp_vaccinar_manual_history';
const MANUAL_HISTORY_LIMIT = 50;
const SUPPLIER_RELATION_LIMIT = 500;

const camposComHistorico = [
    { inputId: 'mCodFor', listId: 'historicoCodFor', historyKey: 'codFor' },
    { inputId: 'mFornecedor', listId: 'historicoFornecedores', historyKey: 'fornecedor' },
    { inputId: 'mCC', listId: 'historicoCC', historyKey: 'cc' }
];

const obterHistoricoManual = () => {
    try {
        const historico = JSON.parse(localStorage.getItem(MANUAL_HISTORY_KEY) || '{}');
        return historico && typeof historico === 'object' ? historico : {};
    } catch (error) {
        return {};
    }
};

const normalizarTexto = (valor) => String(valor || '').trim().toLocaleLowerCase('pt-BR');

const normalizarNomeFornecedor = (valor) => {
    const nome = String(valor || '').trim();
    return normalizarTexto(nome) === 'telefonica cloud'
        ? 'TELEFONICA CLOUD E TECNOLOGIA'
        : nome;
};

const normalizarCodigoFornecedor = (valor) => {
    const codigo = String(valor || '').trim().match(/^(\d{6})(?:\s*-\s*.*)?$/);
    return codigo ? codigo[1] : '';
};

const obterRelacoesFornecedorCodigo = (conservarNomesDistintos = false) => {
    const historico = obterHistoricoManual();
    const relacoes = (historico.fornecedorCodigos || [])
        .map((relacao) => ({
            fornecedor: normalizarNomeFornecedor(relacao.fornecedor),
            fornecedorNormalizado: normalizarTexto(normalizarNomeFornecedor(relacao.fornecedor)),
            codFor: normalizarCodigoFornecedor(relacao.codFor)
        }))
        .filter((relacao) => relacao.fornecedorNormalizado && relacao.codFor);

    const nomesPorCodigo = new Map();
    relacoes.forEach((relacao) => {
        const nomes = nomesPorCodigo.get(relacao.codFor) || [];
        const maiorNome = nomes.length ? Math.max(...nomes.map((nome) => nome.length)) : 0;
        if (!conservarNomesDistintos && relacao.fornecedor.length > maiorNome) {
            nomesPorCodigo.set(relacao.codFor, [relacao.fornecedor]);
        } else if ((conservarNomesDistintos || relacao.fornecedor.length === maiorNome)
            && !nomes.some((nome) => normalizarTexto(nome) === relacao.fornecedorNormalizado)) {
            nomesPorCodigo.set(relacao.codFor, [...nomes, relacao.fornecedor]);
        }
    });

    return [...nomesPorCodigo.entries()].flatMap(([codFor, fornecedores]) =>
        fornecedores.map((fornecedor) => ({
            fornecedor,
            fornecedorNormalizado: normalizarTexto(fornecedor),
            codFor
        }))
    );
};

const preencherLista = (lista, valores) => {
    lista.replaceChildren();
    [...new Set(valores)].forEach((valor) => {
        const opcao = document.createElement('option');
        opcao.value = valor;
        lista.appendChild(opcao);
    });
};

const preencherListaCodigos = (lista, relacoes) => {
    lista.replaceChildren();
    const codigos = new Set();
    relacoes.forEach((relacao) => {
        if (codigos.has(relacao.codFor)) return;
        codigos.add(relacao.codFor);
        const opcao = document.createElement('option');
        opcao.value = `${relacao.codFor} - ${relacao.fornecedor}`;
        lista.appendChild(opcao);
    });
};

const atualizarSugestoesHistorico = () => {
    const historico = obterHistoricoManual();

    camposComHistorico.forEach(({ listId, historyKey }) => {
        const lista = document.getElementById(listId);
        if (!lista) return;

        if (historyKey === 'codFor' || historyKey === 'fornecedor') return;

        preencherLista(lista, historico[historyKey] || []);
    });

    atualizarCodigosDoFornecedor(document.getElementById('mFornecedor')?.value || '');
    atualizarFornecedoresDoCodigo(document.getElementById('mCodFor')?.value || '');
    atualizarCodigosDoFornecedor(document.getElementById('cAEFornecedor')?.value || '', 'cAECodFor', 'historicoAECodFor', true);
    atualizarFornecedoresDoCodigo(document.getElementById('cAECodFor')?.value || '', 'cAEFornecedor', 'historicoAEFornecedores', true);
};

const atualizarCodigosDoFornecedor = (nomeFornecedor, codigoId = 'mCodFor', listaId = 'historicoCodFor', preservarEntrada = false) => {
    const inputCodigo = document.getElementById(codigoId);
    const listaCodigos = document.getElementById(listaId);
    if (!inputCodigo || !listaCodigos || inputCodigo.disabled) return;

    const fornecedorNormalizado = normalizarTexto(nomeFornecedor);
    const relacoes = obterRelacoesFornecedorCodigo(preservarEntrada);
    const relacoesCorrespondentes = relacoes
        .filter((relacao) => !fornecedorNormalizado || relacao.fornecedorNormalizado.startsWith(fornecedorNormalizado))
        .filter((relacao, indice, lista) => lista.findIndex((item) => item.codFor === relacao.codFor) === indice);
    const codigos = relacoesCorrespondentes.map((relacao) => relacao.codFor);
    preencherListaCodigos(listaCodigos, relacoesCorrespondentes);

    if (fornecedorNormalizado && codigos.length === 1 && (!preservarEntrada || !inputCodigo.value || inputCodigo.value === inputCodigo.dataset.preenchidoAutomaticamente)) {
        inputCodigo.value = codigos[0];
        if (preservarEntrada) inputCodigo.dataset.preenchidoAutomaticamente = codigos[0];
    } else if (!preservarEntrada && codigos.length > 1 && !codigos.includes(normalizarCodigoFornecedor(inputCodigo.value))) {
        inputCodigo.value = '';
    }
};

const atualizarFornecedoresDoCodigo = (codigoFornecedor, fornecedorId = 'mFornecedor', listaId = 'historicoFornecedores', preservarEntrada = false) => {
    const inputFornecedor = document.getElementById(fornecedorId);
    const listaFornecedores = document.getElementById(listaId);
    if (!inputFornecedor || !listaFornecedores || inputFornecedor.disabled) return;

    const codigoNormalizado = normalizarCodigoFornecedor(codigoFornecedor)
        || String(codigoFornecedor || '').trim();
    const relacoes = obterRelacoesFornecedorCodigo(preservarEntrada);
    const fornecedores = relacoes
        .filter((relacao) => !codigoNormalizado || relacao.codFor.startsWith(codigoNormalizado))
        .map((relacao) => relacao.fornecedor);
    preencherLista(listaFornecedores, fornecedores);

    if (!/^\d{6}$/.test(codigoNormalizado)) return;

    const fornecedoresNormalizados = [...new Set(fornecedores.map(normalizarTexto))];
    if (fornecedoresNormalizados.length === 1 && (!preservarEntrada || !inputFornecedor.value || inputFornecedor.value === inputFornecedor.dataset.preenchidoAutomaticamente)) {
        inputFornecedor.value = fornecedores.find((fornecedor) => normalizarTexto(fornecedor) === fornecedoresNormalizados[0]);
        if (preservarEntrada) inputFornecedor.dataset.preenchidoAutomaticamente = inputFornecedor.value;
    } else if (!preservarEntrada && fornecedoresNormalizados.length > 1 && !fornecedoresNormalizados.includes(normalizarTexto(inputFornecedor.value))) {
        inputFornecedor.value = '';
    }
};

const salvarNoHistoricoManual = (item) => {
    const historico = obterHistoricoManual();

    camposComHistorico.forEach(({ historyKey }) => {
        const valor = historyKey === 'fornecedor'
            ? normalizarNomeFornecedor(item[historyKey])
            : String(item[historyKey] || '').trim();
        if (!valor) return;

        const valoresAtuais = historico[historyKey] || [];
        const valoresAtualizados = [
            valor,
            ...valoresAtuais.filter((itemSalvo) => itemSalvo.toLowerCase() !== valor.toLowerCase())
        ];
        historico[historyKey] = valoresAtualizados.slice(0, MANUAL_HISTORY_LIMIT);
    });

    if (item.fornecedor && item.codFor) {
        const relacoesAtuais = historico.fornecedorCodigos || [];
        const codigoFornecedor = normalizarCodigoFornecedor(item.codFor);
        if (codigoFornecedor) {
            const relacaoAtual = { fornecedor: normalizarNomeFornecedor(item.fornecedor), codFor: codigoFornecedor };
            historico.fornecedorCodigos = [
                relacaoAtual,
                ...relacoesAtuais.filter((relacao) => !(
                    normalizarTexto(relacao.fornecedor) === normalizarTexto(item.fornecedor)
                    && normalizarCodigoFornecedor(relacao.codFor) === codigoFornecedor
                ))
            ].slice(0, SUPPLIER_RELATION_LIMIT);
        }
    }

    localStorage.setItem(MANUAL_HISTORY_KEY, JSON.stringify(historico));
    atualizarSugestoesHistorico();
    atualizarCodigosDoFornecedor(document.getElementById('mFornecedor')?.value || '');
};

const importarRelacoesDosDados = (dados) => {
    const itens = dados && typeof dados === 'object' ? Object.values(dados) : [];
    const relacoes = itens
        .filter((item) => item && item.fornecedor && item.codFor)
        .map((item) => ({ fornecedor: normalizarNomeFornecedor(item.fornecedor), codFor: normalizarCodigoFornecedor(item.codFor) }))
        .filter((item) => item.codFor);
    if (!relacoes.length) return;

    const historico = obterHistoricoManual();
    const relacoesAtuais = historico.fornecedorCodigos || [];
    const todasRelacoes = [...relacoes, ...relacoesAtuais];
    historico.fornecedorCodigos = todasRelacoes.filter((relacao, indice, lista) => lista.findIndex((item) => (
        normalizarTexto(item.fornecedor) === normalizarTexto(relacao.fornecedor)
        && normalizarTexto(item.codFor) === normalizarTexto(relacao.codFor)
    )) === indice).slice(0, SUPPLIER_RELATION_LIMIT);
    localStorage.setItem(MANUAL_HISTORY_KEY, JSON.stringify(historico));
    atualizarSugestoesHistorico();
    atualizarCodigosDoFornecedor(document.getElementById('mFornecedor')?.value || '');
};

const atualizarLabelBotaoTema = (tema) => {
    const botaoTema = document.getElementById('btnThemeToggle');
    if (!botaoTema) return;

    botaoTema.innerHTML = tema === 'dark'
        ? '<i class="fas fa-sun"></i> Modo claro'
        : '<i class="fas fa-moon"></i> Modo escuro';
};

const aplicarTema = (tema) => {
    document.documentElement.setAttribute('data-theme', tema);
    atualizarLabelBotaoTema(tema);
};

const inicializarTema = () => {
    const temaSalvo = localStorage.getItem(THEME_STORAGE_KEY);
    const temaInicial = temaSalvo === 'dark' ? 'dark' : 'light';
    aplicarTema(temaInicial);
};

const alternarTema = () => {
    const temaAtual = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const proximoTema = temaAtual === 'dark' ? 'light' : 'dark';

    aplicarTema(proximoTema);
    localStorage.setItem(THEME_STORAGE_KEY, proximoTema);
};

const getMesAtualSistema = () => {
    const now = new Date();
    return listaMeses[now.getMonth()];
};

const setFiltroMesAtual = () => {
    const filtro = document.getElementById('mesFiltro');
    if (!filtro) return;
    const mesAtual = getMesAtualSistema();
    if (listaMeses.includes(mesAtual)) {
        filtro.value = mesAtual;
    }
};

const atualizarAnosFiltro = () => {
    const filtro = document.getElementById('anoFiltro');
    const anoAtual = new Date().getFullYear();
    const selecionado = Number(filtro.value) || anoAtual;
    const anosContratos = Object.values(contratosAECarregados)
        .flatMap((contrato) => [contrato.inicio, contrato.fim])
        .filter((data) => /^\d{4}-\d{2}-\d{2}$/.test(data || ''))
        .map((data) => Number(data.slice(0, 4)));
    const primeiro = Math.min(2026, anoAtual, selecionado, ...anosContratos);
    const ultimo = Math.max(anoAtual + 10, selecionado, ...anosContratos);
    filtro.replaceChildren();
    for (let ano = primeiro; ano <= ultimo; ano++) {
        const opcao = document.createElement('option');
        opcao.value = String(ano);
        opcao.textContent = String(ano);
        filtro.appendChild(opcao);
    }
    filtro.value = String(selecionado);
};

const obterCompetenciaSelecionada = () => ({
    mes: document.getElementById('mesFiltro').value,
    ano: Number(document.getElementById('anoFiltro').value)
});

const obterDataLocalISO = () => {
    const hoje = new Date();
    return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
};

const selecionarAbaNotas = (selecionada, focar = false) => {
    const tipos = ['Servico', 'Produto', 'AE'];
    tipos.forEach((tipo) => {
        const ativa = tipo === selecionada;
        const aba = document.getElementById(`aba${tipo}`);
        aba.setAttribute('aria-selected', String(ativa));
        aba.tabIndex = ativa ? 0 : -1;
        document.getElementById(`painel${tipo}`).hidden = !ativa;
        if (ativa && focar) aba.focus();
    });
    document.getElementById('lancamentosHeader').hidden = selecionada === 'AE';
};

export const initUI = () => {
    inicializarTema();
    setFiltroMesAtual();
    atualizarAnosFiltro();
    document.getElementById('cAEInicio').value = obterDataLocalISO();
    atualizarSugestoesHistorico();
    selecionarAbaNotas('Servico');

    // Event listeners
    document.getElementById('btnLogin').addEventListener('click', handleLogin);
    document.getElementById('btnCadastrar').addEventListener('click', abrirModalCadastro);
    document.getElementById('btnEsqueciSenha').addEventListener('click', abrirModalRedefinir);
    document.getElementById('btnRedEnviar').addEventListener('click', handleEsqueciSenha);
    document.getElementById('btnRedCancelar').addEventListener('click', fecharModalRedefinir);
    document.getElementById('btnCadConfirmar').addEventListener('click', handleCadastrar);
    document.getElementById('btnCadCancelar').addEventListener('click', fecharModalCadastro);
    document.getElementById('cadSenha').addEventListener('input', atualizarRegrasSenha);
    atualizarRegrasSenha();
    document.getElementById('btnLogout').addEventListener('click', handleLogout);
    document.getElementById('btnThemeToggle').addEventListener('click', alternarTema);
    document.getElementById('btnSalvarManual').addEventListener('click', handleSalvarManual);
    const tiposAbas = ['Servico', 'Produto', 'AE'];
    tiposAbas.forEach((tipo) => {
        const aba = document.getElementById(`aba${tipo}`);
        aba.addEventListener('click', () => selecionarAbaNotas(tipo));
        aba.addEventListener('keydown', (event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const indiceAtual = tiposAbas.indexOf(tipo);
            const destino = event.key === 'Home' ? tiposAbas[0] : event.key === 'End' ? tiposAbas[tiposAbas.length - 1]
                : tiposAbas[(indiceAtual + (event.key === 'ArrowRight' ? 1 : -1) + tiposAbas.length) % tiposAbas.length];
            selecionarAbaNotas(destino, true);
        });
    });
    document.getElementById('btnSalvarContratoAE').addEventListener('click', handleSalvarContratoAE);
    document.getElementById('btnCancelarContratoAE').addEventListener('click', limparFormularioContratoAE);
    document.getElementById('filtroContratoAE').addEventListener('change', renderizarParcelasAE);
    document.getElementById('cAEFornecedor').addEventListener('input', (event) => {
        delete event.target.dataset.preenchidoAutomaticamente;
        const codigo = document.getElementById('cAECodFor');
        if (codigo.value === codigo.dataset.preenchidoAutomaticamente) codigo.value = '';
        delete codigo.dataset.preenchidoAutomaticamente;
        atualizarCodigosDoFornecedor(event.target.value, 'cAECodFor', 'historicoAECodFor', true);
    });
    document.getElementById('cAECodFor').addEventListener('input', (event) => {
        const codigo = normalizarCodigoFornecedor(event.target.value);
        delete event.target.dataset.preenchidoAutomaticamente;
        const fornecedor = document.getElementById('cAEFornecedor');
        if (fornecedor.value === fornecedor.dataset.preenchidoAutomaticamente) fornecedor.value = '';
        delete fornecedor.dataset.preenchidoAutomaticamente;
        if (codigo) event.target.value = codigo;
        atualizarFornecedoresDoCodigo(codigo || event.target.value, 'cAEFornecedor', 'historicoAEFornecedores', true);
    });
    atualizarCodigosDoFornecedor('', 'cAECodFor', 'historicoAECodFor');
    atualizarFornecedoresDoCodigo('', 'cAEFornecedor', 'historicoAEFornecedores');
    document.getElementById('mFornecedor').addEventListener('input', (event) => {
        if (!event.target.value.trim()) {
            document.getElementById('mCodFor').value = '';
        }
        atualizarCodigosDoFornecedor(event.target.value);
    });
    document.getElementById('mCodFor').addEventListener('input', (event) => {
        const codigo = normalizarCodigoFornecedor(event.target.value);
        if (!event.target.value.trim()) {
            document.getElementById('mFornecedor').value = '';
        }
        if (codigo && event.target.value !== codigo) {
            event.target.value = codigo;
        }
        atualizarFornecedoresDoCodigo(codigo || event.target.value);
    });
    document.getElementById('csvInput').addEventListener('change', handleCSVImport);
    document.getElementById('btnCleanup').addEventListener('click', handleCleanupImport);
    const atualizarCompetencia = () => {
        renderizarDados();
        renderizarParcelasAE();
    };
    document.getElementById('mesFiltro').addEventListener('change', atualizarCompetencia);
    document.getElementById('anoFiltro').addEventListener('change', atualizarCompetencia);
    document.getElementById('filtroLocal').addEventListener('change', renderizarDados);
    document.getElementById('inputBusca').addEventListener('input', renderizarDados);
};

let cancelarDados = null;
let cancelarContratosAE = null;
// Destinatários ficam no banco (configuracao/emails), fora do código público
let emails = {};

export const onLogin = () => {
    carregarEmails().then((e) => { emails = e; }).catch((err) => console.warn('Falha ao carregar destinatários:', err));
    cancelarDados = carregarDados(setDados, async () => {
        if (!cancelarDados) return;
        mostrarAviso('Usuário sem acesso liberado. Solicite a liberação à TI informando seu e-mail.');
        await handleLogout();
    });
    cancelarContratosAE = carregarContratosAE(setContratosAE, () => {
        mostrarErro('Não foi possível carregar os contratos AE. Verifique as regras de acesso do Firebase.');
    });
    document.getElementById('loginOverlay').style.display = 'none';
    document.getElementById('appContent').style.display = 'block';
    showLoading();
    renderizarDados();
    hideLoading();
};

export const onLogout = () => {
    if (cancelarDados) cancelarDados();
    if (cancelarContratosAE) cancelarContratosAE();
    cancelarDados = null;
    cancelarContratosAE = null;
    dadosCarregados = {};
    contratosAECarregados = {};
    rascunhosParcelasAE.clear();
    renderizarContratosAE();
    limparFormularioContratoAE();
    document.getElementById('loginEmail').value = '';
    document.getElementById('loginPass').value = '';
    document.getElementById('loginOverlay').style.display = 'flex';
    document.getElementById('appContent').style.display = 'none';
};

const handleLogin = async () => {
    const email = document.getElementById('loginEmail').value;
    const senha = document.getElementById('loginPass').value;
    try {
        await login(email, senha);
    } catch (error) {
        mostrarErro(error.message);
    }
};

const atualizarRegrasSenha = () => {
    const senha = document.getElementById('cadSenha').value;
    const lista = document.getElementById('regrasSenha');
    lista.innerHTML = '';
    REGRAS_SENHA.forEach((regra) => {
        const li = document.createElement('li');
        li.textContent = regra.texto;
        if (regra.ok(senha)) li.classList.add('ok');
        lista.appendChild(li);
    });
};

const abrirModalCadastro = () => {
    document.getElementById('cadEmail').value = document.getElementById('loginEmail').value;
    document.getElementById('cadSenha').value = '';
    document.getElementById('cadSenha2').value = '';
    atualizarRegrasSenha();
    document.getElementById('cadastroOverlay').style.display = 'flex';
    document.getElementById('cadEmail').focus();
};

const fecharModalCadastro = () => {
    document.getElementById('cadastroOverlay').style.display = 'none';
};

const abrirModalRedefinir = () => {
    document.getElementById('redEmail').value = document.getElementById('loginEmail').value;
    document.getElementById('redefinirOverlay').style.display = 'flex';
    document.getElementById('redEmail').focus();
};

const fecharModalRedefinir = () => {
    document.getElementById('redefinirOverlay').style.display = 'none';
};

const handleEsqueciSenha = async () => {
    const email = document.getElementById('redEmail').value;
    try {
        await redefinirSenha(email);
        fecharModalRedefinir();
        mostrarSucesso('Se o e-mail estiver cadastrado, enviamos um link para redefinir a senha. Verifique também o spam.');
    } catch (error) {
        mostrarErro(error.message);
    }
};

const handleCadastrar = async () => {
    const email = document.getElementById('cadEmail').value;
    const senha = document.getElementById('cadSenha').value;
    if (senha !== document.getElementById('cadSenha2').value) {
        mostrarErro('As senhas não conferem');
        return;
    }
    if (!senhaValida(senha)) {
        mostrarAviso(`A senha não atende aos requisitos. Falta: ${requisitosFaltantes(senha).join('; ')}`);
        return;
    }
    try {
        await registrar(email, senha);
        fecharModalCadastro();
        mostrarSucesso('Cadastro realizado. Enviamos um link de confirmação ao seu e-mail; confirme-o e depois faça login.');
    } catch (error) {
        mostrarErro(error.message);
    }
};

const handleLogout = async () => {
    try {
        await logout();
    } catch (error) {
        mostrarErro('Erro ao fazer logout');
    }
};

const handleSalvarManual = async () => {
    const { mes, ano } = obterCompetenciaSelecionada();
    const campoVencimento = document.getElementById('mVenc');
    const vencimento = campoVencimento.value;
    if (campoVencimento.validity?.badInput || (vencimento && vencimentoParaCalendario(vencimento, ano)?.data !== vencimento)) {
        mostrarErro('Informe uma data de vencimento válida.');
        return;
    }
    const item = {
        tipo: document.getElementById('mTipo').value,
        local: document.getElementById('mLocal').value,
        pedido: document.getElementById('mPedido').value.trim(),
        codFor: normalizarCodigoFornecedor(document.getElementById('mCodFor').value),
        fornecedor: document.getElementById('mFornecedor').value.toUpperCase(),
        cc: document.getElementById('mCC').value,
        valor: parseMoeda(document.getElementById('mValor').value),
        vencimento: vencimento ? formatarDataContrato(vencimento) : '',
        pagamento: document.getElementById('mPagamento').value,
        status: "Pendente",
        mes,
        ano
    };

    // Validação básica
    if (!item.fornecedor) {
        mostrarErro('Fornecedor é obrigatório');
        return;
    }
    if (item.codFor && !normalizarCodigoFornecedor(item.codFor)) {
        mostrarErro('O código do fornecedor deve ter exatamente 6 números');
        return;
    }
    if (!validarValor(item.valor)) {
        mostrarErro('Valor inválido');
        return;
    }
    try {
        await salvarItem(item);
        salvarNoHistoricoManual(item);
        mostrarSucesso('Item salvo com sucesso');
        // Limpar campos
        ["mPedido", "mCodFor", "mFornecedor", "mCC", "mValor", "mVenc"].forEach(id => document.getElementById(id).value = "");
    } catch (error) {
        mostrarErro(error.message);
    }
};

const calcularFimContratoAE = (inicio, meses) => {
    const [ano, mes, dia] = inicio.split('-').map(Number);
    const alvoMes = mes - 1 + meses;
    const fimMes = new Date(ano, alvoMes + 1, 0).getDate();
    const dataFim = new Date(ano, alvoMes, Math.min(dia, fimMes));
    dataFim.setDate(dataFim.getDate() - 1);
    return `${dataFim.getFullYear()}-${String(dataFim.getMonth() + 1).padStart(2, '0')}-${String(dataFim.getDate()).padStart(2, '0')}`;
};

const formatarDataContrato = (data) => {
    if (!data) return '-';
    const [ano, mes, dia] = data.split('-');
    return `${dia}/${mes}/${ano}`;
};

const obterSituacaoContratoAE = (inicio, fim) => {
    const [anoInicio, mesInicio, diaInicio] = inicio.split('-').map(Number);
    const [ano, mes, dia] = fim.split('-').map(Number);
    const dataFim = new Date(ano, mes - 1, dia);
    const hoje = new Date();
    const inicioUTC = Date.UTC(anoInicio, mesInicio - 1, diaInicio);
    const fimUTC = Date.UTC(ano, mes - 1, dia);
    const hojeUTC = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    if (inicioUTC > hojeUTC) return { texto: `Inicia em ${formatarDataContrato(inicio)}`, classe: '', ativo: false };
    const diasRestantes = (fimUTC - hojeUTC) / 86400000;
    if (diasRestantes < 0) return { texto: 'Encerrado', classe: 'contrato-expirado', ativo: false };
    if (diasRestantes === 0) return { texto: 'Vence hoje', classe: 'contrato-vencendo', ativo: true };

    let mesesRestantes = (dataFim.getFullYear() - hoje.getFullYear()) * 12 + dataFim.getMonth() - hoje.getMonth();
    if (dataFim.getDate() < hoje.getDate()) mesesRestantes--;
    const texto = mesesRestantes < 1 ? 'Menos de 1 mês' : `${mesesRestantes} ${mesesRestantes === 1 ? 'mês' : 'meses'}`;
    return { texto, classe: mesesRestantes <= 2 ? 'contrato-vencendo' : '', ativo: true };
};

const contratosAEOrdenados = () => Object.entries(contratosAECarregados)
    .map(([id, contrato]) => ({ id, ...contrato }))
    .sort((a, b) => a.fim.localeCompare(b.fim) || a.fornecedor.localeCompare(b.fornecedor));

const limparFormularioContratoAE = () => {
    contratoAEEditando = null;
    ['cAEFornecedor', 'cAECodFor'].forEach((id) => delete document.getElementById(id).dataset.preenchidoAutomaticamente);
    ['cAEFornecedor', 'cAECodFor', 'cAEPedido', 'cAEMeses', 'cAECC', 'cAEValor'].forEach((id) => {
        document.getElementById(id).value = '';
    });
    document.getElementById('cAELocal').value = 'MATRIZ';
    document.getElementById('cAELocal').disabled = false;
    document.getElementById('cAEPagamento').value = 'BOLETO';
    document.getElementById('cAEInicio').value = obterDataLocalISO();
    document.getElementById('cAEInicio').disabled = false;
    document.getElementById('cAEMeses').disabled = false;
    ['cAEFornecedor', 'cAECodFor', 'cAEPedido'].forEach((id) => document.getElementById(id).disabled = false);
    document.getElementById('avisoEdicaoContratoAE').hidden = true;
    document.getElementById('btnSalvarContratoAE').textContent = 'CADASTRAR AE';
    document.getElementById('btnCancelarContratoAE').style.display = 'none';
};

const handleSalvarContratoAE = async () => {
    const fornecedor = document.getElementById('cAEFornecedor').value.trim().toUpperCase();
    const codFor = normalizarCodigoFornecedor(document.getElementById('cAECodFor').value);
    const pedido = document.getElementById('cAEPedido').value.trim();
    const inicio = document.getElementById('cAEInicio').value;
    const meses = Number(document.getElementById('cAEMeses').value);
    const cc = document.getElementById('cAECC').value.trim();
    const valorTexto = document.getElementById('cAEValor').value;
    if (!fornecedor || !pedido || !inicio || !Number.isInteger(meses) || meses < 1 || meses > 120) {
        mostrarErro('Informe fornecedor, pedido AE, data de início e duração de 1 a 120 meses.');
        return;
    }
    if (document.getElementById('cAECodFor').value.trim() && !codFor) {
        mostrarErro('O código do fornecedor deve ter exatamente 6 números.');
        return;
    }
    const valor = parseValorAE(valorTexto);
    if (!cc || cc.length > 60 || valor === null) {
        mostrarErro('Informe o centro de custo e um valor mensal válido maior que zero.');
        return;
    }

    const padrao = {
        local: document.getElementById('cAELocal').value,
        cc,
        valor,
        pagamento: document.getElementById('cAEPagamento').value
    };
    if (!padrao.local) {
        mostrarErro('Selecione a filial do contrato.');
        return;
    }
    const contrato = { fornecedor, codFor, pedido, inicio, meses, fim: calcularFimContratoAE(inicio, meses), padrao };
    const anterior = contratoAEEditando ? contratosAECarregados[contratoAEEditando] : null;
    if (contratoAEEditando && !anterior) {
        mostrarErro('O contrato não está mais disponível. Atualize a página.');
        return;
    }
    const botaoSalvar = document.getElementById('btnSalvarContratoAE');
    botaoSalvar.disabled = true;
    try {
        if (anterior && anterior.parcelas) {
            if (inicio !== anterior.inicio || meses !== anterior.meses || pedido !== anterior.pedido
                || fornecedor !== anterior.fornecedor || codFor !== anterior.codFor
                || (anterior.padrao?.local && padrao.local !== anterior.padrao.local)) {
                mostrarErro('Não é possível alterar o pedido, fornecedor, filial ou vigência de um contrato com parcelas.');
                return;
            }
            await atualizarContratoAE(contratoAEEditando, contrato);
            mostrarSucesso('Contrato AE atualizado.');
        } else if (anterior) {
            contrato.parcelas = gerarParcelasAE(inicio, meses, padrao, obterDataLocalISO());
            await inicializarParcelasAE(contratoAEEditando, contrato);
            mostrarSucesso('Contrato atualizado e parcelas geradas.');
        } else {
            contrato.parcelas = gerarParcelasAE(inicio, meses, padrao, obterDataLocalISO());
            await salvarContratoAE(contrato);
            mostrarSucesso('Contrato AE e parcelas cadastrados.');
        }
        salvarNoHistoricoManual({ fornecedor, codFor, cc });
        limparFormularioContratoAE();
    } catch (error) {
        mostrarErro(error.message);
    } finally {
        botaoSalvar.disabled = false;
    }
};

const editarContratoAE = (id) => {
    const contrato = contratosAECarregados[id];
    if (!contrato) return;
    contratoAEEditando = id;
    ['cAEFornecedor', 'cAECodFor'].forEach((campo) => delete document.getElementById(campo).dataset.preenchidoAutomaticamente);
    document.getElementById('cAEFornecedor').value = contrato.fornecedor;
    document.getElementById('cAECodFor').value = contrato.codFor || '';
    document.getElementById('cAEPedido').value = contrato.pedido;
    document.getElementById('cAEInicio').value = contrato.inicio;
    document.getElementById('cAEMeses').value = contrato.meses;
    document.getElementById('cAELocal').value = contrato.padrao?.local || (contrato.parcelas ? '' : 'MATRIZ');
    document.getElementById('cAECC').value = contrato.padrao?.cc || '';
    document.getElementById('cAEValor').value = contrato.padrao ? fmtMoeda(contrato.padrao.valor) : '';
    document.getElementById('cAEPagamento').value = contrato.padrao?.pagamento || 'BOLETO';
    document.getElementById('cAEInicio').disabled = Boolean(contrato.parcelas);
    document.getElementById('cAEMeses').disabled = Boolean(contrato.parcelas);
    document.getElementById('cAELocal').disabled = Boolean(contrato.parcelas && contrato.padrao?.local);
    ['cAEFornecedor', 'cAECodFor', 'cAEPedido'].forEach((campo) => document.getElementById(campo).disabled = Boolean(contrato.parcelas));
    document.getElementById('avisoEdicaoContratoAE').hidden = !contrato.parcelas;
    document.getElementById('avisoEdicaoContratoAE').textContent = contrato.parcelas && !contrato.padrao?.local
        ? 'Este contrato não possui filial definida. Selecione a filial para habilitar as parcelas; depois ela ficará bloqueada.'
        : 'Pedido, fornecedor, filial e vigência ficam bloqueados após a geração. Alterações nos dados padrão não modificam parcelas existentes; para uma nova vigência, cadastre outro contrato.';
    document.getElementById('btnSalvarContratoAE').textContent = 'ATUALIZAR AE';
    document.getElementById('btnCancelarContratoAE').style.display = 'inline-block';
    document.getElementById('cAEFornecedor').focus();
};

const excluirContratoAE = (id) => {
    abrirConfirmacao('EXCLUIR CONTRATO AE', 'Deseja realmente excluir este contrato e todas as suas parcelas? Lançamentos antigos na lista de notas não serão alterados.', async () => {
        try {
            await removerContratoAE(id);
            mostrarSucesso('Contrato AE removido.');
        } catch (error) {
            mostrarErro(error.message);
        }
    }, 'EXCLUIR');
};

const renderizarContratosAE = () => {
    const tabela = document.getElementById('tabelaContratosAE');
    if (!tabela) return;
    const contratos = contratosAEOrdenados();
    tabela.replaceChildren();
    contratos.forEach((contrato) => {
        const situacao = obterSituacaoContratoAE(contrato.inicio, contrato.fim);
        const parcelas = Object.values(contrato.parcelas || {});
        const enviados = parcelas.filter((parcela) => parcela.status === 'Enviado ao CSC').length;
        const linha = document.createElement('tr');
        linha.innerHTML = `
            <td>${esc(contrato.fornecedor)}</td>
            <td>${esc(contrato.codFor || '-')}</td>
            <td>${esc(contrato.pedido)}</td>
            <td>${formatarDataContrato(contrato.inicio)}</td>
            <td>${formatarDataContrato(contrato.fim)}</td>
            <td class="${situacao.classe}">${situacao.texto}</td>
            <td>${parcelas.length ? `${enviados} de ${parcelas.length} (${parcelas.length - enviados} restantes)` : 'Edite para gerar parcelas'}</td>
            <td>
                <button class="btn-editar-contrato" type="button" aria-label="Editar contrato AE"><i class="fas fa-edit"></i></button>
                <button class="btn-excluir-contrato" type="button" aria-label="Excluir contrato AE"><i class="fas fa-trash"></i></button>
            </td>`;
        linha.querySelector('.btn-editar-contrato').addEventListener('click', () => editarContratoAE(contrato.id));
        linha.querySelector('.btn-excluir-contrato').addEventListener('click', () => excluirContratoAE(contrato.id));
        tabela.appendChild(linha);
    });
    const filtro = document.getElementById('filtroContratoAE');
    const selecionado = filtro.value;
    filtro.replaceChildren(new Option('Todos os contratos', ''));
    contratos.forEach((contrato) => filtro.appendChild(new Option(`${contrato.fornecedor} — AE ${contrato.pedido}`, contrato.id)));
    if ([...filtro.options].some((option) => option.value === selecionado)) filtro.value = selecionado;
    renderizarParcelasAE();
};

const dadosParcelaNaLinha = (linha, local) => {
    if (!local) {
        mostrarErro('A filial do contrato não está definida. Edite o contrato para informá-la.');
        return null;
    }
    const valor = linha.querySelector('.parcela-valor').value;
    const valorNumerico = parseValorAE(valor);
    const vencimento = linha.querySelector('.parcela-vencimento').value;
    const cc = linha.querySelector('.parcela-cc').value.trim();
    if (!cc || cc.length > 60 || valorNumerico === null) {
        mostrarErro('Informe o centro de custo e um valor válido maior que zero para a parcela.');
        return null;
    }
    return {
        local,
        cc,
        valor: valorNumerico,
        vencimento,
        pagamento: linha.querySelector('.parcela-pagamento').value
    };
};

const renderizarParcelasAE = () => {
    const tabela = document.getElementById('tabelaParcelasAE');
    const filtro = document.getElementById('filtroContratoAE');
    if (!tabela || !filtro) return;
    const { mes, ano } = obterCompetenciaSelecionada();
    const numeroMes = listaMeses.indexOf(mes) + 1;
    const competenciaSelecionada = `${ano}-${String(numeroMes).padStart(2, '0')}`;
    tabela.replaceChildren();
    contratosAEOrdenados().filter((contrato) => !filtro.value || contrato.id === filtro.value).forEach((contrato) => {
        Object.entries(contrato.parcelas || {}).filter(([competencia]) => competencia === competenciaSelecionada).forEach(([competencia, parcela]) => {
            const enviada = parcela.status === 'Enviado ao CSC';
            const chaveRascunho = `${contrato.id}/${competencia}`;
            const rascunho = rascunhosParcelasAE.get(chaveRascunho);
            const linha = document.createElement('tr');
            const local = contrato.padrao?.local;
            linha.innerHTML = `
                <td>${esc(competencia.slice(5))}/${esc(competencia.slice(0, 4))}</td>
                <td>${local ? esc(local) : 'Filial não definida no contrato'}</td>
                <td>${esc(contrato.pedido)}</td>
                <td>${esc(contrato.fornecedor)}</td>
                <td><input class="input-tabela parcela-cc" aria-label="Centro de custo" value="${esc(parcela.cc)}"></td>
                <td><input class="input-tabela parcela-valor" aria-label="Valor da parcela" value="${fmtMoeda(parcela.valor)}"></td>
                <td><input type="date" class="input-tabela parcela-vencimento" aria-label="Vencimento da parcela" value="${esc(parcela.vencimento)}"></td>
                <td><select class="input-tabela parcela-pagamento" aria-label="Forma de pagamento"><option value="BOLETO" ${parcela.pagamento === 'BOLETO' ? 'selected' : ''}>Boleto</option><option value="DEPOSITO" ${parcela.pagamento === 'DEPOSITO' ? 'selected' : ''}>Depósito</option></select></td>
                <td><span class="status-badge ${enviada ? 'status-enviado' : 'status-pendente'}">${esc(parcela.status)}${parcela.statusAutomatico ? ' (presumido)' : ''}</span></td>
                <td class="parcela-acoes">
                    <button class="btn-acao salvar-parcela" type="button" title="Salvar dados da parcela">Salvar</button>
                    <button class="btn-acao enviar-parcela" type="button" title="Preparar envio ao CSC"><i class="fas fa-paper-plane"></i></button>
                    <button class="btn-editar-contrato status-parcela" type="button">${enviada ? 'Marcar pendente' : 'Marcar enviada'}</button>
                </td>`;

            if (rascunho) {
                linha.querySelector('.parcela-cc').value = rascunho.cc;
                linha.querySelector('.parcela-valor').value = rascunho.valor;
                linha.querySelector('.parcela-vencimento').value = rascunho.vencimento;
                linha.querySelector('.parcela-pagamento').value = rascunho.pagamento;
            }
            const guardarRascunho = () => {
                rascunhosParcelasAE.set(chaveRascunho, {
                    cc: linha.querySelector('.parcela-cc').value,
                    valor: linha.querySelector('.parcela-valor').value,
                    vencimento: linha.querySelector('.parcela-vencimento').value,
                    pagamento: linha.querySelector('.parcela-pagamento').value
                });
            };
            linha.querySelectorAll('input, select').forEach((campo) => {
                campo.addEventListener('input', guardarRascunho);
                campo.addEventListener('change', guardarRascunho);
            });
            const salvarDados = async () => {
                const dados = dadosParcelaNaLinha(linha, local);
                if (!dados) return null;
                const rascunhoSalvo = rascunhosParcelasAE.get(chaveRascunho);
                await atualizarParcelaAE(contrato.id, competencia, dados);
                if (rascunhosParcelasAE.get(chaveRascunho) === rascunhoSalvo) rascunhosParcelasAE.delete(chaveRascunho);
                renderizarParcelasAE();
                return dados;
            };
            linha.querySelector('.salvar-parcela').addEventListener('click', async () => {
                try {
                    if (await salvarDados()) mostrarSucesso('Parcela atualizada.');
                } catch (error) {
                    mostrarErro(error.message);
                }
            });
            linha.querySelector('.enviar-parcela').addEventListener('click', async () => {
                const dados = dadosParcelaNaLinha(linha, local);
                if (!dados) return;
                if (!dados.vencimento) {
                    mostrarErro('Informe o vencimento antes de preparar o envio.');
                    return;
                }
                if (!emails.servicos) {
                    mostrarErro('Destinatários de e-mail não configurados.');
                    return;
                }
                try {
                    const rascunhoSalvo = rascunhosParcelasAE.get(chaveRascunho);
                    await atualizarParcelaAE(contrato.id, competencia, dados);
                    if (rascunhosParcelasAE.get(chaveRascunho) === rascunhoSalvo) rascunhosParcelasAE.delete(chaveRascunho);
                    renderizarParcelasAE();
                    const item = { ...contrato, ...dados, contratoAEId: contrato.id, vencimento: formatarDataContrato(dados.vencimento) };
                    const corpo = `${gerarTextoEmail(item)}\n\nCompetência: ${competencia.slice(5)}/${competencia.slice(0, 4)}.`;
                    const assunto = `Enc. ${item.local} - Pedido AE: ${item.pedido} - Fornecedor: ${item.codFor || ''} - ${item.fornecedor} - Valor: R$ ${fmtMoeda(item.valor)} - C/C: ${item.cc} - Venc.: ${item.vencimento}`;
                    abrirModal('Preparar envio de parcela AE', `${corpo}\n\nApós enviar o e-mail, marque a parcela como enviada.`, [
                        { txt: 'ABRIR E-MAIL', cl: 'btn-primary-modal', fn: () => {
                            window.location.href = `mailto:${emails.servicos}?cc=${emails.ccServicos || ''}&subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
                            fecharModal();
                        }}
                    ]);
                } catch (error) {
                    mostrarErro(error.message);
                }
            });
            linha.querySelector('.status-parcela').addEventListener('click', async () => {
                try {
                    const dados = enviada ? null : dadosParcelaNaLinha(linha, local);
                    if (!enviada && (!dados || !dados.vencimento)) {
                        if (dados) mostrarErro('Informe o vencimento antes de marcar a parcela como enviada.');
                        return;
                    }
                    const rascunhoSalvo = rascunhosParcelasAE.get(chaveRascunho);
                    await atualizarParcelaAE(contrato.id, competencia, {
                        ...dados,
                        status: enviada ? 'Pendente' : 'Enviado ao CSC',
                        statusAutomatico: false
                    });
                    if (!enviada) {
                        if (rascunhosParcelasAE.get(chaveRascunho) === rascunhoSalvo) rascunhosParcelasAE.delete(chaveRascunho);
                        renderizarParcelasAE();
                    }
                    mostrarSucesso(enviada ? 'Parcela marcada como pendente.' : 'Parcela marcada como enviada ao CSC.');
                } catch (error) {
                    mostrarErro(error.message);
                }
            });
            tabela.appendChild(linha);
        });
    });
};

export const setContratosAE = (contratos) => {
    contratosAECarregados = contratos;
    importarRelacoesDosDados(contratos);
    atualizarAnosFiltro();
    renderizarContratosAE();
};

const handleCSVImport = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const csvText = e.target.result;
            const dados = parseCSV(csvText);
            const { mes: mesAtual, ano: anoAtual } = obterCompetenciaSelecionada();

            console.log('=== INICIANDO IMPORTAÇÃO CSV ===');
            console.log(`Total de linhas: ${dados.length}`);
            console.log(`Competência selecionada: ${mesAtual}/${anoAtual}`);
            console.log('Primeiras linhas:', dados.slice(0, 2));

            let processados = 0;
            let ignorados = 0;
            let erros = [];
            let pedidosProcessados = {}; // Rastrear pedidos nesta importação
            let pedidosDuplicados = []; // Rastrear duplicatas

            for (let idx = 0; idx < dados.length; idx++) {
                const linha = dados[idx];
                
                try {
                    // Extrair apenas os campos especificados do novo modelo CSV
                    const codigoFilial = (linha.Filial || '').trim();
                    const nomeFilial = deParaFilial[codigoFilial];
                    const pedido = (linha['Nº PC'] || linha['NC PC'] || linha['Numero PC'] || '').trim();
                    const codFor = (linha['Cod. Fornecedor'] || linha['CodFornecedor'] || '').trim();
                    const fornecedor = (linha.Fornecedor || '').trim().toUpperCase();
                    const cc = (linha['C. Custos'] || linha['C.Custos'] || linha['C. de custos'] || '').trim();
                    const valor = parseMoeda(linha.Valor);

                    console.log(`\nLinha ${idx + 1}:`, {
                        codigoFilial,
                        nomeFilial,
                        pedido,
                        codFor,
                        fornecedor: fornecedor.substring(0, 30),
                        cc,
                        valor,
                        linhaRaw: linha
                    });

                    // Validar campos obrigatórios
                    if (!codigoFilial) {
                        erros.push(`Linha ${idx + 1}: Filial vazia`);
                        ignorados++;
                        continue;
                    }

                    if (!nomeFilial) {
                        erros.push(`Linha ${idx + 1}: Filial desconhecida (${codigoFilial}) - Verifique o código`);
                        ignorados++;
                        continue;
                    }

                    if (!pedido) {
                        erros.push(`Linha ${idx + 1}: Nº PC vazio`);
                        ignorados++;
                        continue;
                    }

                    if (!codFor) {
                        erros.push(`Linha ${idx + 1}: Cod. Fornecedor vazio (PC: ${pedido})`);
                        ignorados++;
                        continue;
                    }

                    if (!fornecedor) {
                        erros.push(`Linha ${idx + 1}: Fornecedor vazio (PC: ${pedido})`);
                        ignorados++;
                        continue;
                    }

                    if (!valor || isNaN(valor) || valor <= 0) {
                        erros.push(`Linha ${idx + 1}: Valor inválido (${linha.Valor}) para PC ${pedido}`);
                        ignorados++;
                        continue;
                    }

                    if (!cc) {
                        erros.push(`Linha ${idx + 1}: Centro de Custos vazio (PC: ${pedido})`);
                        ignorados++;
                        continue;
                    }

                    // ===== VERIFICAÇÃO DE DUPLICAÇÃO =====
                    // Verificar se o pedido já existe no Firebase
                    const pedidoExistente = await verificarPedidoExistente(pedido, mesAtual, anoAtual);
                    
                    if (pedidoExistente) {
                        // Se o pedido existe, verificar se é do mesmo fornecedor
                        if (pedidoExistente.fornecedor !== fornecedor) {
                            erros.push(`Linha ${idx + 1}: Pedido ${pedido} já existe com fornecedor diferente (${pedidoExistente.fornecedor}) - não é permitido múltiplos fornecedores para o mesmo pedido`);
                            ignorados++;
                            continue;
                        } else {
                            // Mesmo pedido, mesmo fornecedor = duplicata
                            erros.push(`Linha ${idx + 1}: Pedido ${pedido} do fornecedor ${fornecedor} já foi importado - duplicata ignorada`);
                            ignorados++;
                            pedidosDuplicados.push({ pedido, fornecedor });
                            continue;
                        }
                    }

                    // Verificar se o pedido já foi processado nesta importação
                    if (pedidosProcessados[pedido]) {
                        // Se foi processado, verificar se é do mesmo fornecedor
                        if (pedidosProcessados[pedido] !== fornecedor) {
                            erros.push(`Linha ${idx + 1}: Pedido ${pedido} aparece múltiplas vezes neste arquivo com fornecedores diferentes - não é permitido`);
                            ignorados++;
                            continue;
                        } else {
                            // Mesmo pedido, mesmo fornecedor = duplicata neste arquivo
                            erros.push(`Linha ${idx + 1}: Pedido ${pedido} aparece múltiplas vezes neste arquivo - duplicata ignorada`);
                            ignorados++;
                            pedidosDuplicados.push({ pedido, fornecedor });
                            continue;
                        }
                    }

                    // Registrar o pedido como processado
                    pedidosProcessados[pedido] = fornecedor;

                    // Criar novo item com os campos da importação
                    const item = {
                        tipo: "SERVICO",  // Padrão para importação CSV
                        local: nomeFilial,
                        pedido: pedido,
                        codFor: codFor,
                        fornecedor: fornecedor,
                        cc: cc,
                        valor: valor,
                        vencimento: "",
                        pagamento: "BOLETO",
                        status: "Pendente",
                        mes: mesAtual,
                        ano: anoAtual,
                        dataImportacao: new Date().toISOString()
                    };

                    // Salvar item
                    await salvarItem(item);
                    processados++;
                    console.log(`✓ Linha ${idx + 1} processada com sucesso`);

                } catch (error) {
                    const msg = `Linha ${idx + 1}: Erro - ${error.message}`;
                    erros.push(msg);
                    ignorados++;
                    console.error(msg, linha, error);
                }
            }

            console.log('\n=== RESUMO DA IMPORTAÇÃO ===');
            console.log(`✓ Processados: ${processados}`);
            console.log(`✗ Ignorados: ${ignorados}`);
            console.log(`Duplicatas detectadas: ${pedidosDuplicados.length}`);
            console.log(`Erros: `, erros);

            // Exibir resultados
            let mensagem = `RESUMO DA IMPORTAÇÃO:\n\n✓ ${processados} lançamentos importados com sucesso`;
            
            if (pedidosDuplicados.length > 0) {
                mensagem += `\n⚠️ ${pedidosDuplicados.length} pedidos duplicados foram ignorados (já existentes)`;
            }

            if (ignorados > 0) {
                mensagem += `\n✗ ${ignorados} linhas ignoradas`;
                if (erros.length > 0) {
                    mensagem += '\n\nMotivos dos erros:';
                    erros.slice(0, 5).forEach(err => mensagem += '\n• ' + err);
                    if (erros.length > 5) {
                        mensagem += `\n... e mais ${erros.length - 5} erros (veja console para detalhes completos)`;
                    }
                }
            }

            if (processados > 0) {
                mostrarSucesso(mensagem);
            } else if (ignorados > 0) {
                mostrarAviso(mensagem);
            } else {
                mostrarSucesso(mensagem);
            }

            // Limpar o input de arquivo para permitir reimportar o mesmo arquivo sem recarregar a página
            const csvInput = document.getElementById('csvInput');
            if (csvInput) csvInput.value = '';

        } catch (error) {
            console.error('Erro geral na importação:', error);
            mostrarErro(`Erro ao processar arquivo: ${error.message}`);
            const csvInput = document.getElementById('csvInput');
            if (csvInput) csvInput.value = '';
        }
    };
    reader.readAsText(file);
};

const handleCleanupImport = async () => {
    const { mes: mesAtual, ano: anoAtual } = obterCompetenciaSelecionada();

    abrirConfirmacao(
        'ATENÇÃO',
        `Você está prestes a DELETAR TODOS os lançamentos de ${mesAtual}/${anoAtual}.\n\nEsta ação não pode ser desfeita!`,
        async () => {
            // Deletar TODOS os itens da competência selecionada
            const itensParaRemover = Object.entries(dadosCarregados)
                .map(([id, item]) => ({ id, ...item }))
                .filter(item => correspondeCompetencia(item, mesAtual, anoAtual));

            if (itensParaRemover.length === 0) {
                mostrarErro(`Nenhum lançamento encontrado para ${mesAtual}/${anoAtual}.`);
                return;
            }

            let removidos = 0;
            let erros = 0;
            
            console.log(`Iniciando limpeza de ${itensParaRemover.length} registros para ${mesAtual}/${anoAtual}`);
            
            for (const item of itensParaRemover) {
                try {
                    await removerItem(item.id);
                    removidos++;
                } catch (error) {
                    erros++;
                    console.error('Erro ao remover item:', item.id, error);
                }
            }

            let mensagem = `✓ ${removidos} lançamentos removidos de ${mesAtual}/${anoAtual}`;
            if (erros > 0) {
                mensagem += `\n⚠️ ${erros} erros durante a limpeza`;
            }
            
            console.log(`Limpeza concluída: ${removidos} removidos, ${erros} erros`);
            mostrarSucesso(mensagem);
            
            // Recarregar dados
            renderizarDados();
        },
        'EXCLUIR',
        'CANCELAR'
    );
};

const getGrupoExibicao = (item) => {
    if (item.status === 'Enviado ao CSC') return 3;
    if (item.pedido && String(item.pedido).trim() !== '') return 1;
    return 2;
};

const getTextoGrupo = (group) => {
    if (group === 1) return 'Notas com Nº PC';
    if (group === 2) return 'Notas Pendentes';
    return 'Notas enviadas ao CSC';
};

const criarLinhaGrupo = (texto, colSpan = 10) => {
    const tr = document.createElement('tr');
    tr.className = 'table-group-row';
    tr.innerHTML = `<td colspan="${colSpan}">${esc(texto)}</td>`;
    return tr;
};

export const renderizarDados = () => {
    if (!dadosCarregados) return;

    const { mes: mesAtu, ano: anoAtu } = obterCompetenciaSelecionada();
    const localF = document.getElementById('filtroLocal').value;
    const busca = document.getElementById('inputBusca').value.toLowerCase();

    const itens = Object.keys(dadosCarregados).map(id => ({ id, ...dadosCarregados[id] }))
        .filter(i => {
            const termo = String((i.pedido || "") + (i.fornecedor || "") + (i.codFor || "")).toLowerCase();
            return correspondeCompetencia(i, mesAtu, anoAtu) && (localF === "TODOS" || i.local === localF) && termo.includes(busca);
        })
        .sort((a, b) => {
            const ga = getGrupoExibicao(a);
            const gb = getGrupoExibicao(b);
            if (ga !== gb) return ga - gb;
            if (ga === 1) {
                return String(a.pedido || '').localeCompare(String(b.pedido || ''), undefined, { numeric: true, sensitivity: 'base' }) || String(a.fornecedor || '').localeCompare(String(b.fornecedor || ''), undefined, { sensitivity: 'base' });
            }
            return String(a.fornecedor || '').localeCompare(String(b.fornecedor || ''), undefined, { sensitivity: 'base' });
        });

    const tServ = document.getElementById('tabelaServico');
    const tProd = document.getElementById('tabelaProduto');
    tServ.innerHTML = ""; tProd.innerHTML = "";

    const servicos = itens.filter(item => item.tipo === "SERVICO");
    const produtos = itens.filter(item => item.tipo === "PRODUTO");

    let pVal = 0, eVal = 0, pCount = 0, eCount = 0;
    let pCountServico = 0, pCountProduto = 0;

    const renderGrupo = (lista, container) => {
        let ultimoGrupo = null;
        lista.forEach(item => {
            const grupo = getGrupoExibicao(item);
            if (grupo !== ultimoGrupo) {
                container.appendChild(criarLinhaGrupo(getTextoGrupo(grupo), 10));
                ultimoGrupo = grupo;
            }

            const isEnv = item.status === "Enviado ao CSC";
            if (!isEnv) {
                pVal += item.valor;
                pCount++;
                if (item.tipo === "SERVICO") {
                    pCountServico++;
                } else if (item.tipo === "PRODUTO") {
                    pCountProduto++;
                }
            } else {
                eVal += item.valor;
                eCount++;
            }
            const tr = document.createElement('tr');
            tr.classList.add(`row-grupo-${grupo}`);
            if (isEnv) tr.classList.add('row-enviada');

            const tdPedido = `<td class="col-pedido">${item.contratoAEId ? '<span class="badge-ae">AE</span>' : ''}<input type="text" value="${esc(item.pedido)}" class="input-tabela" ${item.contratoAEId ? 'readonly aria-label="Pedido AE vinculado ao contrato"' : `onblur="atualizarCampo('${esc(item.id)}', 'pedido', this.value)"`}></td>`;
            const tdValor = `<td class="col-valor">R$ <input type="text" value="${fmtMoeda(item.valor)}" class="input-tabela col-valor" onblur="atualizarCampo('${esc(item.id)}', 'valor', this.value)"></td>`;

            const tdPagamento = `<td>
                    <select class="input-tabela" onchange="atualizarCampo('${esc(item.id)}', 'pagamento', this.value)">
                        <option value="BOLETO" ${item.pagamento === 'DEPOSITO' ? '' : 'selected'}>Boleto</option>
                        <option value="DEPOSITO" ${item.pagamento === 'DEPOSITO' ? 'selected' : ''}>Deposito</option>
                    </select>
                </td>`;

            const vencimento = vencimentoParaCalendario(item.vencimento, anoAtu);
            const avisoVencimento = vencimento?.presumido
                ? `<span class="aviso-vencimento">Ano ${anoAtu} presumido</span><button type="button" class="btn-editar-contrato" onclick="atualizarVencimento('${esc(item.id)}', this.parentElement.querySelector('input'))">Confirmar data</button>`
                : item.vencimento && !vencimento
                    ? `<span class="aviso-vencimento">Data anterior: ${esc(item.vencimento)}. Selecione uma data válida.</span>`
                    : '';
            const htmlBase = `
                <td>${esc(item.local)}</td>
                ${tdPedido}
                <td class="col-codfor">${esc(item.codFor)}</td>
                <td>${esc(item.fornecedor)}</td>
                <td class="col-cc">${esc(item.cc)}</td>
                ${tdValor}
                <td class="col-venc"><input type="date" value="${esc(vencimento?.data || '')}" class="input-tabela" aria-label="Vencimento" onchange="atualizarVencimento('${esc(item.id)}', this)">${avisoVencimento}</td>
                ${tdPagamento}
                <td><span class="status-badge ${isEnv ? 'status-enviado' : 'status-pendente'}">${esc(item.status)}</span></td>`;

            const acoes = `<td>
                <button onclick="abrirModalItem('${esc(item.id)}')" class="btn-acao">
                    <i class="fas ${item.tipo === 'SERVICO' ? 'fa-paper-plane' : 'fa-copy'}"></i>
                </button>
                <button onclick="removerItemUI('${esc(item.id)}')" class="btn-acao-del"><i class="fas fa-trash"></i></button>
            </td>`;

            tr.innerHTML = htmlBase + acoes;
            container.appendChild(tr);
        });
    };

    renderGrupo(servicos, tServ);
    renderGrupo(produtos, tProd);

    document.getElementById('totalPendente').innerText = "R$ " + fmtMoeda(pVal);
    document.getElementById('totalEnviado').innerText = "R$ " + fmtMoeda(eVal);
    document.getElementById('countPendente').innerHTML = `Total: ${pCount} notas<br>Serviço: ${pCountServico}<br>Produto: ${pCountProduto}`;
    document.getElementById('countEnviado').innerText = eCount + " notas";



    const prepararEmailPedidos = (aprovacao) => {
        if (atualizacoesCamposPendentes) {
            return mostrarAviso('Aguarde o salvamento das alterações antes de preparar o e-mail.');
        }
        const pedidos = itens.filter(i => i.status === 'Pendente'
            && typeof i.pedido === 'string' && i.pedido.trim()
            && typeof i.vencimento === 'string' && i.vencimento.trim()
            && vencimentoParaCalendario(i.vencimento.trim(), anoAtu)?.data
            && (aprovacao ? i.valor > 10000 : i.valor <= 10000));
        if (!pedidos.length) {
            return mostrarErro(`Nenhum pedido pendente ${aprovacao ? 'acima de' : 'até'} R$ 10 mil com vencimento válido preenchido.`);
        }

        const destinatario = aprovacao ? emails.aprovacao : emails.pedidosAte10Mil;
        if (!destinatario) {
            return mostrarErro(aprovacao
                ? 'Destinatário de aprovação não configurado.'
                : 'Destinatário de pedidos até R$ 10 mil não configurado no Firebase.');
        }
        const saudacao = aprovacao ? 'Juliana, tudo bem?' : 'Olá, tudo bem?';
        const introducao = aprovacao ? 'Segue abaixo os pedidos aguardando aprovação:' : 'Segue abaixo os pedidos pendentes:';
        const linhas = pedidos.map(i =>
            `${i.local} - Pedido: ${i.pedido || ''} - Fornecedor: ${i.codFor || ''} - ${i.fornecedor} - Valor: R$ ${fmtMoeda(i.valor)} - C/C: ${i.cc || ''} - Venc.: ${i.vencimento || ''}.`
                .replace(/[\r\n\u2028\u2029]+/g, ' ')
        );
        // O Outlook converte este separador em quebras simples, evitando espaçamento irregular.
        const corpoEmail = [saudacao, '', introducao, '', linhas.join('\u2028\u2028')].join('\r\n');
        const copia = aprovacao ? emails.ccAprovacao || '' : '';
        const assunto = aprovacao ? 'Pedidos aguardando aprovação' : 'Pedidos Aguardando Aprovação';
        const parametros = [`subject=${encodeURIComponent(assunto)}`];
        if (copia) parametros.push(`cc=${encodeURIComponent(copia)}`);
        parametros.push(`body=${encodeURIComponent(corpoEmail)}`);
        window.location.href = `mailto:${destinatario}?${parametros.join('&')}`;
    };
    document.getElementById('btnAbaixo10k').onclick = () => prepararEmailPedidos(false);
    document.getElementById('btnAprovacao').onclick = () => prepararEmailPedidos(true);
};

export const setDados = (dados) => {
    dadosCarregados = dados;
    importarRelacoesDosDados(dados);
    renderizarDados();
};

// Funções globais para onblur e onclick
window.atualizarVencimento = (id, campo) => {
    if (campo.validity.badInput) {
        mostrarErro('Informe uma data de vencimento válida.');
        return;
    }
    return window.atualizarCampo(id, 'vencimento', campo.value);
};

window.atualizarCampo = async (id, campo, valor) => {
    if (campo === 'vencimento' && valor && vencimentoParaCalendario(valor)?.data !== valor) {
        mostrarErro('Informe uma data de vencimento válida.');
        return;
    }
    const valorFinal = campo === 'valor' ? parseMoeda(valor)
        : campo === 'vencimento' && valor ? formatarDataContrato(valor) : valor;
    atualizacoesCamposPendentes++;
    document.getElementById('btnAbaixo10k').disabled = true;
    document.getElementById('btnAprovacao').disabled = true;
    try {
        await atualizarItem(id, campo, valorFinal);
    } catch (error) {
        mostrarErro(error.message);
        renderizarDados();
    } finally {
        atualizacoesCamposPendentes--;
        if (!atualizacoesCamposPendentes) {
            document.getElementById('btnAbaixo10k').disabled = false;
            document.getElementById('btnAprovacao').disabled = false;
        }
    }
};

window.abrirModalItem = async (id) => {
    try {
        const item = await obterItem(id);
        const corpoEmail = gerarTextoEmail(item);
        const rotuloPedido = item.contratoAEId ? 'Pedido AE' : 'Pedido';
        const assunto = `Enc. ${item.local} - ${rotuloPedido}: ${item.pedido || ''} - Fornecedor: ${item.codFor || ''} - ${item.fornecedor} - Valor: R$ ${fmtMoeda(item.valor)} - C/C: ${item.cc || ''} - Venc.: ${item.vencimento || ''}`;

        if (item.tipo === 'SERVICO') {
            abrirModal("Tratar Serviço", corpoEmail, [
                { txt: "ENVIAR E-MAIL", cl: "btn-primary-modal", fn: () => {
                    if (!emails.servicos) return mostrarErro("Destinatários de e-mail não configurados.");
                    window.location.href = `mailto:${emails.servicos}?cc=${emails.ccServicos}&subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpoEmail)}`;
                    atualizarItem(id, 'status', 'Enviado ao CSC');
                    fecharModal();
                }},
                { txt: "MARCAR COMO ENVIADO", cl: "btn-secondary-modal", fn: () => {
                    atualizarItem(id, 'status', 'Enviado ao CSC');
                    fecharModal();
                }}
            ]);
        } else {
            const textoCopia = corpoEmail;
            abrirModal("Copiar Dados Produto", textoCopia, [
                { txt: "COPIAR E MARCAR", cl: "btn-primary-modal", fn: () => {
                    navigator.clipboard.writeText(textoCopia).then(() => {
                        mostrarSucesso("Mensagem copiada!");
                        atualizarItem(id, 'status', 'Enviado ao CSC');
                        fecharModal();
                    });
                }}
            ]);
        }
    } catch (error) {
        mostrarErro(error.message);
    }
};

window.removerItemUI = async (id) => {
    abrirConfirmacao(
        'EXCLUIR ITEM',
        'Deseja realmente excluir este item?',
        async () => {
            try {
                await removerItem(id);
                mostrarSucesso("Item removido");
            } catch (error) {
                mostrarErro(error.message);
            }
        },
        'EXCLUIR',
        'CANCELAR'
    );
};

const gerarTextoEmail = (c) => {
    const vFmt = fmtMoeda(c.valor);
    const rotuloPedido = c.contratoAEId ? 'Pedido AE' : 'Pedido';
    return `Bom dia! \n\nSegue Para Lançamento: \n${c.local} - ${rotuloPedido}: ${c.pedido || ''} - Fornecedor: ${c.codFor || ''} - ${c.fornecedor} - Valor: R$ ${vFmt} - C/C: ${c.cc || ''} - Venc.: ${c.vencimento || ''} \n\nPagamento via: ${c.pagamento}.`;
};

const abrirModal = (t, p, btns) => {
    document.getElementById('modalTitle').innerText = t; 
    document.getElementById('modalPreview').innerText = p;
    const c = document.getElementById('modalActions'); c.innerHTML = "";
    btns.forEach(b => {
        const el = document.createElement('button'); el.innerText = b.txt; el.className = `modal-btn ${b.cl}`; el.onclick = b.fn; c.appendChild(el);
    });
    const bc = document.createElement('button'); bc.innerText = "CANCELAR"; bc.className = "modal-btn btn-secondary-modal"; bc.onclick = fecharModal; c.appendChild(bc);
    document.getElementById('modalApp').style.display = 'flex';
};

const fecharModal = () => {
    document.getElementById('modalApp').style.display = 'none';
};

const abrirConfirmacao = (titulo, mensagem, fnConfirmar, textoConfirmar = 'OK', textoCancelar = 'CANCELAR') => {
    abrirModal(titulo, mensagem, [
        { txt: textoConfirmar, cl: 'btn-primary-modal', fn: async () => {
            await fnConfirmar();
            fecharModal();
        }}
    ]);
};

const showLoading = () => {
    document.getElementById('loadingIndicator').style.display = 'block';
};

const hideLoading = () => {
    document.getElementById('loadingIndicator').style.display = 'none';
};
