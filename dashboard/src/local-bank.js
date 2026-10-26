'use strict';

const crypto = require('node:crypto');

function signedRequestValid(secret, method, path, timestamp, signature, body = '') {
  if (!/^\d{10}$/.test(String(timestamp || ''))
      || Math.abs(Date.now() / 1000 - Number(timestamp)) > 120
      || !/^[a-f0-9]{64}$/.test(String(signature || ''))) return false;
  const key = crypto.createHmac('sha256', secret).update('finsys-local-bank-v1').digest();
  const expected = crypto.createHmac('sha256', key)
    .update(`${method}\n${path}\n${timestamp}\n${body}`).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '')
    && !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime())
    && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

function validateSnapshot(body) {
  const invalid = () => {
    const error = new Error('El conector envió datos bancarios inválidos.');
    error.statusCode = 400;
    throw error;
  };
  if (!body || !Array.isArray(body.records) || body.records.length > 10000
      || !Array.isArray(body.summaries) || body.summaries.length > 100) invalid();
  const observedAt = new Date(body.observedAt);
  if (Number.isNaN(observedAt.getTime()) || Math.abs(Date.now() - observedAt) > 10 * 60000) invalid();
  const records = body.records.map((r) => {
    if (!validDate(r.date) || typeof r.description !== 'string' || !r.description.trim()
        || r.description.length > 300 || !/^\d{4}$/.test(r.last4 || '')
        || !['CLP', 'USD'].includes(r.currency) || !['credit', 'checking'].includes(r.accountType)
        || !Number.isFinite(r.amount) || r.amount === 0 || Math.abs(r.amount) > 1e9
        || (r.currency === 'CLP' && !Number.isSafeInteger(r.amount))
        || (r.accountType === 'credit' && !['billed', 'unbilled'].includes(r.billingStatus))) invalid();
    return { date: r.date, description: r.description.trim(), last4: r.last4,
      currency: r.currency, accountType: r.accountType, amount: r.amount,
      billingStatus: r.accountType === 'credit' ? r.billingStatus : null };
  });
  const summaries = body.summaries.map((s) => {
    if (!/^\d{4}$/.test(s.last4 || '') || !['CLP', 'USD'].includes(s.currency)) invalid();
    const result = { last4: s.last4, currency: s.currency,
      accountType: s.accountType === 'checking' ? 'checking' : 'credit' };
    for (const field of ['outstanding', 'statementTotal', 'minimumPayment', 'unbilledTotal',
      'availableBalance', 'currentBalance']) {
      if (s[field] == null) result[field] = null;
      else if (!Number.isFinite(s[field]) || s[field] < 0 || s[field] > 1e9) invalid();
      else result[field] = s[field];
    }
    result.dueDate = s.dueDate || null;
    if (result.dueDate && !validDate(result.dueDate)) invalid();
    return result;
  });
  const warnings = Array.isArray(body.warnings)
    ? body.warnings.filter((s) => s === 'checking_movements_incomplete') : [];
  return { observedAt: observedAt.toISOString(), records, summaries, warnings };
}

function isCardPayment(description) {
  return /monto cancelado|pago (?:de )?tarjeta|pago recibido|abono por pago|pago estado de cuenta/i.test(description);
}

function isOpeningBalance(description) {
  return /^\s*(?:saldo inicial|saldo anterior|saldo al cierre|total (?:facturado|operaciones))\b/i.test(description);
}

function overlayLocalBalances(accounts, snapshot) {
  if (!snapshot?.observedAt) return accounts;
  const observed = new Date(snapshot.observedAt).getTime();
  return accounts.map((account) => {
    if (account.institution_id !== 'cl_banco_santander'
        || observed <= new Date(account.refreshed_at || 0).getTime()) return account;
    const summaries = snapshot.summaries.filter((s) => s.accountType === 'checking'
      && s.last4 === account.number_last4 && s.currency === account.currency);
    if (summaries.length !== 1 || summaries[0].availableBalance == null) return account;
    return {...account, available_balance: summaries[0].availableBalance,
      current_balance: summaries[0].currentBalance ?? account.current_balance,
      refreshed_at: snapshot.observedAt, balance_source: 'santander_local'};
  });
}

module.exports = { signedRequestValid, validateSnapshot, isCardPayment, isOpeningBalance, overlayLocalBalances };
