'use strict';

function moneyValue(raw) {
  const source = String(raw || '').replace(/\s/g, '').replace(/\$/g, '');
  if (!source) return 0;
  const negative = source.startsWith('-') || /^\(.*\)$/.test(source);
  const unsigned = source.replace(/[()-]/g, '');
  let normalized = unsigned;
  if (unsigned.includes(',') && unsigned.includes('.')) {
    normalized = unsigned.replace(/\./g, '').replace(',', '.');
  } else if (unsigned.includes(',')) {
    normalized = unsigned.replace(',', '.');
  } else {
    normalized = unsigned.replace(/\./g, '');
  }
  const value = Math.round(Math.abs(Number(normalized) || 0));
  return negative ? -value : value;
}

function isoDate(day, month, year) {
  let normalizedYear = Number(year);
  if (!normalizedYear) normalizedYear = new Date().getFullYear();
  if (normalizedYear < 100) normalizedYear += 2000;
  const candidate = `${normalizedYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const parsed = new Date(`${candidate}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate
    ? null : candidate;
}

function parseStatementText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const fullText = lines.join('\n');
  const statementDate = fullText.match(
    /(?:fecha\s+(?:del\s+)?estado(?:\s+de\s+cuenta)?|fecha\s+de\s+facturaci[oó]n)[^\d]{0,30}(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/i,
  );
  const inferredYear = statementDate ? Number(statementDate[3]) : new Date().getFullYear();
  const dueMatch = fullText.match(
    /(?:pagar\s+hasta|fecha\s+(?:de\s+)?vencimiento)[^\d]{0,30}(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/i,
  );
  const dueDate = dueMatch ? isoDate(dueMatch[1], dueMatch[2], dueMatch[3]) : null;
  let statementBalance = null;
  for (const line of lines) {
    if (!/(?:monto\s+total\s+facturado|total\s+(?:facturado|a\s+pagar))/i.test(line)) continue;
    const amounts = [...line.matchAll(/-?\$?\s*\d[\d. ]*(?:,\d{1,2})?/g)];
    if (amounts.length) statementBalance = Math.abs(moneyValue(amounts.at(-1)[0]));
  }

  const transactions = [];
  for (const line of lines) {
    if (/(?:monto\s+total\s+facturado|total\s+(?:facturado|a\s+pagar)|saldo\s+anterior|pago\s+m[ií]nimo)/i.test(line)) continue;
    const dateMatch = line.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
    if (!dateMatch) continue;
    const amounts = [...line.matchAll(/-?\$?\s*\d[\d. ]*(?:,\d{1,2})?/g)]
      .filter((match) => match.index > dateMatch.index + dateMatch[0].length);
    if (!amounts.length) continue;
    const amountMatch = amounts.at(-1);
    const amount = moneyValue(amountMatch[0]);
    if (!amount) continue;
    const description = line.slice(dateMatch.index + dateMatch[0].length, amountMatch.index)
      .replace(/^\s*[-|]\s*/, '').replace(/\s*[-|]\s*$/, '').trim();
    if (!description || /^(?:fecha|detalle|descripci[oó]n|comercio)$/i.test(description)) continue;
    if (/(?:pago\s+(?:recibido|anterior|de\s+tarjeta)|abono\s+por\s+pago)/i.test(description)) continue;
    const date = isoDate(dateMatch[1], dateMatch[2], dateMatch[3] || inferredYear);
    if (!date) continue;
    const refund = amount < 0 || /(?:devoluci[oó]n|reversa|abono)/i.test(description);
    transactions.push({
      date,
      description: description.slice(0, 300),
      amount: refund ? -Math.abs(amount) : Math.abs(amount),
      kind: refund ? 'refund' : 'purchase',
    });
  }

  return {
    transactions,
    statementBalance,
    dueDate,
    importedNet: transactions.reduce((sum, item) => sum + Number(item.amount || 0), 0),
  };
}

module.exports = { moneyValue, parseStatementText };
