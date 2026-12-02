import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { esc, fmtMoeda, gerarParcelasAE, parseValorAE, parseMoeda, parseCSV, correspondeCompetencia, validarData, validarValor } from '../utils.js';
import { listaMeses, deParaFilial } from '../config.js';

const source = readFileSync(new URL('../ui.js', import.meta.url), 'utf8')
    .replace(/^import .*;\s*$/gm, '')
    .replace(/^export /gm, '');

function criarInterface(relacoes = []) {
    const elements = new Map();
    const storage = new Map([['erp_vaccinar_manual_history', JSON.stringify({ fornecedorCodigos: relacoes })]]);
    const chamadas = [];
    const erros = [];
    const leituras = [];
    const element = () => ({
        value: '', dataset: {}, style: {}, disabled: false, children: [], events: {},
        classList: { add() {} },
        controls: {}, attributes: {},
        addEventListener(tipo, fn) { this.events[tipo] = fn; },
        setAttribute(name, value) { this.attributes[name] = value; },
        getAttribute(name) { return this.attributes[name]; },
        replaceChildren(...children) { this.children = children; },
        appendChild(child) { this.children.push(child); },
        querySelector(selector) {
            if (!this.controls[selector]) this.controls[selector] = element();
            return this.controls[selector];
        },
        querySelectorAll() { return []; },
        set innerHTML(value) { this.html = value; this.children = []; },
        get innerHTML() { return this.html || ''; },
        focus() { this.focused = true; }
    });
    const document = {
        documentElement: { setAttribute() {} },
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, element());
            return elements.get(id);
        },
        createElement: element
    };
    const context = vm.createContext({
        document, window: {},
        localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        listaMeses, deParaFilial, REGRAS_SENHA: [], esc, fmtMoeda, gerarParcelasAE, parseValorAE, parseMoeda, parseCSV,
        correspondeCompetencia, validarData, validarValor,
        mostrarErro: (message) => erros.push(message), mostrarSucesso() {}, mostrarAviso() {},
        FileReader: class {
            readAsText(file) { leituras.push(this.onload({ target: { result: file.text } })); }
        },
        salvarItem: async (item) => chamadas.push(['salvarItem', item]),
        removerItem: async (id) => chamadas.push(['removerItem', id]),
        verificarPedidoExistente: async (pedido, mes, ano) => {
            chamadas.push(['verificarPedido', pedido, mes, ano]);
            return null;
        },
        salvarContratoAE: async (contrato) => chamadas.push(['criar', contrato]),
        atualizarContratoAE: async (id, contrato) => chamadas.push(['atualizar', id, contrato]),
        inicializarParcelasAE: async (id, contrato) => chamadas.push(['inicializar', id, contrato])
    });
    vm.runInContext(source, context);
    vm.runInContext('initUI()', context);
    return { context, elements, chamadas, erros, leituras };
}

function digitar(element, value) {
    element.value = value;
    element.events.input({ target: element });
}

test('abas alternam os painéis sem alterar os totais gerais e aceitam navegação por teclado', () => {
    const { context, elements } = criarInterface();
    const servico = elements.get('abaServico');
    const produto = elements.get('abaProduto');
    assert.equal(servico.getAttribute('aria-selected'), 'true');
    assert.equal(elements.get('painelServico').hidden, false);
    assert.equal(elements.get('painelProduto').hidden, true);

    context.notasTeste = {
        servico: { tipo: 'SERVICO', mes: 'JANEIRO', ano: 2027, fornecedor: 'SERVICO', valor: 100, status: 'Pendente' },
        produto: { tipo: 'PRODUTO', mes: 'JANEIRO', ano: 2027, fornecedor: 'PRODUTO', valor: 200, status: 'Pendente' }
    };
    elements.get('mesFiltro').value = 'JANEIRO';
    elements.get('anoFiltro').value = '2027';
    elements.get('filtroLocal').value = 'TODOS';
    vm.runInContext('dadosCarregados = notasTeste; renderizarDados()', context);
    assert.equal(elements.get('totalPendente').innerText, 'R$ 300,00');

    produto.events.click();
    assert.equal(produto.getAttribute('aria-selected'), 'true');
    assert.equal(produto.tabIndex, 0);
    assert.equal(servico.tabIndex, -1);
    assert.equal(elements.get('painelServico').hidden, true);
    assert.equal(elements.get('painelProduto').hidden, false);
    assert.equal(elements.get('totalPendente').innerText, 'R$ 300,00');
    assert.equal(elements.get('tabelaServico').children.length, 2);
    assert.equal(elements.get('tabelaProduto').children.length, 2);

    let prevenido = false;
    produto.events.keydown({ key: 'ArrowLeft', preventDefault() { prevenido = true; } });
    assert.equal(prevenido, true);
    assert.equal(servico.getAttribute('aria-selected'), 'true');
    assert.equal(servico.focused, true);
    assert.equal(elements.get('painelProduto').hidden, true);
});

