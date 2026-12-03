import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { esc, fmtMoeda, gerarParcelasAE, parseValorAE, parseMoeda, parseCSV, correspondeCompetencia, vencimentoParaCalendario, validarValor } from '../utils.js';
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
        correspondeCompetencia, vencimentoParaCalendario, validarValor,
        mostrarErro: (message) => erros.push(message), mostrarSucesso() {}, mostrarAviso() {},
        FileReader: class {
            readAsText(file) { leituras.push(this.onload({ target: { result: file.text } })); }
        },
        salvarItem: async (item) => chamadas.push(['salvarItem', item]),
        atualizarItem: async (id, campo, valor) => chamadas.push(['atualizarItem', id, campo, valor]),
        removerItem: async (id) => chamadas.push(['removerItem', id]),
        verificarPedidoExistente: async (pedido, mes, ano) => {
            chamadas.push(['verificarPedido', pedido, mes, ano]);
            return null;
        },
        salvarContratoAE: async (contrato) => chamadas.push(['criar', contrato]),
        atualizarContratoAE: async (id, contrato) => chamadas.push(['atualizar', id, contrato]),
        inicializarParcelasAE: async (id, contrato) => chamadas.push(['inicializar', id, contrato]),
        atualizarParcelaAE: async (id, competencia, dados) => chamadas.push(['atualizarParcela', id, competencia, dados])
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
    const ae = elements.get('abaAE');
    assert.equal(servico.getAttribute('aria-selected'), 'true');
    assert.equal(elements.get('painelServico').hidden, false);
    assert.equal(elements.get('painelProduto').hidden, true);
    assert.equal(elements.get('painelAE').hidden, true);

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

    servico.events.keydown({ key: 'ArrowLeft', preventDefault() {} });
    assert.equal(ae.getAttribute('aria-selected'), 'true');
    assert.equal(ae.tabIndex, 0);
    assert.equal(elements.get('painelAE').hidden, false);
    assert.equal(elements.get('lancamentosHeader').hidden, true);
    ae.events.keydown({ key: 'ArrowRight', preventDefault() {} });
    assert.equal(servico.getAttribute('aria-selected'), 'true');
    assert.equal(elements.get('painelAE').hidden, true);
    assert.equal(elements.get('lancamentosHeader').hidden, false);
});

test('vencimentos nas abas mostram ano presumido e só o gravam após confirmação', async () => {
    const { context, elements, chamadas, erros } = criarInterface();
    context.notasTeste = {
        antiga: { tipo: 'SERVICO', mes: 'JANEIRO', ano: 2027, fornecedor: 'SERVICO', valor: 100, status: 'Pendente', vencimento: '15/01' },
        produto: { tipo: 'PRODUTO', mes: 'JANEIRO', ano: 2027, fornecedor: 'PRODUTO', valor: 200, status: 'Pendente', vencimento: '01/02/2028' },
        invalida: { tipo: 'PRODUTO', mes: 'JANEIRO', ano: 2027, fornecedor: 'INVALIDA', valor: 100, status: 'Pendente', vencimento: '31/02' }
    };
    elements.get('mesFiltro').value = 'JANEIRO';
    elements.get('anoFiltro').value = '2027';
    elements.get('filtroLocal').value = 'TODOS';
    vm.runInContext('dadosCarregados = notasTeste; renderizarDados()', context);
    const servico = elements.get('tabelaServico').children[1].innerHTML;
    const produtos = elements.get('tabelaProduto').children.map((row) => row.innerHTML).join('\n');
    assert.match(servico, /type="date" value="2027-01-15"/);
    assert.match(servico, /Ano 2027 presumido/);
    assert.match(produtos, /type="date" value="2028-02-01"/);
    assert.match(produtos, /Data anterior: 31\/02/);
    assert.equal(chamadas.length, 0);

    await context.window.atualizarVencimento('antiga', { value: '2027-01-15', validity: { badInput: false } });
    assert.deepEqual(chamadas[0], ['atualizarItem', 'antiga', 'vencimento', '15/01/2027']);
    context.itemEmail = { ...context.notasTeste.antiga, vencimento: chamadas[0][3] };
    assert.match(vm.runInContext('gerarTextoEmail(itemEmail)', context), /Venc\.: 15\/01\/2027/);
    await context.window.atualizarVencimento('produto', { value: '', validity: { badInput: true } });
    assert.equal(chamadas.length, 1);
    assert.equal(erros.length, 1);
});

