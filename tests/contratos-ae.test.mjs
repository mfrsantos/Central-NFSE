import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarParcelasAE, parseValorAE } from '../utils.js';

const padrao = { local: 'MATRIZ', cc: '123', valor: 1250, pagamento: 'BOLETO' };

test('gera uma parcela por mês, com ano e situação presumida apenas nos meses anteriores', () => {
    const parcelas = gerarParcelasAE('2026-11-02', 3, padrao, '2026-12-02');
    assert.deepEqual(Object.keys(parcelas), ['2026-11', '2026-12', '2027-01']);
    assert.equal(parcelas['2026-11'].status, 'Enviado ao CSC');
    assert.equal(parcelas['2026-11'].statusAutomatico, true);
    assert.equal(parcelas['2026-12'].status, 'Pendente');
    assert.equal(parcelas['2026-12'].statusAutomatico, false);
    assert.equal(parcelas['2027-01'].vencimento, '');
    assert.equal(parcelas['2027-01'].valor, 1250);
    assert.equal(parcelas['2027-01'].cc, '123');
});

test('contrato futuro gera todas as parcelas pendentes mesmo atravessando anos', () => {
    const parcelas = gerarParcelasAE('2027-12-31', 14, padrao, '2026-12-02');
    assert.equal(Object.keys(parcelas).length, 14);
    assert.equal(parcelas['2029-01'].status, 'Pendente');
    assert.ok(Object.values(parcelas).every((parcela) => !parcela.statusAutomatico));
});

test('interpreta valores brasileiros e rejeita valores ausentes, inválidos ou fora do limite', () => {
    assert.equal(parseValorAE('1.234'), 1234);
    assert.equal(parseValorAE('1.234,56'), 1234.56);
    assert.equal(parseValorAE('1234,56'), 1234.56);
    assert.equal(parseValorAE('12.50'), 12.5);
    for (const valor of ['', 'abc', '1,234', '-1', '0', '100000000']) {
        assert.equal(parseValorAE(valor), null);
    }
});
