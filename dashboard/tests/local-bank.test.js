'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { signedRequestValid, validateSnapshot, isCardPayment, isOpeningBalance, overlayLocalBalances, bankReadout } = require('../src/local-bank');

test('el conector rechaza firmas modificadas, vencidas y de otra ruta', () => {
  const secret = crypto.randomBytes(32).toString('hex');
  const path = '/api/bank-sync/santander';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = '{"status":"running"}';
  const key = crypto.createHmac('sha256', secret).update('finsys-local-bank-v1').digest();
  const signature = crypto.createHmac('sha256', key).update(`POST\n${path}\n${timestamp}\n${body}`).digest('hex');
  assert.equal(signedRequestValid(secret, 'POST', path, timestamp, signature, body), true);
  assert.equal(signedRequestValid(secret, 'POST', path, timestamp, signature, body + ' '), false);
  assert.equal(signedRequestValid(secret, 'POST', path + '/job', timestamp, signature, body), false);
  assert.equal(signedRequestValid(secret, 'POST', path, String(Number(timestamp) - 600), signature, body), false);
  assert.equal(signedRequestValid(secret, 'POST', path, timestamp, 'bad', body), false);
});

const snapshot = () => ({ observedAt: new Date().toISOString(), summaries: [], records: [
  { date: '2026-10-25', last4: '6172', accountType: 'credit', currency: 'CLP',
    amount: -1500000, description: 'Gasto médico', billingStatus: 'unbilled' },
] });

test('valida fechas y monedas; nunca deduce deuda pendiente del total facturado', () => {
  const value = snapshot();
  value.summaries = [{last4: '6172', currency: 'CLP', statementTotal: 2073264}];
  assert.equal(validateSnapshot(value).summaries[0].outstanding, null);
  assert.equal(validateSnapshot(value).records[0].amount, -1500000);
  value.records[0].date = '2026-02-30';
  assert.throws(() => validateSnapshot(value));
  value.records[0].date = '2026-02-28';
  value.records[0].currency = 'EUR';
  assert.throws(() => validateSnapshot(value));
});

test('la ausencia de datos o un abono cero no se transforma en una lectura válida', () => {
  assert.throws(() => validateSnapshot({observedAt: 'invalid', records: [], summaries: []}));
  const value = snapshot();
  value.records[0].amount = 0;
  assert.throws(() => validateSnapshot(value));
});

test('pagos de tarjeta se conservan como evidencia y se excluyen de nuevas compras', () => {
  assert.equal(isCardPayment('MONTO CANCELADO'), true);
  assert.equal(isCardPayment('PAGO TARJETA DE CREDITO'), true);
  assert.equal(isCardPayment('CSM URGENCIA ESCOLAR'), false);
  assert.equal(isOpeningBalance('SALDO INICIAL'), true);
  assert.equal(isOpeningBalance('SALDO ANTERIOR'), true);
  assert.equal(isOpeningBalance('CSM URGENCIA ESCOLAR'), false);
});

test('el saldo local solo reemplaza una cuenta Santander de igual moneda y con datos más antiguos', () => {
  const account = {institution_id: 'cl_banco_santander', number_last4: '1579', currency: 'CLP',
    available_balance: 296411, refreshed_at: '2026-09-21T12:00:00Z'};
  const data = {observedAt: '2026-10-25T22:00:00Z', summaries: [{accountType: 'checking',
    last4: '1579', currency: 'CLP', availableBalance: 17850}]};
  assert.equal(overlayLocalBalances([account], data)[0].available_balance, 17850);
  assert.equal(overlayLocalBalances([{...account, currency: 'USD'}], data)[0].available_balance, 296411);
  assert.equal(overlayLocalBalances([{...account, institution_id: 'cl_banco_estado'}], data)[0].available_balance, 296411);
  assert.equal(overlayLocalBalances([{...account, refreshed_at: '2026-10-26T12:00:00Z'}], data)[0].available_balance, 296411);
});

test('el resumen separa compras, abonos, saldo de arranque y pagos históricos por moneda', () => {
  const base = {accountType: 'credit', last4: '9999', currency: 'CLP', date: '2026-10-01', billingStatus: 'unbilled'};
  const data = bankReadout({records: [
    {...base, description: 'SALDO INICIAL', amount: -999000},
    {...base, description: 'Compra nueva', amount: -10000},
    {...base, description: 'Reembolso', amount: 2000},
    {...base, description: 'MONTO CANCELADO', amount: 5000, billingStatus: 'billed'},
    {...base, description: 'Compra USD', amount: -10, currency: 'USD'},
  ]});
  assert.equal(data.cards[0].unbilledPurchases, 10000);
  assert.equal(data.cards[0].unbilledCount, 1);
  assert.equal(data.cards[0].unbilledRefunds, 2000);
  assert.equal(data.cards[0].observedPayments, 5000);
  assert.equal(data.cards[0].openingBalances[0].amount, 999000);
  assert.equal(data.cards[1].unbilledPurchases, 10);
  assert.equal(data.checkingMovementsVerified, false);
  assert.equal('outstanding' in data.cards[0], false);
});