test('e-mails de pendentes separam R$ 10 mil e exigem pedido e vencimento nos filtros selecionados', () => {
    const { context, elements, chamadas, erros } = criarInterface();
    const base = { tipo: 'SERVICO', mes: 'JANEIRO', ano: 2027, local: 'MATRIZ', fornecedor: 'EMPRESA', cc: '123', codFor: '123456', status: 'Pendente', vencimento: '15/01/2027' };
    context.notasTeste = {
        menor: { ...base, pedido: 'MENOR', valor: 9999.99, fornecedor: 'EMPRESA & CIA\r\nCONTINUAÇÃO\u2028FINAL' },
        limite: { ...base, tipo: 'PRODUTO', pedido: 'LIMITE', valor: 10000 },
        maior: { ...base, pedido: 'MAIOR', valor: 10000.01 },
        maior2: { ...base, pedido: 'MAIOR-2', valor: 20000, fornecedor: 'EMPRESA 100%' },
        semData: { ...base, pedido: 'SEM-DATA', valor: 100, vencimento: '' },
        semDataAlta: { ...base, pedido: 'SEM-DATA-ALTA', valor: 20000, vencimento: ' ' },
        dataInvalida: { ...base, pedido: 'DATA-INVALIDA', valor: 100, vencimento: '31/02/2027' },
        dataInvalidaAlta: { ...base, pedido: 'DATA-INVALIDA-ALTA', valor: 20000, vencimento: '31/02/2027' },
        semPedido: { ...base, pedido: ' ', valor: 100 },
        semPedidoAlto: { ...base, pedido: '', valor: 20000 },
        enviada: { ...base, pedido: 'ENVIADA', valor: 100, status: 'Enviado ao CSC' },
        outraFilial: { ...base, pedido: 'OUTRA-FILIAL', valor: 100, local: 'TOLEDO' },
        outroAno: { ...base, pedido: 'OUTRO-ANO', valor: 100, ano: 2026 }
    };
    context.emailsTeste = { aprovacao: 'aprovacao@example.test', ccAprovacao: 'copia@example.test', pedidosAte10Mil: 'pendentes@example.test' };
    context.window.location = { href: '' };
    elements.get('mesFiltro').value = 'JANEIRO';
    elements.get('anoFiltro').value = '2027';
    elements.get('filtroLocal').value = 'MATRIZ';
    vm.runInContext('dadosCarregados = notasTeste; emails = emailsTeste; renderizarDados()', context);

    elements.get('btnAbaixo10k').onclick();
    const emailAbaixo = new URL(context.window.location.href);
    const corpoAbaixo = emailAbaixo.searchParams.get('body');
    assert.equal(emailAbaixo.pathname, 'pendentes@example.test');
    assert.equal(emailAbaixo.searchParams.get('subject'), 'Pedidos Aguardando Aprovação');
    assert.equal(emailAbaixo.searchParams.has('cc'), false);
    assert.equal(corpoAbaixo, [
        'Olá, tudo bem?',
        '',
        'Segue abaixo os pedidos pendentes:',
        '',
        [
            'MATRIZ - Pedido: LIMITE - Fornecedor: 123456 - EMPRESA - Valor: R$ 10.000,00 - C/C: 123 - Venc.: 15/01/2027.',
            'MATRIZ - Pedido: MENOR - Fornecedor: 123456 - EMPRESA & CIA CONTINUAÇÃO FINAL - Valor: R$ 9.999,99 - C/C: 123 - Venc.: 15/01/2027.'
        ].join('\u2028\u2028')
    ].join('\r\n'));
    assert.doesNotMatch(context.window.location.href, /(?<!%0D)%0A/);
    assert.match(corpoAbaixo, /Pedido: MENOR/);
    assert.match(corpoAbaixo, /Pedido: LIMITE/);
    assert.doesNotMatch(corpoAbaixo, /MAIOR|SEM-DATA|DATA-INVALIDA|ENVIADA|OUTRA-FILIAL|OUTRO-ANO/);
    assert.equal((corpoAbaixo.match(/Pedido:/g) || []).length, 2);

    elements.get('btnAprovacao').onclick();
    const emailAcima = new URL(context.window.location.href);
    const corpoAcima = emailAcima.searchParams.get('body');
    assert.equal(emailAcima.pathname, 'aprovacao@example.test');
    assert.equal(emailAcima.searchParams.get('cc'), 'copia@example.test');
    assert.equal(corpoAcima, [
        'Juliana, tudo bem?',
        '',
        'Segue abaixo os pedidos aguardando aprovação:',
        '',
        [
            'MATRIZ - Pedido: MAIOR - Fornecedor: 123456 - EMPRESA - Valor: R$ 10.000,01 - C/C: 123 - Venc.: 15/01/2027.',
            'MATRIZ - Pedido: MAIOR-2 - Fornecedor: 123456 - EMPRESA 100% - Valor: R$ 20.000,00 - C/C: 123 - Venc.: 15/01/2027.'
        ].join('\u2028\u2028')
    ].join('\r\n'));
    assert.match(corpoAcima, /Pedido: MAIOR/);
    assert.doesNotMatch(corpoAcima, /MENOR|LIMITE|SEM-DATA-ALTA|DATA-INVALIDA-ALTA/);
    assert.equal((corpoAcima.match(/Pedido:/g) || []).length, 2);
    assert.deepEqual(chamadas, []);
    assert.deepEqual(erros, []);
});

