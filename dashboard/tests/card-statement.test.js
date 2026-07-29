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
