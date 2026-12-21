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

function datesAfterLabel(lines, labelPattern, maxDistance = 5) {
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(lines[index])) continue;
    for (let offset = 0; offset <= maxDistance && index + offset < lines.length; offset += 1) {
      const match = lines[index + offset].match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
      if (match) return isoDate(match[1], match[2], match[3]);
    }
  }
  return null;
}

function amountAfterLabel(lines, labelPattern, maxDistance = 8) {
  const candidates = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!labelPattern.test(lines[index])) continue;
    for (let offset = 0; offset <= maxDistance && index + offset < lines.length; offset += 1) {
      const amounts = [...lines[index + offset].matchAll(/-?\$\s*\d[\d.]*/g)];
      if (!amounts.length) continue;
      candidates.push({ distance: offset, index, value: Math.abs(moneyValue(amounts.at(-1)[0])) });
      break;
    }
  }
  candidates.sort((a, b) => a.distance - b.distance || b.index - a.index);
  return candidates[0]?.value || null;
}

function parseSantanderStatement(lines) {
  const statementDateLine = lines.find((line) => /FECHA ESTADO DE CUENTA/i.test(line));
  const statementDateMatch = statementDateLine?.match(
    /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/,
  );
  const statementDate = statementDateMatch
    ? isoDate(statementDateMatch[1], statementDateMatch[2], statementDateMatch[3]) : null;
  const inferredYear = statementDate ? Number(statementDate.slice(0, 4)) : new Date().getFullYear();
  const dueDate = datesAfterLabel(lines, /^PAGAR HASTA$/i, 5)
    || datesAfterLabel(lines, /PAGAR HASTA/i, 5);
  const statementBalance = amountAfterLabel(
    lines, /^MONTO TOTAL FACTURADO A PAGAR$/i, 8,
  );
  const operationsLine = lines.find((line) => /TOTAL OPERACIONES/i.test(line));
  const operationsAmounts = operationsLine
    ? [...operationsLine.matchAll(/-?\$\s*\d[\d.]*/g)] : [];
  const operationsTotal = operationsAmounts.length
    ? Math.abs(moneyValue(operationsAmounts.at(-1)[0])) : null;
  const last4 = lines.join('\n').match(/XXXX(?:\s+XXXX){2}\s+(\d{4})\b/i)?.[1] || null;
  const cardName = lines.find((line) => /\b(?:VISA|MASTERCARD|AMERICAN EXPRESS)\b/i.test(line)) || null;
  const candidates = [];

  for (const line of lines) {
    const dateMatch = line.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\s+(.+)$/);
    if (!dateMatch || !/\$\s*-?\d/.test(line)) continue;
    const remainder = dateMatch[4];
    const amounts = [...remainder.matchAll(/\$\s*-?\d[\d.]*/g)];
    if (!amounts.length) continue;
    const amountMatch = amounts.at(-1);
    const amount = moneyValue(amountMatch[0]);
    if (!amount) continue;
    const afterAmount = remainder.slice(amountMatch.index + amountMatch[0].length).trim();
    const installment = afterAmount.match(/^(\d{2}\/\d{2})\s+(.+)$/);
    const description = (installment ? `${installment[2]} · cuota ${installment[1]}` : afterAmount)
      .trim().slice(0, 300);
    if (!description) continue;
    const date = isoDate(dateMatch[1], dateMatch[2], dateMatch[3] || inferredYear);
    if (!date) continue;
    candidates.push({
      date,
      description,
      amount,
      kind: amount < 0 ? 'refund' : 'purchase',
      installmentNumber: installment ? Number(installment[1].split('/')[0]) : null,
      installmentTotal: installment ? Number(installment[1].split('/')[1]) : null,
      canceled: /MONTO CANCELADO/i.test(description),
    });
  }

  // Santander incluye el pago de la cartola anterior como "MONTO CANCELADO".
  // No es una compra ni un abono del período actual. Si hay cancelaciones
  // adicionales, la de mayor monto corresponde al pago anterior y las restantes
  // sí reducen el nuevo estado de cuenta.
  const canceled = candidates.filter((item) => item.canceled)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const priorStatementPayment = canceled[0] || null;
  const transactions = candidates.filter((item) => item !== priorStatementPayment)
    .map(({ canceled: _canceled, ...item }) => item);

  return {
    transactions,
    statementBalance,
    operationsTotal,
    statementDate,
    dueDate,
    last4,
    cardName,
    importedNet: transactions.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    priorStatementPayment: priorStatementPayment
      ? { date: priorStatementPayment.date, amount: Math.abs(priorStatementPayment.amount) } : null,
  };
}

function parseStatementText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (lines.some((line) => /ESTADO DE CUENTA EN MONEDA NACIONAL DE TARJETA DE CRÉDITO/i.test(line))
      && lines.some((line) => /MOVIMIENTOS TARJETA/i.test(line))) {
    return parseSantanderStatement(lines);
  }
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