test('autocomplete AE preserva dados digitados e não escolhe fornecedor ambíguo', () => {
    const { elements } = criarInterface([
        { fornecedor: 'ALFA', codFor: '123456' },
        { fornecedor: 'BETA LTDA', codFor: '123456' },
        { fornecedor: 'GAMA', codFor: '654321' }
    ]);
    const fornecedor = elements.get('cAEFornecedor');
    const codigo = elements.get('cAECodFor');

    digitar(fornecedor, 'NOVO FORNECEDOR');
    digitar(codigo, '111111');
    assert.equal(fornecedor.value, 'NOVO FORNECEDOR');
    assert.equal(codigo.value, '111111');

    digitar(fornecedor, '');
    digitar(codigo, '123456');
    assert.equal(fornecedor.value, '');
    assert.deepEqual(elements.get('historicoAEFornecedores').children.map((option) => option.value), ['ALFA', 'BETA LTDA']);

    digitar(codigo, '654321');
    assert.equal(fornecedor.value, 'GAMA');
    digitar(codigo, '111111');
    assert.equal(fornecedor.value, '');
});

test('cadastra parcelas e inicializa contrato antigo sem recriar parcelas existentes', async () => {
    const { context, chamadas, erros } = criarInterface();
    const preencher = (id, value) => { context.document.getElementById(id).value = value; };
    preencher('cAEFornecedor', 'Empresa');
    preencher('cAECodFor', '123456');
    preencher('cAEPedido', 'AE-1');
    preencher('cAEInicio', '2020-12-01');
    preencher('cAEMeses', '2');
    preencher('cAELocal', 'MATRIZ');
    preencher('cAECC', '123');
    preencher('cAEValor', '1.234,56');
    preencher('cAEPagamento', 'BOLETO');
    await vm.runInContext('handleSalvarContratoAE()', context);
    assert.equal(chamadas[0][0], 'criar');
    assert.deepEqual(Object.keys(chamadas[0][1].parcelas), ['2020-12', '2021-01']);
    assert.equal(chamadas[0][1].parcelas['2020-12'].statusAutomatico, true);

    context.contratoTeste = { ...chamadas[0][1] };
    delete context.contratoTeste.parcelas;
    vm.runInContext("contratosAECarregados = { antigo: contratoTeste }; editarContratoAE('antigo')", context);
    await vm.runInContext('handleSalvarContratoAE()', context);
    assert.equal(chamadas[1][0], 'inicializar');
    assert.equal(Object.keys(chamadas[1][2].parcelas).length, 2);

    context.contratoTeste.parcelas = chamadas[1][2].parcelas;
    vm.runInContext("editarContratoAE('antigo')", context);
    preencher('cAEValor', '2.000,00');
    await vm.runInContext('handleSalvarContratoAE()', context);
    assert.equal(chamadas[2][0], 'atualizar');
    assert.equal('parcelas' in chamadas[2][2], false);
    assert.deepEqual(erros, []);
});

test('filtro de competência mostra apenas a parcela e as notas do mês e ano selecionados', () => {
    const { context, elements } = criarInterface();
    const parcela = { local: 'MATRIZ', cc: '123', valor: 100, vencimento: '', pagamento: 'BOLETO', status: 'Pendente' };
    context.contratoTeste = {
        fornecedor: 'EMPRESA', pedido: 'AE-1', inicio: '2026-12-01', fim: '2027-02-28',
        parcelas: { '2026-12': parcela, '2027-01': parcela, '2027-02': parcela }
    };
    context.notasTeste = {
        antiga: { tipo: 'SERVICO', mes: 'JANEIRO', fornecedor: 'ANTIGA', valor: 100, status: 'Pendente' },
        nova: { tipo: 'SERVICO', mes: 'JANEIRO', ano: 2027, fornecedor: 'NOVA', valor: 200, status: 'Pendente' }
    };
    vm.runInContext("contratosAECarregados = { contrato: contratoTeste }; dadosCarregados = notasTeste", context);
    elements.get('filtroLocal').value = 'TODOS';
    const mes = elements.get('mesFiltro');
    const ano = elements.get('anoFiltro');
    mes.value = 'JANEIRO';
    ano.value = '2027';
    ano.events.change();
    assert.equal(elements.get('tabelaParcelasAE').children.length, 1);
    assert.match(elements.get('tabelaParcelasAE').children[0].innerHTML, /01\/2027/);
    assert.equal(elements.get('totalPendente').innerText, 'R$ 200,00');

    mes.value = 'FEVEREIRO';
    mes.events.change();
    assert.equal(elements.get('tabelaParcelasAE').children.length, 1);
    assert.match(elements.get('tabelaParcelasAE').children[0].innerHTML, /02\/2027/);
    assert.equal(elements.get('totalPendente').innerText, 'R$ 0,00');

    mes.value = 'JANEIRO';
    ano.value = '2026';
    ano.events.change();
    assert.equal(elements.get('tabelaParcelasAE').children.length, 0);
    assert.equal(elements.get('totalPendente').innerText, 'R$ 100,00');
});