test('botões de envio aguardam o salvamento e são liberados mesmo quando ele falha', async () => {
    const { context, elements, erros } = criarInterface();
    let finalizar;
    context.atualizarItem = () => new Promise((resolve) => { finalizar = resolve; });
    const salvamento = context.window.atualizarVencimento('nota', { value: '2027-01-15', validity: { badInput: false } });
    assert.equal(elements.get('btnAbaixo10k').disabled, true);
    assert.equal(elements.get('btnAprovacao').disabled, true);
    finalizar();
    await salvamento;
    assert.equal(elements.get('btnAbaixo10k').disabled, false);
    assert.equal(elements.get('btnAprovacao').disabled, false);
    context.atualizarItem = async () => { throw new Error('Falha ao salvar'); };
    await context.window.atualizarCampo('nota', 'pedido', '123');
    assert.equal(elements.get('btnAbaixo10k').disabled, false);
    assert.equal(elements.get('btnAprovacao').disabled, false);
    assert.match(erros[0], /Falha ao salvar/);
});

test('e-mails informam quando não há destinatário configurado ou pedidos elegíveis', () => {
    const { context, elements, erros } = criarInterface();
    context.notasTeste = {
        valido: { tipo: 'SERVICO', mes: 'JANEIRO', ano: 2027, local: 'MATRIZ', fornecedor: 'EMPRESA', valor: 100, pedido: '123', vencimento: '15/01/2027', status: 'Pendente' }
    };
    context.window.location = { href: '' };
    elements.get('mesFiltro').value = 'JANEIRO';
    elements.get('anoFiltro').value = '2027';
    elements.get('filtroLocal').value = 'TODOS';
    vm.runInContext('dadosCarregados = notasTeste; renderizarDados()', context);
    elements.get('btnAbaixo10k').onclick();
    assert.match(erros[0], /Destinatário.*não configurado/);
    elements.get('btnAprovacao').onclick();
    assert.match(erros[1], /Nenhum pedido pendente acima/);
    assert.equal(context.window.location.href, '');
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

test('parcela usa filial fixa do contrato na ordem exibida, na gravação e no e-mail', async () => {
    const { context, elements, chamadas, erros } = criarInterface();
    context.contratoTeste = {
        fornecedor: 'EMPRESA', codFor: '123456', pedido: 'AE-1', inicio: '2027-01-01', fim: '2027-01-31',
        meses: 1, padrao: { local: 'ARAGUAINA', cc: '123', valor: 100, pagamento: 'BOLETO' },
        parcelas: { '2027-01': { local: 'TOLEDO', cc: '123', valor: 100, vencimento: '2027-01-15', pagamento: 'BOLETO', status: 'Pendente' } }
    };
    elements.get('mesFiltro').value = 'JANEIRO';
    elements.get('anoFiltro').value = '2027';
    vm.runInContext("contratosAECarregados = { contrato: contratoTeste }; emails = { servicos: 'csc@example.test' }; renderizarParcelasAE()", context);
    let linha = elements.get('tabelaParcelasAE').children[0];
    assert.match(linha.innerHTML, /01\/2027<\/td>\s*<td>ARAGUAINA<\/td>\s*<td>AE-1<\/td>\s*<td>EMPRESA<\/td>/);
    assert.doesNotMatch(linha.innerHTML, /parcela-local|<select[^>]*Filial/);

    const preencherParcela = () => {
        linha.querySelector('.parcela-cc').value = '123';
        linha.querySelector('.parcela-valor').value = '100,00';
        linha.querySelector('.parcela-vencimento').value = '2027-01-15';
        linha.querySelector('.parcela-pagamento').value = 'BOLETO';
    };
    preencherParcela();
    await linha.querySelector('.salvar-parcela').events.click();
    assert.equal(chamadas[0][3].local, 'ARAGUAINA');
    linha = elements.get('tabelaParcelasAE').children[0];
    preencherParcela();
    await linha.querySelector('.enviar-parcela').events.click();
    assert.equal(chamadas[1][3].local, 'ARAGUAINA');
    assert.match(elements.get('modalPreview').innerText, /ARAGUAINA - Pedido AE/);
    assert.deepEqual(erros, []);

    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.match(html, /<th>Competência<\/th><th>Filial<\/th><th>Pedido AE<\/th><th>Fornecedor<\/th><th>C\.C<\/th><th>Valor<\/th><th>Vencimento<\/th><th>Pagamento<\/th><th>Status<\/th><th>Ações<\/th>/);
});

test('filial do contrato com parcelas fica bloqueada e não pode ser alterada ao salvar', async () => {
    const { context, elements, chamadas, erros } = criarInterface();
    context.contratoTeste = {
        fornecedor: 'EMPRESA', codFor: '123456', pedido: 'AE-1', inicio: '2027-01-01', fim: '2027-01-31',
        meses: 1, padrao: { local: 'TOLEDO', cc: '123', valor: 100, pagamento: 'BOLETO' },
        parcelas: { '2027-01': { local: 'TOLEDO' } }
    };
    vm.runInContext("contratosAECarregados = { contrato: contratoTeste }; editarContratoAE('contrato')", context);
    assert.equal(elements.get('cAELocal').disabled, true);
    elements.get('cAELocal').value = 'ARAGUAINA';
    await vm.runInContext('handleSalvarContratoAE()', context);
    assert.equal(chamadas.length, 0);
    assert.match(erros[0], /filial/);
    vm.runInContext('limparFormularioContratoAE()', context);
    assert.equal(elements.get('cAELocal').disabled, false);
});

test('contrato sem filial não presume uma unidade e permite defini-la antes de tratar a parcela', async () => {
    const { context, elements, chamadas, erros } = criarInterface();
    context.contratoTeste = {
        fornecedor: 'EMPRESA', codFor: '123456', pedido: 'AE-1', inicio: '2027-01-01', fim: '2027-01-31',
        meses: 1, parcelas: { '2027-01': { local: 'TOLEDO', cc: '123', valor: 100, vencimento: '', pagamento: 'BOLETO', status: 'Pendente' } }
    };
    elements.get('mesFiltro').value = 'JANEIRO';
    elements.get('anoFiltro').value = '2027';
    vm.runInContext("contratosAECarregados = { contrato: contratoTeste }; renderizarParcelasAE()", context);
    const linha = elements.get('tabelaParcelasAE').children[0];
    assert.match(linha.innerHTML, /Filial não definida no contrato/);
    await linha.querySelector('.salvar-parcela').events.click();
    assert.match(erros[0], /filial do contrato não está definida/i);
    assert.equal(chamadas.length, 0);

    vm.runInContext("editarContratoAE('contrato')", context);
    assert.equal(elements.get('cAELocal').value, '');
    assert.equal(elements.get('cAELocal').disabled, false);
    assert.match(elements.get('avisoEdicaoContratoAE').textContent, /não possui filial definida/);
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
    preencher('mVenc', '2027-02-15');
    await vm.runInContext('handleSalvarManual()', context);
    assert.equal(chamadas[0][1].ano, 2027);
    assert.equal(chamadas[0][1].mes, 'JANEIRO');
    assert.equal(chamadas[0][1].vencimento, '15/02/2027');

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
