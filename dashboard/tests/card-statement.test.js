'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { moneyValue, parseStatementText } = require('../src/card-statement');

test('interpreta montos chilenos', () => {
  assert.equal(moneyValue('$806.918'), 806_918);
  assert.equal(moneyValue('-$12.500'), -12_500);
});

test('extrae compras y totales desde texto de una cartola', () => {
  const parsed = parseStatementText(`
    FECHA ESTADO DE CUENTA 25/07/2026
    PAGAR HASTA 05/08/2026
    10/07/2026 TIENDA UNO $500.000
    15/07/2026 RESTAURANTE DOS $306.918
    MONTO TOTAL FACTURADO $806.918
  `);
  assert.equal(parsed.statementBalance, 806_918);
  assert.equal(parsed.dueDate, '2026-08-05');
  assert.equal(parsed.importedNet, 806_918);
  assert.equal(parsed.transactions.length, 2);
});

test('interpreta el formato tabular de Santander y excluye el pago anterior', () => {
  const parsed = parseStatementText(`
    XXXX XXXX XXXX 6172
    ESTADO DE CUENTA EN MONEDA NACIONAL DE TARJETA DE CRÉDITO
    24/07/2026 FECHA ESTADO DE CUENTA
    WORLDMEMBER VISA
    PAGAR HASTA
    10/08/2026
    1. TOTAL OPERACIONES $ 806.918
    MOVIMIENTOS TARJETA XXXX-6172 $ 806.918
    11/06/26 $ 124.990 $ 124.990 0,00 % DOS CUOTAS PRECI $62.495 02/02 ANDESGEAR PARQUE ARAUCO
    22/06/26 SANTIAGO $2.700 TOTTUS CIUDAD EMPRESARIAL
    25/06/26 $ -452.527 MONTO CANCELADO
    03/07/26 CL cc@google.co 10.000,00 $10.000 GOOGLE *ADS
    MONTO TOTAL FACTURADO A PAGAR
    $ 806.918
  `);
  assert.equal(parsed.last4, '6172');
  assert.equal(parsed.statementDate, '2026-07-24');
  assert.equal(parsed.statementBalance, 806_918);
  assert.equal(parsed.dueDate, '2026-08-10');
  assert.deepEqual(parsed.transactions.map((item) => item.amount), [62_495, 2_700, 10_000]);
  assert.equal(parsed.transactions.some((item) => /MONTO CANCELADO/.test(item.description)), false);
  assert.equal(parsed.transactions[0].installmentNumber, 2);
  assert.equal(parsed.transactions[0].installmentTotal, 2);
  assert.deepEqual(parsed.priorStatementPayment, {date: '2026-06-25', amount: 452527});
});