test('anos do filtro incluem 2027 e toda a vigência dos contratos', () => {
    const { context, elements } = criarInterface();
    const ano = elements.get('anoFiltro');
    ano.value = '2027';
    vm.runInContext("contratosAECarregados = { contrato: { inicio: '2021-12-01', fim: '2040-01-31' } }; atualizarAnosFiltro()", context);
    const anos = ano.children.map((option) => option.value);
    assert.ok(anos.includes('2021'));
    assert.ok(anos.includes('2027'));
    assert.ok(anos.includes('2040'));
    assert.equal(ano.value, '2027');
});

test('novo lançamento guarda ano escolhido e limpeza não remove outro ano', async () => {
    const { context, elements, chamadas, erros } = criarInterface();
    const preencher = (id, value) => { context.document.getElementById(id).value = value; };
    preencher('mesFiltro', 'JANEIRO');
    preencher('anoFiltro', '2027');
    preencher('mTipo', 'SERVICO');
    preencher('mLocal', 'MATRIZ');
    preencher('mFornecedor', 'Empresa');
    preencher('mValor', '100');
    preencher('mPagamento', 'BOLETO');
    await vm.runInContext('handleSalvarManual()', context);
    assert.equal(chamadas[0][1].ano, 2027);
    assert.equal(chamadas[0][1].mes, 'JANEIRO');

    context.notasTeste = {
        antiga: { mes: 'JANEIRO' },
        atual: { mes: 'JANEIRO', ano: 2027 },
        outra: { mes: 'FEVEREIRO', ano: 2027 }
    };
    vm.runInContext('dadosCarregados = notasTeste', context);
    await vm.runInContext('handleCleanupImport()', context);
    assert.match(context.document.getElementById('modalPreview').innerText, /JANEIRO\/2027/);
    preencher('anoFiltro', '2026');
    await context.document.getElementById('modalActions').children[0].onclick();
    assert.deepEqual(chamadas.filter((chamada) => chamada[0] === 'removerItem').map((chamada) => chamada[1]), ['atual']);
    assert.deepEqual(erros, []);
});

test('importação CSV usa ano selecionado na verificação de duplicidade e na gravação', async () => {
    const { context, chamadas, erros, leituras } = criarInterface();
    context.document.getElementById('mesFiltro').value = 'JANEIRO';
    context.document.getElementById('anoFiltro').value = '2027';
    context.eventoTeste = { target: { files: [{ text: 'Filial;Nº PC;Cod. Fornecedor;Fornecedor;C. Custos;Valor\n010001;123;123456;EMPRESA;100;1.200,00' }] } };
    await vm.runInContext('handleCSVImport(eventoTeste)', context);
    await Promise.all(leituras);
    assert.deepEqual(chamadas[0], ['verificarPedido', '123', 'JANEIRO', 2027]);
    assert.equal(chamadas[1][1].mes, 'JANEIRO');
    assert.equal(chamadas[1][1].ano, 2027);
    assert.deepEqual(erros, []);
});

test('verificação de duplicidade separa anos e considera dados antigos como 2026', async () => {
    const sourceData = readFileSync(new URL('../data.js', import.meta.url), 'utf8')
        .replace(/^import .*;\s*$/gm, '')
        .replace(/^export /gm, '');
    const context = vm.createContext({
        initializeApp: () => ({}), getDatabase: () => ({}), ref: (_db, path) => path,
        firebaseConfig: {}, correspondeCompetencia,
        get: async () => ({ val: () => ({
            antiga: { pedido: '123', mes: 'JANEIRO' },
            nova: { pedido: '123', mes: 'JANEIRO', ano: 2027 }
        }) })
    });
    vm.runInContext(sourceData, context);
    assert.equal((await vm.runInContext("verificarPedidoExistente('123', 'JANEIRO', 2026)", context)).ano, undefined);
    assert.equal((await vm.runInContext("verificarPedidoExistente('123', 'JANEIRO', 2027)", context)).ano, 2027);
    assert.equal(await vm.runInContext("verificarPedidoExistente('123', 'JANEIRO', 2028)", context), null);
});
