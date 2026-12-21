// Run on stdin inside the web container after creating finsys_bank_sync_test.
// It starts a second server against that isolated database, never the live ledger.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const base = 'http://127.0.0.1:3999';
const secret = process.env.APP_ENCRYPTION_KEY || process.env.N8N_ENCRYPTION_KEY;
const child = spawn(process.execPath, ['src/server.js'], { stdio: 'ignore', env: {
  ...process.env, PORT: '3999', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '',
  DATABASE_URL: process.env.DATABASE_URL.replace(/\/[^/]+$/, '/finsys_bank_sync_test'),
} });
async function request(path, body, signed = false, method = 'POST') {
  const raw = body == null ? '' : JSON.stringify(body);
  const headers = { 'content-type': 'application/json' };
  if (signed) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const key = crypto.createHmac('sha256', secret).update('finsys-local-bank-v1').digest();
    headers['x-bank-timestamp'] = timestamp;
    headers['x-bank-signature'] = crypto.createHmac('sha256', key)
      .update(`${method}\n${path}\n${timestamp}\n${raw}`).digest('hex');
  }
  const response = await fetch(base + path, { method, headers, body: method === 'GET' ? undefined : raw });
  const data = await response.json();
  assert.equal(response.ok, true, JSON.stringify(data));
  return data;
}
(async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try { if ((await fetch(base + '/api/health')).ok) break; } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const rejected = await fetch(base + '/api/bank-sync/santander', {
    method: 'POST', body: '{"status":"running"}',
  });
  assert.equal(rejected.status, 401);
  const card = await request('/api/cards', { name: 'TEST', institutionName: 'Santander', last4: '9999' });
  const planInput = {expectedSalary: 1826098, targetPercent: 25, lifestyleBudget: 426098};
  const plan = await request('/api/plan', {...planInput, healthInsuranceMonthly: 100000});
  assert.equal(plan.healthInsuranceMonthly, 100000);
  assert.equal(plan.estimatedFixedExpenses, 345000);
  const preservedPlan = await request('/api/plan', planInput);
  assert.equal(preservedPlan.healthInsuranceMonthly, 100000);
  const invalidPlan = await fetch(base + '/api/plan', {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({...planInput, healthInsuranceMonthly: -1})});
  assert.equal(invalidPlan.status, 400);
  await request('/api/cards/import', {cardId: card.id, billingStatus: 'billed', statementBalance: 1000,
    transactions: [{date: '2026-10-01', description: 'TEST ORIGINAL', amount: 1000}]});
  let cards = await request('/api/cards', null, false, 'GET');
  const original = cards.transactions[0];
  const archived = {cardId: card.id, archiveOnly: true, statementDate: '2026-08-24',
    statementDueDate: '2026-09-08', statementBalance: 500,
    transactions: [{date: '2026-07-01', description: 'CUOTA HISTORICA', amount: 500,
      installmentNumber: 2, installmentTotal: 6}]};
  await request('/api/cards/import', archived);
  await request('/api/cards/import', archived);
  const history = await request('/api/cards/statements', null, false, 'GET');
  assert.equal(history.statements.length, 1);
  assert.equal(history.statements[0].due_date, '2026-09-08');
  assert.equal(history.statements[0].transactions[0].installmentTotal, 6);
  const afterArchive = await request('/api/cards', null, false, 'GET');
  assert.equal(afterArchive.transactions.length, 1);
  assert.equal(afterArchive.cards[0].statement_balance, 1000);
  await request('/api/cards/import', {cardId: card.id, statementDate: '2026-10-24',
    statementBalance: 1000, transactions: [{date: '2026-10-01', description: 'TEST ORIGINAL', amount: 1000}]});
  await request('/api/cards/import', {...archived, archiveOnly: false,
    transactions: [{date: '2026-10-01', description: 'TEST ORIGINAL', amount: 1000}]});
  const afterOlder = (await request('/api/cards', null, false, 'GET')).cards[0];
  assert.equal(afterOlder.statement_balance, 1000);
  assert.equal(afterOlder.statement_date.slice(0, 10), '2026-10-24');
  await request(`/api/movements/${original.id}/category`, {category: 'SALUD TEST', applySimilar: false});
  const record = {last4: '9999', date: '2026-10-01', description: 'TEST ORIGINAL', amount: -1000,
    currency: 'CLP', accountType: 'credit', billingStatus: 'billed'};
  const payload = {status: 'success', observedAt: new Date().toISOString(), records: [record,
    {...record, description: 'TEST NUEVO', amount: -2000, date: '2026-10-02', billingStatus: 'unbilled'},
    {...record, description: 'TEST OTRA DESCRIPCION'},
    {...record, description: 'MONTO CANCELADO', amount: 1000},
    {...record, description: 'SALDO INICIAL', amount: -1302047, billingStatus: 'unbilled'},
    {...record, amount: -500}, // An installment of the original purchase must stay in review.
    {...record, description: 'TEST USD', amount: -1, currency: 'USD'},
    {...record, description: 'PAGO EN CUENTA', accountType: 'checking'},
  ], summaries: [{last4: '9999', currency: 'CLP', statementTotal: 1000, outstanding: 0}]};
  const first = await request('/api/bank-sync/santander', payload, true);
  assert.equal(first.imported, 1);
  assert.equal(first.review, 3);
  const repeated = await request('/api/bank-sync/santander', payload, true);
  assert.equal(repeated.imported, 0);
  cards = await request('/api/cards', null, false, 'GET');
  assert.equal(cards.transactions.length, 2);
  assert.equal(cards.totals.unbilled, 2000);
  assert.equal(cards.transactions.find((m) => m.id === original.id).category, 'SALUD TEST');
  const feed = await request('/api/bank-sync/santander/status', null, false, 'GET');
  assert.equal(feed.summaries[0].outstanding, 0);
  assert.equal(feed.records.length, 8);
  assert.equal(feed.records.some((r) => r.currency === 'USD'), true);
  await request('/api/bank-sync/santander/request', {});
  const job = await request('/api/bank-sync/santander/job', null, true, 'GET');
  assert.equal(job.requested, true);
  await request('/api/bank-sync/santander', {status: 'running'}, true);
  assert.equal((await request('/api/bank-sync/santander/job', null, true, 'GET')).requested, false);
  await request('/api/bank-sync/santander', {status: 'paused'}, true);
  assert.equal((await request('/api/bank-sync/santander/status', null, false, 'GET')).status, 'paused');
  const paused = await fetch(base + '/api/bank-sync/santander/request', {method: 'POST', body: '{}'});
  assert.equal(paused.status, 409);
  console.log('Integración OK: firma, importación, deduplicación, categoría manual, USD, pagos, pendientes y cola.');
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => child.kill());
