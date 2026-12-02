import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarParcelasAE, parseValorAE, vencimentoParaCalendario } from '../utils.js';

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

test('preserva datas completas e sinaliza ano presumido apenas em vencimentos antigos', () => {
    assert.deepEqual(vencimentoParaCalendario('15/01', 2026), { data: '2026-01-15', presumido: true });
    assert.deepEqual(vencimentoParaCalendario('15/01/2027', 2026), { data: '2027-01-15', presumido: false });
    assert.deepEqual(vencimentoParaCalendario('2027-01-15', 2026), { data: '2027-01-15', presumido: false });
    assert.deepEqual(vencimentoParaCalendario('', 2026), { data: '', presumido: false });
    assert.equal(vencimentoParaCalendario('29/02', 2027), null);
    assert.deepEqual(vencimentoParaCalendario('29/02', 2028), { data: '2028-02-29', presumido: true });
    assert.equal(vencimentoParaCalendario('2026-02-30', 2026), null);
    assert.equal(vencimentoParaCalendario('não informado', 2026), null);
});
