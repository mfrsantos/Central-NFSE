import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fmtMoeda, gerarParcelasAE, parseValorAE } from '../utils.js';

const source = readFileSync(new URL('../ui.js', import.meta.url), 'utf8')
    .replace(/^import .*;\s*$/gm, '')
    .replace(/^export /gm, '');

function criarInterface(relacoes = []) {
    const elements = new Map();
    const storage = new Map([['erp_vaccinar_manual_history', JSON.stringify({ fornecedorCodigos: relacoes })]]);
    const chamadas = [];
    const erros = [];
    const element = () => ({
        value: '', dataset: {}, style: {}, disabled: false, children: [], events: {},
        addEventListener(tipo, fn) { this.events[tipo] = fn; },
        replaceChildren(...children) { this.children = children; },
        appendChild(child) { this.children.push(child); },
        focus() {}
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
        listaMeses: [], REGRAS_SENHA: [], fmtMoeda, gerarParcelasAE, parseValorAE,
        mostrarErro: (message) => erros.push(message), mostrarSucesso() {},
        salvarContratoAE: async (contrato) => chamadas.push(['criar', contrato]),
        atualizarContratoAE: async (id, contrato) => chamadas.push(['atualizar', id, contrato]),
        inicializarParcelasAE: async (id, contrato) => chamadas.push(['inicializar', id, contrato])
    });
    vm.runInContext(source, context);
    vm.runInContext('initUI()', context);
    return { context, elements, chamadas, erros };
}

function digitar(element, value) {
    element.value = value;
    element.events.input({ target: element });
}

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
