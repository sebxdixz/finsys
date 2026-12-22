const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { Pool } = require('pg');
const cron = require('node-cron');
const Holidays = require('date-holidays');
const { PDFParse } = require('pdf-parse');
const { parseStatementText } = require('./card-statement');
const { signedRequestValid, validateSnapshot, isCardPayment, isOpeningBalance, overlayLocalBalances, bankReadout } = require('./local-bank');
const {
  shiftMonth,
  shiftDate,
  daysBetween,
  financialMonthCycle,
  currentFinancialCycle,
  planTotals,
  budgetPace,
  cashAvailableToSave,
} = require('./financial-math');

const PORT = Number(process.env.PORT || 3000);
const TIMEZONE = process.env.TZ || 'America/Santiago';
const SYNC_START_DATE = process.env.SYNC_START_DATE || '2024-01-01';
const FINTOC_HISTORY_START_DATE = process.env.FINTOC_HISTORY_START_DATE || '2024-01-01';
const SYNC_CRON = process.env.SYNC_CRON || '0 6 * * *';
const FINTOC_HEALTH_CRON = process.env.FINTOC_HEALTH_CRON || '15 * * * *';
const FINTOC_STALE_HOURS = Math.max(Number(process.env.FINTOC_STALE_HOURS) || 24, 6);
const FINTOC_ALERT_REPEAT_HOURS = Math.max(Number(process.env.FINTOC_ALERT_REPEAT_HOURS) || 72, 12);
const PAYMENT_CRON = process.env.PAYMENT_CRON || '*/15 * * * *';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SCHEMA_FILE = path.join(__dirname, '..', 'db', 'init.sql');
const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations');
const FINT0C_API = 'https://api.fintoc.com/v1';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const chileHolidays = new Holidays('CL');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
});

const DEFAULT_KEY_HEX = '9f4c1e7a2b8d6f305ac9e14d7b2f8063c5e8a1094d7f2b6c8e3a5d1f7092bc46';
const LEGACY_KEY_STRING = 'reemplazar_por_una_clave_aleatoria_de_64_caracteres';
const encryptionSecret = process.env.APP_ENCRYPTION_KEY || process.env.N8N_ENCRYPTION_KEY;
if (!encryptionSecret) {
  throw new Error('APP_ENCRYPTION_KEY es obligatoria. FinSys no iniciará con una clave de cifrado conocida.');
}
const encryptionKey = /^[0-9a-f]{64}$/i.test(encryptionSecret)
  ? Buffer.from(encryptionSecret, 'hex')
  : crypto.createHash('sha256').update(encryptionSecret).digest();
const masterFallbackKey = Buffer.from(DEFAULT_KEY_HEX, 'hex');
const legacyFallbackKey = crypto.createHash('sha256').update(LEGACY_KEY_STRING).digest();

let syncPromise = null;
let healthPromise = null;

async function runMigrations() {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
  );
  let files = [];
  try {
    files = (await fs.readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const file of files) {
    const applied = await pool.query(`SELECT 1 FROM schema_migrations WHERE name=$1`, [file]);
    if (applied.rowCount) continue;
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
      await client.query('COMMIT');
      console.log(`Database migration applied: ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

const CHILE_INSTITUTIONS = [
  ['cl_banco_estado', 'BancoEstado'],
  ['cl_banco_bci', 'BCI'],
  ['cl_banco_bice', 'Banco BICE'],
  ['cl_banco_de_chile', 'Banco de Chile / Edwards'],
  ['cl_banco_falabella', 'Banco Falabella'],
  ['cl_banco_itau', 'Itaú'],
  ['cl_banco_ripley', 'Banco Ripley'],
  ['cl_banco_santander', 'Santander'],
  ['cl_banco_consorcio', 'Banco Consorcio'],
  ['cl_banco_scotiabank', 'Scotiabank'],
  ['cl_mercado_pago', 'Mercado Pago'],
  ['cl_mach', 'Mach'],
  ['cl_tenpo', 'Tenpo'],
  ['cl_banco_security', 'Banco Security'],
  ['cl_tapp_caja_los_andes', 'Tapp Caja Los Andes'],
  ['cl_banco_internacional', 'Banco Internacional'],
  ['cl_banco_coopeuch', 'Coopeuch / Dale'],
  ['cl_copec_pay', 'Copec Pay'],
  ['cl_prepago_los_heroes', 'Prepago Los Héroes'],
];

const ACCOUNT_PURPOSES = new Set([
  'primary', 'general', 'savings', 'transport', 'savings_transport', 'excluded',
]);
const SAVINGS_PURPOSES = new Set(['savings', 'savings_transport']);
const TRANSPORT_PURPOSES = new Set(['transport', 'savings_transport']);

function accountPurpose(value, fallback = 'general') {
  const purpose = String(value || '').trim();
  return ACCOUNT_PURPOSES.has(purpose) ? purpose : fallback;
}

function todayInTimezone() {
  return new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });
}

function chileHolidayDates(fromYear, toYear = fromYear) {
  const dates = new Set();
  for (let year = fromYear; year <= toYear; year += 1) {
    chileHolidays.getHolidays(year)
      .filter((holiday) => ['public', 'bank'].includes(holiday.type))
      .forEach((holiday) => dates.add(holiday.date.slice(0, 10)));
  }
  return dates;
}

function holidayDatesForMonths(fromMonth, toMonth = fromMonth) {
  const fromYear = Number(String(fromMonth).slice(0, 4));
  const toYear = Number(String(toMonth).slice(0, 4));
  return chileHolidayDates(fromYear - 1, toYear + 1);
}

function normalizeObservedSalaryDates(rows) {
  const cycleDates = [];
  for (const row of rows) {
    const salaryDate = typeof row === 'string' ? row : row.salary_date;
    const previous = cycleDates[cycleDates.length - 1];
    if (!previous
        || (new Date(`${salaryDate}T12:00:00Z`) - new Date(`${previous}T12:00:00Z`)) / 86400000 >= 15) {
      cycleDates.push(salaryDate);
    }
  }
  return cycleDates;
}

async function getObservedSalaryDates() {
  const result = await pool.query(
    `SELECT DISTINCT TO_CHAR(m.post_date::date, 'YYYY-MM-DD') AS salary_date
     FROM movements m JOIN accounts a ON a.id=m.account_id
     WHERE m.category='Sueldo' AND m.amount>0 AND m.post_date::date >= $1::date
       AND a.purpose<>'excluded'
     ORDER BY salary_date ASC`,
    [SYNC_START_DATE],
  );
  return normalizeObservedSalaryDates(result.rows);
}

function cycleForMonth(month, holidayDates, observedSalaryDates, paydayRule) {
  if (paydayRule === 'calendar_month') {
    const start = `${month}-01`;
    const nextPayDate = `${shiftMonth(month, 1)}-01`;
    return {
      month,
      start,
      end: shiftDate(nextPayDate, -1),
      nextPayDate,
      startSource: 'calendar',
      nextPayDateSource: 'calendar',
      cycleLengthDays: daysBetween(start, nextPayDate),
    };
  }
  return financialMonthCycle(month, holidayDates, observedSalaryDates);
}

function currentCycleForRule(asOf, holidayDates, observedSalaryDates, paydayRule) {
  if (paydayRule === 'calendar_month') {
    const cycle = cycleForMonth(asOf.slice(0, 7), holidayDates, observedSalaryDates, paydayRule);
    return { ...cycle, dayOfCycle: daysBetween(cycle.start, asOf) + 1 };
  }
  return currentFinancialCycle(asOf, holidayDates, observedSalaryDates);
}

function salaryCalendarForRule(asOf, observedSalaryDates = [], paydayRule = 'third_last_business_day') {
  const holidayDates = holidayDatesForMonths(shiftMonth(asOf.slice(0, 7), -4), shiftMonth(asOf.slice(0, 7), 2));
  const current = currentCycleForRule(asOf, holidayDates, observedSalaryDates, paydayRule);
  const last = cycleForMonth(shiftMonth(current.month, -1), holidayDates, observedSalaryDates, paydayRule);
  const twoMonthsAgo = cycleForMonth(shiftMonth(current.month, -2), holidayDates, observedSalaryDates, paydayRule);
  return {
    rule: paydayRule,
    current: { ...current, from: current.start, to: asOf },
    last: { ...last, from: last.start, to: last.end },
    threeMonths: { from: twoMonthsAgo.start, to: asOf },
  };
}

function financialCycles(fromMonth, toMonth, observedSalaryDates = [], paydayRule = 'third_last_business_day') {
  const holidayDates = holidayDatesForMonths(shiftMonth(fromMonth, -1), toMonth);
  const cycles = [];
  for (let month = fromMonth; month <= toMonth; month = shiftMonth(month, 1)) {
    cycles.push(cycleForMonth(month, holidayDates, observedSalaryDates, paydayRule));
  }
  return cycles;
}

function cyclesCte(cycles) {
  const values = [];
  const rows = cycles.map((cycle) => {
    const offset = values.length;
    values.push(cycle.month, cycle.start, cycle.nextPayDate);
    return `($${offset + 1}::text,$${offset + 2}::date,$${offset + 3}::date)`;
  });
  return {
    sql: `cycles(month,start_date,next_start) AS (VALUES ${rows.join(',')})`,
    values,
  };
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString('base64')).join('.');
}

function decryptWithKey(value, key) {
  const [iv64, tag64, encrypted64] = value.split('.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv64, 'base64'));
  decipher.setAuthTag(Buffer.from(tag64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

function decrypt(value) {
  if (!value) return '';
  const candidateKeys = [encryptionKey, masterFallbackKey, legacyFallbackKey];
  let lastErr = null;
  for (const key of candidateKeys) {
    try {
      return decryptWithKey(value, key);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function setCredentials(secretKey, linkToken) {
  const encrypted = encrypt(JSON.stringify({ secretKey, linkToken }));
  await pool.query(
    `INSERT INTO app_settings (key, encrypted_value, updated_at)
     VALUES ('fintoc_credentials', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET encrypted_value = EXCLUDED.encrypted_value, updated_at = NOW()`,
    [encrypted],
  );
}

async function getCredentials() {
  const result = await pool.query(
    `SELECT encrypted_value FROM app_settings WHERE key = 'fintoc_credentials'`,
  );
  if (!result.rowCount) return null;
  try {
    return JSON.parse(decrypt(result.rows[0].encrypted_value));
  } catch (err) {
    console.error('⚠️ Warning: Fallo de descifrado de credenciales:', err.message);
    return null;
  }
}

async function setGlobalSecret(secretKey) {
  const encrypted = encrypt(JSON.stringify({ secretKey, linkToken: null }));
  await pool.query(
    `INSERT INTO app_settings (key, encrypted_value, updated_at) VALUES ('fintoc_credentials',$1,NOW())
     ON CONFLICT (key) DO UPDATE SET encrypted_value=EXCLUDED.encrypted_value, updated_at=NOW()`,
    [encrypted],
  );
}

async function ensureLegacyConnection() {
  const credentials = await getCredentials();
  if (!credentials?.linkToken) return;
  const existing = await pool.query(`SELECT 1 FROM fintoc_connections LIMIT 1`);
  if (!existing.rowCount) {
    await pool.query(
      `INSERT INTO fintoc_connections (id, name, purpose, link_token_encrypted)
       VALUES ($1, 'Cuenta principal', 'primary', $2)`,
      [crypto.randomUUID(), encrypt(credentials.linkToken)],
    );
  }
}

async function savePrimaryConnection(linkToken, options = {}) {
  const purpose = accountPurpose(options.purpose, 'primary');
  const name = String(options.name || 'Cuenta principal').trim().slice(0, 100) || 'Cuenta principal';
  const institutionId = String(options.institutionId || '').trim() || null;
  const existing = await pool.query(
    `SELECT id FROM fintoc_connections ORDER BY (purpose='primary') DESC, created_at LIMIT 1`,
  );
  if (existing.rowCount) {
    await pool.query(
      `UPDATE fintoc_connections SET link_token_encrypted=$2, name=$3,
       institution_id=COALESCE($4,institution_id), purpose=$5, active=TRUE, updated_at=NOW()
       WHERE id=$1`,
      [existing.rows[0].id, encrypt(linkToken), name, institutionId, purpose],
    );
  } else {
    await pool.query(
      `INSERT INTO fintoc_connections (id, name, institution_id, purpose, link_token_encrypted)
       VALUES ($1,$2,$3,$4,$5)`,
      [crypto.randomUUID(), name, institutionId, purpose, encrypt(linkToken)],
    );
  }
}

async function getFintocConnections() {
  await ensureLegacyConnection();
  const result = await pool.query(
    `SELECT id, name, institution_id, purpose, link_token_encrypted, sync_since
     FROM fintoc_connections WHERE active=TRUE
     ORDER BY CASE
       WHEN purpose='primary' THEN 0
       WHEN purpose IN ('savings','savings_transport') THEN 1
       ELSE 2
     END, created_at`,
  );
  return result.rows.map((row) => ({ ...row, linkToken: decrypt(row.link_token_encrypted) }));
}

async function setFinancialPlan(expectedSalary, targetPercent, housing = 'padres', vehicle = 'transporte',
  dependents = 'sin_cargas', lifestyleBudget = 0, paydayRule = 'third_last_business_day', healthInsuranceMonthly = 0) {
  const encrypted = encrypt(JSON.stringify({
    expectedSalary, targetPercent, housing, vehicle, dependents, lifestyleBudget, paydayRule, healthInsuranceMonthly,
  }));
  await pool.query(
    `INSERT INTO app_settings (key, encrypted_value, updated_at)
     VALUES ('financial_plan', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET encrypted_value=EXCLUDED.encrypted_value, updated_at=NOW()`,
    [encrypted],
  );
}

async function getFinancialPlan() {
  const fallback = {
    expectedSalary: 0,
    targetPercent: 25,
    housing: 'padres',
    vehicle: 'transporte',
    dependents: 'sin_cargas',
    lifestyleBudget: 0,
    healthInsuranceMonthly: 0,
    paydayRule: 'third_last_business_day',
  };
  const result = await pool.query(`SELECT encrypted_value FROM app_settings WHERE key='financial_plan'`);
  if (!result.rowCount) return fallback;
  try {
    const data = JSON.parse(decrypt(result.rows[0].encrypted_value));
    return {
      expectedSalary: Math.max(Number(data.expectedSalary) || 0, 0),
      targetPercent: Number(data.targetPercent) || 25,
      housing: data.housing || 'padres',
      vehicle: data.vehicle || 'transporte',
      dependents: data.dependents || 'sin_cargas',
      lifestyleBudget: Math.max(Number(data.lifestyleBudget) || 0, 0),
      healthInsuranceMonthly: Math.max(Number(data.healthInsuranceMonthly) || 0, 0),
      paydayRule: data.paydayRule === 'calendar_month' ? 'calendar_month' : 'third_last_business_day',
    };
  } catch {
    return fallback;
  }
}

async function setPaymentPublicKey(publicKey) {
  await pool.query(
    `INSERT INTO app_settings (key, encrypted_value, updated_at)
     VALUES ('fintoc_payment_public_key', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET encrypted_value=EXCLUDED.encrypted_value, updated_at=NOW()`,
    [encrypt(publicKey)],
  );
}

async function getPaymentPublicKey() {
  const result = await pool.query(
    `SELECT encrypted_value FROM app_settings WHERE key='fintoc_payment_public_key'`,
  );
  if (!result.rowCount) return null;
  try { return decrypt(result.rows[0].encrypted_value); } catch { return null; }
}

async function sendTelegramMessage(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID
      || /reemplazar|changeme/i.test(TELEGRAM_BOT_TOKEN)
      || /reemplazar|changeme/i.test(TELEGRAM_CHAT_ID)) return false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, parse_mode: 'Markdown' }),
    });
    if (!response.ok) {
      console.error('Error enviando Telegram:', await response.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('Error enviando Telegram:', err.message);
    return false;
  }
}
function fintocError(status, body) {
  const messages = {
    400: 'Fintoc rechazó los parámetros enviados.',
    401: 'La Secret Key no es válida. Debe comenzar con sk_live_ o sk_test_.',
    402: 'El producto de movimientos no está habilitado o existe un problema de facturación en Fintoc.',
    403: 'El Link Token no es válido o no pertenece al mismo ambiente live/test que la Secret Key.',
    404: 'Fintoc no encontró la cuenta solicitada.',
    429: 'Fintoc limitó temporalmente las solicitudes. Intente nuevamente más tarde.',
  };
  const error = new Error(messages[status] || `Fintoc respondió con HTTP ${status}.`);
  error.statusCode = status >= 400 && status < 500 ? 400 : 502;
  error.code = `fintoc_${status}`;
  if (process.env.NODE_ENV !== 'production' && body) error.detail = body;
  return error;
}

async function fintocRequest(resource, secretKey) {
  const response = await fetch(`${FINT0C_API}${resource}`, {
    headers: {
      Authorization: secretKey,
      Accept: 'application/json',
      'User-Agent': 'FinSys/1.0',
    },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) throw fintocError(response.status, body);
  return { body, headers: response.headers };
}

async function fintocApiRequest(resource, secretKey, { method = 'GET', body } = {}) {
  const response = await fetch(`https://api.fintoc.com${resource}`, {
    method,
    headers: {
      Authorization: secretKey,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      'User-Agent': 'FinSys/1.0',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = fintocError(response.status, data);
    if (response.status === 403 && resource.includes('checkout_sessions')) {
      error.message = 'Tu cuenta Fintoc todavía no tiene habilitado el producto Pagos Directos.';
      error.code = 'payments_not_enabled';
    }
    if (response.status === 403 && resource.includes('/links/exchange')) {
      error.message = 'Fintoc rechazó el Exchange Token. Puede haber expirado, haberse usado antes o pertenecer a otra Public Key.';
      error.code = 'exchange_rejected';
    }
    throw error;
  }
  return data;
}

function validateCredentialShape(secretKey, linkToken) {
  if (!/^sk_(live|test)_/.test(secretKey)) {
    const error = new Error('Usa la Secret Key de Fintoc (sk_live_… o sk_test_…), no la Public Key pk_live_….');
    error.statusCode = 400;
    throw error;
  }
  if (!/^link_.+_token_.+/.test(linkToken)) {
    const error = new Error('El Link Token está incompleto; debe incluir la sección _token_.');
    error.statusCode = 400;
    throw error;
  }
}

async function fetchAccounts(credentials) {
  const query = new URLSearchParams({ link_token: credentials.linkToken });
  const { body } = await fintocRequest(`/accounts/?${query}`, credentials.secretKey);
  if (!Array.isArray(body)) throw new Error('Fintoc entregó una respuesta de cuentas inesperada.');
  return body;
}

async function fetchLinkStatus(credentials) {
  const { body } = await fintocRequest(
    `/links/${encodeURIComponent(credentials.linkToken)}`,
    credentials.secretKey,
  );
  return body || {};
}

async function fetchMovements(accountId, credentials, since = FINTOC_HISTORY_START_DATE) {
  const all = [];
  const sinceDate = since instanceof Date
    ? since.toLocaleDateString('en-CA', { timeZone: TIMEZONE })
    : String(since).slice(0, 10);
  for (let page = 1; page <= 100; page += 1) {
    const query = new URLSearchParams({
      link_token: credentials.linkToken,
      since: sinceDate,
      confirmed_only: 'false',
      per_page: '300',
      page: String(page),
    });
    const { body } = await fintocRequest(
      `/accounts/${encodeURIComponent(accountId)}/movements?${query}`,
      credentials.secretKey,
    );
    if (!Array.isArray(body)) throw new Error('Fintoc entregó una respuesta de movimientos inesperada.');
    all.push(...body);
    if (body.length < 300) break;
  }
  return all;
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function merchantIdentity(description, movement = {}) {
  const counterparty = Number(movement.amount || 0) < 0
    ? movement.recipient_account?.holder_name : movement.sender_account?.holder_name;
  let text = normalizeText(counterparty || decodeDescription(description));
  text = text
    .replace(/^\d{7,10}k?\s+transf(?:erencia)?\.?\s+(?:a|de)\s+/, '')
    .replace(/^(compra|giro)\s+(nacional|internacional)\s+/, '')
    .replace(/^pago\s+recurrente\s+(?:vd\s+)?/, '')
    .replace(/^comision\s+giro\s+internacional\s+(?:vd\s+)?/, '')
    .replace(/^(merpago|mercadopago|tuu|sumup|zettle|nya|helopay)[* _-]+/, '')
    .replace(/\boperacion\b.*$/, '')
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = text.split(' ').filter(Boolean);
  const key = tokens.slice(0, 7).join(' ') || normalizeText(description).slice(0, 100);
  const name = key.replace(/\b\w/g, (letter) => letter.toUpperCase());
  return { key, name };
}

function decodeDescription(value) {
  const text = String(value || '');
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function classify(amount, description, merchantKey = '', purpose = 'general', institutionId = null,
  context = {}) {
  const text = normalizeText(description);
  const searchable = `${text} ${merchantKey}`;
  const matches = (...words) => words.some((word) => searchable.includes(word));
  const decided = (flowType, category, confidence, reason) => {
    let finalNeedsReview = false;
    let finalCategory = category;
    let finalSuggested = null;

    // Los montos altos solo requieren confirmación si la señal no es suficientemente
    // específica. Un comercio o cobro inequívoco no debe volver a la bandeja por su monto.
    if (amount <= -80000 && flowType === 'Gasto' && confidence < 0.96) {
      finalNeedsReview = true;
      finalSuggested = category;
      finalCategory = 'Sin clasificar';
      reason = 'El monto supera los $80.000. Requiere confirmación manual. (' + reason + ')';
    }

    return {
      flowType,
      category: finalCategory,
      needsReview: finalNeedsReview,
      confidence,
      reason,
      suggestedCategory: finalSuggested,
    };
  };

  if (SAVINGS_PURPOSES.has(purpose) && amount > 0) {
    return decided('Ahorro', 'Ahorro', 0.98, 'Abono en una cuenta definida para ahorro');
  }
  if (TRANSPORT_PURPOSES.has(purpose) && amount < 0 && matches(
    'metro', 'bip', 'red movilidad', 'transporte', 'bus', 'micro', 'efe', 'tren', 'turbus', 'pullman',
  )) {
    return decided('Gasto', 'Transporte', 0.99, 'Cobro en una cuenta definida para transporte');
  }
  if (SAVINGS_PURPOSES.has(purpose) && amount < 0
      && matches('tef a mi cuenta ahorro', 'mi cuenta ahorro')) {
    return decided('Ahorro', 'Ahorro', 0.99, 'Movimiento hacia otra cuenta de ahorro propia');
  }
  if (amount > 0) {
    const expectedSalary = Math.max(Number(context.expectedSalary) || 0, 0);
    const matchesExpectedSalary = expectedSalary > 0
      && Math.abs(amount - expectedSalary) / expectedSalary <= 0.15;
    if (matchesExpectedSalary || matches('sueldo', 'remuneracion', 'liquidacion', 'nomina', 'payroll')) {
      return decided('Ingreso', 'Sueldo', 0.99,
        matchesExpectedSalary ? 'Abono cercano al sueldo configurado en el perfil' : 'Descripción de remuneración reconocida');
    }
    if (matches('transferencia', 'transf.', 'transf ', 'abono', 'deposito')) {
      return decided('Ingreso', 'Transferencia recibida', 0.95, 'Transferencia entrante identificada por el banco');
    }
    return decided('Ingreso', 'Otros ingresos', 0.80, 'Abono sin patrón de remuneración');
  }

  const rules = [
    [['inswitch'], 'Inversiones', 0.99],
    [['transf a', 'transf.', 'transferencia', 'transf '], 'Transferencias', 0.95],
    [['lider', 'jumbo', 'unimarc', 'tottus', 'santa isabel', 'supermercado', 'express de lider', 'netto', 'rewe', 'aldi', 'carrefour', 'mercadona', 'alcampo', 'lidl', 'edeka', 'kaufland', 'spar', 'monoprix', 'albert heijn', 'consum b.avda', 'mercato', 'roni abc', 'cba pri', 'almacen y verduleria'], 'Supermercado', 0.98],
    [['liquidos', 'la boti', 'botilleria', 'botillería', 'licoreria', 'licorería', 'vinoteca', 'booz'], 'Alcohol', 0.97],
    [['passline', 'toliv', 'puntoticket', 'ticketmaster', 'eventrid', 'blondie', 'subterran', 'la feria', 'club paris', 'club ambar', 'club chocolate', 'club fauna', 'club eve', 'guardarropia', 'guardarropía', 'bazo onaciu', 'candelaria bar', 'caseriofiesta', 'teatro alicia'], 'Fiesta', 0.96],
    [['uber eats', 'ubereats', 'rappi', 'pedidos ya'], 'Comida y delivery', 0.98],
    [['pago automatico pasaje qr', 'pasaje qr', 'uber', 'cabify', 'didi', 'taxi', 'metro', 'bip', 'copec', 'shell', 'aramco', 'petrobras', 's-bahn', 'bvg', 'transdev', 'sncf', 'renfe', 'db vertrieb', 'eshop.sz.si', 'atvo spa', 'jp lpp', 'nlov', 'bolt', 'lime', 'free now', 'peaje', 'autopista', 'red movilidad', 'bkk automata', 'bcn t1', 'parking', 'estacionamiento'], 'Transporte', 0.97],
    [['pago tarjeta', 'pago t. credito', 't. credito', 'tarjeta de credito', 'pac santander', 'pago pac'], 'Pago tarjeta de crédito', 0.99],
    [['pago deuda', 'pago de deuda', 'devolucion prestamo', 'devolución préstamo', 'cuota prestamo', 'cuota préstamo'], 'Pago de deuda', 0.99],
    [['enel', 'aguas', 'gasco', 'lipigas', 'abastible', 'internet', 'movistar', 'entel', 'wom', 'vtr', 'mundo', 'claro', 'gastos comunes', 'haulmer', 'practicatest', 'municipalidad', 'registro c'], 'Servicios', 0.97],
    [['farmacia', 'cruz verde', 'salcobrand', 'ahumada', 'dr simi', 'clinica', 'salud', 'redsalud', 'bupa', 'integramedica', 'optica', 'apotheke', 'gimnasio', 'boulder'], 'Salud', 0.97],
    [['barberia', 'barbería', 'peluqueria', 'peluquería', 'corte de pelo', 'barbershop', 'barber ', 'lapreviastudi', 'sophiastudio', 'theelitepr'], 'Cuidado personal', 0.97],
    [['hangar bellavista', 'bloclab'], 'Escalada', 0.99],
    [['mcdonald', 'mac donald', 'mc donalds', 'sbx', 'starbucks', 'bk ', 'five guys', 'restaurant', 'restaurante', 'cafeteria', 'rappi', 'pedidos ya', 'uber eats', 'littlecaesars', 'fuente de soda', 'guacamole', 'chicken', 'pizza', 'pasta', 'wokok', 'kfc', 'burger king', 'burgermeister', 'subway', 'dunkin', 'wendy', 'dominos', 'sushi', 'falafel', 'pekarna', 'food gmbh', 'kostlich vegan', 'double dog', 'sombreros mexikoi', 'febo ', 'flordecafe', 'kiosk', 'boulangerie', 'bistrot', 'bistro', 'pizzeria', 'trattoria', 'bakery', 'panaderia', 'supreme burger', 'takumi', 'db imbiss', 'cafe escac', 'cafe im neuen', 'brisa de mar', 'don isidro', 'la pica', 'kupak', 'herman', 'okrepcevalnica', 'los tres spa', 'niu sushi', 'pizzame', 'mrpretzels', 'morrisons', 'fabiola', 'byconejo', 'geile', 'selecta deutschland', '71823 bk', '12104-bk', 'papanato', 'koychi', 'le crobag', 'olivia doener', 'mcd mestre', 'bbq kitchen', 'susshain', 'la siesta', 'flying pig', 'joe champs', 'muddastadt', 'full apoquindo', 'ambar scl', 'roka', 'cocoshouse', 'cafe kant', 'la rein'], 'Comida y delivery', 0.96],
    [['arriendo', 'dividendo', 'hipotecario', 'sodimac', 'easy', 'homecenter', 'ikea'], 'Vivienda', 0.98],
    [['berliner fernsehturm', 'rudas', 'szimpla', 'lokschuppen', 'tresor', 'museum', 'kino', 'botanischer', 'alte kunst', 'palace cafe', 'skischool', 'woodcutter', 'ballhaus', 'vopa pub', 'barracuda bar', 'sempjtr-bar', 'eventim', 'la fira', 'budapest gyogyfurd', 'orasziget', 'netflix', 'spotify', 'disney', 'hbo', 'max', 'prime video', 'youtube', 'steam', 'playstation', 'nintendo', 'cine', 'hoyts', 'cinemark'], 'Entretención', 0.97],
    [['openrouter', 'openai', 'chatgpt', 'claude', 'anthropic', 'midjourney', 'github', 'cursor', 'railway', 'vercel', 'cloudflare', 'meshy', 'google storage', 'icloud'], 'Suscripciones', 0.98],
    [['arcteryx', 'tna 24', 'eme studios', 'emestudio', 'uprava', 'patagonia', 'camp 4', 'tk maxx', 'ber-alexa', 'uniqlo', 'decathlon', 'abercrombie', 'ka de we', 'kadewe', 'pull and bear', 'mango', 'shein', 'comercial bright', 'partenon', 'falabella', 'ripley', 'paris', 'zara', 'hm ', 'h&m', 'mercadolibre', 'mercado pago', 'amazon', 'zapatos', 'app store', 'mobilshop'], 'Compras y Tiendas', 0.96],
    [['giro internacional', 'transact', 'kreissparkasse', 'zelezniska', 'atm', 'geldautomat', 'euronet', 'generator berl', 'hostel', 'hotel', 'airbnb', 'booking', 'holafly', 'dep.bag', 'la wash', 'tax free', 'bgyh zrt', 'equilux aero', 'avolta', 'expedia', 'latam', 'sky airline', 'jetsmart', 'flixbus', 'ryanair', 'vueling', 'easyjet', 'fantastico sur', 'vertice wp', 'chiletur'], 'Viajes', 0.95],
    [['comision', 'interes', 'impuesto', 'mantencion', ' iva', 'costo mant'], 'Comisiones e impuestos', 0.97],
  ];
  for (const [words, category, confidence] of rules) {
    if (matches(...words)) return decided('Gasto', category, confidence, `Patrón reconocido: ${words.find((word) => searchable.includes(word))}`);
  }
  const suggestions = [
    [['bar', 'club', 'pub'], 'Entretención', 0.76],
    [['tienda', 'fashion', 'clothing', 'boutique'], 'Compras y Tiendas', 0.72],
    [['kiosk', 'späti', 'spaeti', 'minimarket', 'bomba'], 'Comida y delivery', 0.70],
  ];
  for (const [words, category, confidence] of suggestions) {
    if (matches(...words)) {
      return { flowType: 'Gasto', category: 'Sin clasificar', needsReview: true,
        confidence, reason: `Sugerencia por patrón: ${words.find((word) => searchable.includes(word))}`,
        suggestedCategory: category };
    }
  }
  return { flowType: 'Gasto', category: 'Sin clasificar', needsReview: true,
    confidence: 0, reason: 'No existe un patrón suficientemente confiable', suggestedCategory: null };
}

function descriptionFor(movement) {
  return decodeDescription(
    movement.description || movement.comment || movement.type || 'Movimiento bancario',
  );
}

async function upsertAccount(client, account, connection = null) {
  const number = String(account.number || '');
  const balance = account.balance || {};
  const result = await client.query(
    `INSERT INTO accounts (
       id, name, official_name, number_last4, type, currency,
       current_balance, available_balance, credit_limit, refreshed_at, next_refresh,
       refresh_status, removed_from_link, connection_id, purpose, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name, official_name = EXCLUDED.official_name,
       number_last4 = EXCLUDED.number_last4, type = EXCLUDED.type,
       currency = EXCLUDED.currency, current_balance = EXCLUDED.current_balance,
       available_balance = EXCLUDED.available_balance, credit_limit = EXCLUDED.credit_limit,
       refreshed_at = EXCLUDED.refreshed_at, next_refresh=EXCLUDED.next_refresh,
       refresh_status=EXCLUDED.refresh_status, removed_from_link=EXCLUDED.removed_from_link,
       connection_id=EXCLUDED.connection_id,
       purpose=CASE WHEN accounts.purpose_locked THEN accounts.purpose ELSE EXCLUDED.purpose END,
       updated_at = NOW()
     RETURNING purpose`,
    [
      account.id,
      account.name || null,
      account.official_name || null,
      number ? number.slice(-4) : null,
      account.type || null,
      account.currency || 'CLP',
      balance.current ?? null,
      balance.available ?? null,
      balance.limit ?? null,
      account.refreshed_at || null,
      account.next_refresh || null,
      account.refresh_status || null,
      Boolean(account.removed_from_link),
      connection?.id || null,
      connection?.purpose || 'general',
    ],
  );
  if (account.type === 'credit_card' && number) {
    await client.query(
      `INSERT INTO credit_cards (
         id, account_id, name, institution_name, last4, credit_limit, data_source
       ) VALUES ($1,$2,$3,$4,$5,$6,'fintoc')
       ON CONFLICT (account_id) DO UPDATE SET
         name=EXCLUDED.name, institution_name=EXCLUDED.institution_name,
         last4=EXCLUDED.last4, credit_limit=EXCLUDED.credit_limit,
         data_source='fintoc', active=TRUE, updated_at=NOW()`,
      [crypto.randomUUID(), account.id, account.name || 'Tarjeta de crédito',
        connection?.name || account.institution?.name || 'Banco', number.slice(-4), balance.limit ?? null],
    );
  }
  return result.rows[0];
}

function compactRuleKey(key) {
  return String(key || '').replace(/\s*\*\s*/g, '*').replace(/\s+/g, ' ').trim();
}

async function loadCategoryRules(dbClient = pool) {
  const result = await dbClient.query(
    `SELECT description_key, category, subcategory FROM category_rules`,
  );
  const map = new Map();
  for (const row of result.rows) {
    const entry = { category: row.category, subcategory: row.subcategory || null };
    map.set(row.description_key, entry);
    const compact = compactRuleKey(row.description_key);
    if (compact && !map.has(compact)) map.set(compact, entry);
  }
  return map;
}

async function upsertMovement(client, accountId, movement, categoryRules, purpose = 'general', institutionId = null,
  accountType = null, classificationContext = {}) {
  const sourceAmount = Number(movement.amount || 0);
  const status = String(movement.status || (movement.pending ? 'processing' : 'confirmed')).toLowerCase();
  const inactive = ['reversed', 'manually_reversed', 'duplicated', 'removed'].includes(status);
  const amount = inactive ? 0 : sourceAmount;
  const description = descriptionFor(movement);
  const merchant = merchantIdentity(description, movement);
  const sender = movement.sender_account || {};
  const recipient = movement.recipient_account || {};
  const senderNumber = String(sender.number || '');
  const recipientNumber = String(recipient.number || '');
  const movementBalance = typeof movement.balance === 'object'
    ? movement.balance?.current ?? movement.balance?.available
    : movement.balance;
  const descriptionKey = normalizeText(description).replace(/\s+/g, ' ').trim();
  const rawLearned = categoryRules.get(descriptionKey)
    || categoryRules.get(compactRuleKey(descriptionKey)) || null;
  const learnedRule = typeof rawLearned === 'string'
    ? { category: rawLearned, subcategory: null }
    : rawLearned;
  const learnedCategory = learnedRule?.category || null;
  const learnedSubcategory = learnedRule?.subcategory || null;
  const classification = inactive
    ? { flowType: 'Ajuste', category: 'Movimiento anulado', needsReview: false,
      confidence: 1, reason: `Fintoc informó el estado ${status}`, suggestedCategory: null, subcategory: null }
    : accountType === 'credit_card' && amount > 0
      ? { flowType: 'Ajuste', category: 'Reembolso', needsReview: false,
        confidence: 1, reason: 'Abono o devolución en tarjeta de crédito', suggestedCategory: null, subcategory: null }
    : learnedCategory
    ? { flowType: amount > 0 ? 'Ingreso' : 'Gasto', category: learnedCategory,
      subcategory: learnedSubcategory,
      needsReview: false, confidence: 1, reason: 'Regla exacta aprendida de tu clasificación', suggestedCategory: null }
    : classify(amount, description, merchant.key, purpose, institutionId, classificationContext);
  const categorySource = learnedCategory ? 'rule' : (classification.needsReview ? 'pending' : 'agent');
  const result = await client.query(
    `INSERT INTO movements (
       id, account_id, amount, source_amount, status, remote_updated_at, removed_at,
       last_seen_at, currency, description, post_date, transaction_date,
       pending, source_type, flow_type, category, subcategory, category_source, needs_review,
       description_key, reference_id, bank_comment, sender_name, sender_institution,
       sender_account_last4, recipient_name, recipient_institution,
       recipient_account_last4, balance_after, raw_encrypted, merchant_key,
       merchant_name, classification_confidence, classification_reason,
       suggested_category, billing_status, updated_at, synced_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,NOW(),NOW())
     ON CONFLICT (id) DO UPDATE SET
       account_id = EXCLUDED.account_id,
       amount = CASE
         WHEN EXCLUDED.status IN ('reversed','manually_reversed','duplicated','removed') THEN 0
         WHEN movements.category_source='split' THEN movements.amount
         ELSE EXCLUDED.amount END,
       source_amount=EXCLUDED.source_amount, status=EXCLUDED.status,
       remote_updated_at=EXCLUDED.remote_updated_at,
       removed_at=CASE WHEN EXCLUDED.status IN ('reversed','manually_reversed','duplicated','removed')
         THEN COALESCE(movements.removed_at,NOW()) ELSE NULL END,
       last_seen_at=NOW(),
       currency = EXCLUDED.currency, description = EXCLUDED.description,
       post_date = EXCLUDED.post_date, transaction_date = EXCLUDED.transaction_date,
       pending = EXCLUDED.pending, source_type = EXCLUDED.source_type,
       flow_type = EXCLUDED.flow_type,
       category = CASE WHEN movements.category_source IN ('manual','split') THEN movements.category ELSE EXCLUDED.category END,
       subcategory = CASE
         WHEN movements.category_source IN ('manual','split') THEN movements.subcategory
         ELSE COALESCE(EXCLUDED.subcategory, movements.subcategory) END,
       category_source = CASE WHEN movements.category_source IN ('manual','split') THEN movements.category_source ELSE EXCLUDED.category_source END,
       needs_review = CASE WHEN movements.category_source IN ('manual','split')
         THEN movements.category='Sin clasificar' ELSE EXCLUDED.needs_review END,
       description_key = EXCLUDED.description_key,
       reference_id = EXCLUDED.reference_id, bank_comment = EXCLUDED.bank_comment,
       sender_name = EXCLUDED.sender_name, sender_institution = EXCLUDED.sender_institution,
       sender_account_last4 = EXCLUDED.sender_account_last4,
       recipient_name = EXCLUDED.recipient_name, recipient_institution = EXCLUDED.recipient_institution,
       recipient_account_last4 = EXCLUDED.recipient_account_last4,
       balance_after = EXCLUDED.balance_after, raw_encrypted = EXCLUDED.raw_encrypted,
       merchant_key = EXCLUDED.merchant_key, merchant_name = EXCLUDED.merchant_name,
       classification_confidence = CASE WHEN movements.category_source IN ('manual','split') THEN 1 ELSE EXCLUDED.classification_confidence END,
       classification_reason = CASE WHEN movements.category_source='manual' THEN 'Clasificado por ti' WHEN movements.category_source='split' THEN 'Gasto dividido por ti' ELSE EXCLUDED.classification_reason END,
       suggested_category = CASE WHEN movements.category_source IN ('manual','split') THEN NULL ELSE EXCLUDED.suggested_category END,
       billing_status = COALESCE(EXCLUDED.billing_status, movements.billing_status),
       updated_at = NOW(), synced_at = NOW()
     RETURNING (xmax = 0) AS inserted`,
    [
      movement.id,
      accountId,
      amount,
      sourceAmount,
      status,
      movement.updated_at || movement.modified_at || null,
      inactive ? new Date().toISOString() : null,
      movement.currency || 'CLP',
      description,
      movement.post_date || movement.transaction_date,
      movement.transaction_date || null,
      Boolean(movement.pending || movement.status === 'pending' || movement.status === 'processing'),
      movement.type || null,
      classification.flowType,
      classification.category,
      classification.subcategory || null,
      categorySource,
      classification.needsReview,
      descriptionKey,
      movement.reference_id || null,
      movement.comment ? decodeDescription(movement.comment) : null,
      sender.holder_name || null,
      sender.institution?.name || null,
      senderNumber ? senderNumber.slice(-4) : null,
      recipient.holder_name || null,
      recipient.institution?.name || null,
      recipientNumber ? recipientNumber.slice(-4) : null,
      movementBalance ?? movement.balance_after ?? null,
      encrypt(JSON.stringify(movement)),
      merchant.key,
      merchant.name,
      classification.confidence,
      classification.reason,
      classification.suggestedCategory,
      accountType === 'credit_card' ? (movement.billing_status || 'unbilled') : null,
    ],
  );
  return result.rows[0].inserted;
}

async function reconcileRemoteMovementWindow(client, accountId, remoteMovements) {
  const valid = remoteMovements.filter((movement) => movement?.id && (movement.post_date || movement.transaction_date));
  if (!valid.length) return 0;
  const dates = valid.map((movement) => String(movement.post_date || movement.transaction_date).slice(0, 10))
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
  if (!dates.length) return 0;
  const from = [...dates].sort()[0];
  const to = [...dates].sort().at(-1);
  const ids = valid.map((movement) => String(movement.id));
  const result = await client.query(
    `UPDATE movements SET source_amount=COALESCE(source_amount,amount), amount=0,
       status='removed', removed_at=COALESCE(removed_at,NOW()), pending=FALSE,
       needs_review=FALSE, classification_reason='El banco dejó de informar este movimiento',
       updated_at=NOW()
     WHERE account_id=$1 AND post_date BETWEEN $2::date AND $3::date
       AND id <> ALL($4::text[]) AND removed_at IS NULL
     RETURNING id`,
    [accountId, from, to, ids],
  );
  return result.rowCount;
}

async function applyLearnedMerchantRules() {
  const result = await pool.query(
    `WITH learned AS (
       SELECT merchant_key, MIN(category) AS category
       FROM movements
       WHERE amount < 0 AND category_source='manual' AND merchant_key IS NOT NULL
         AND LENGTH(merchant_key) >= 4 AND merchant_key NOT IN ('compra nacional','compra internacional')
       GROUP BY merchant_key HAVING COUNT(DISTINCT category)=1
     )
     UPDATE movements m SET category=l.category, category_source='agent', needs_review=FALSE,
       classification_confidence=0.990,
       classification_reason='Patrón aprendido de una clasificación anterior',
       suggested_category=NULL, updated_at=NOW()
     FROM learned l
     WHERE m.amount<0 AND m.needs_review=TRUE AND m.merchant_key=l.merchant_key
     RETURNING m.id`,
  );
  return result.rowCount;
}

async function reconcileInternalTransfers() {
  const result = await pool.query(
    `WITH pairs AS (
       SELECT DISTINCT n.id AS negative_id, p.id AS positive_id,
         (source.purpose IN ('savings','savings_transport')
           OR destination.purpose IN ('savings','savings_transport')) AS is_savings
       FROM movements n
       JOIN movements p ON p.amount=-n.amount AND p.post_date::date=n.post_date::date
       JOIN accounts source ON source.id=n.account_id
       JOIN accounts destination ON destination.id=p.account_id
       WHERE n.amount<0 AND p.amount>0
         AND n.account_id<>p.account_id
         AND (n.description ILIKE '%transf%' OR n.description ILIKE 'TEF %')
     ), matched AS (
       SELECT negative_id AS id, is_savings FROM pairs
       UNION
       SELECT positive_id AS id, is_savings FROM pairs
     )
     UPDATE movements m SET
       category=CASE WHEN matched.is_savings THEN 'Ahorro' ELSE 'Transferencia entre cuentas propias' END,
       category_source='agent', needs_review=FALSE, suggested_category=NULL, classification_confidence=0.999,
       classification_reason=CASE WHEN matched.is_savings
         THEN 'Transferencia conciliada con abono en tu cuenta de ahorro'
         ELSE 'Transferencia conciliada entre tus propias cuentas bancarias' END,
       updated_at=NOW()
     FROM matched WHERE m.id=matched.id
       AND (m.category_source<>'manual' OR m.category='Sin clasificar')
       AND (m.category IS DISTINCT FROM (CASE WHEN matched.is_savings THEN 'Ahorro' ELSE 'Transferencia entre cuentas propias' END)
         OR m.needs_review=TRUE)
     RETURNING m.id`,
  );
  return result.rowCount;
}

async function reprocessAgent() {
  const [pending, financialPlan] = await Promise.all([pool.query(
    `SELECT m.id, m.amount::float8, m.description, m.merchant_key, a.purpose, c.institution_id,
       r.category AS learned_category, r.subcategory AS learned_subcategory
     FROM movements m JOIN accounts a ON a.id=m.account_id
     LEFT JOIN fintoc_connections c ON c.id=a.connection_id
     LEFT JOIN category_rules r ON r.description_key=m.description_key
     WHERE m.needs_review=TRUE AND m.post_date::date >= $1::date AND a.purpose<>'excluded'`,
    [SYNC_START_DATE]), getFinancialPlan()]);
  const classificationContext = { expectedSalary: Number(financialPlan.expectedSalary) || 0 };
  let obvious = 0;
  for (const movement of pending.rows) {
    const classification = movement.learned_category
      ? {
        category: movement.learned_category,
        subcategory: movement.learned_subcategory || null,
        needsReview: false,
        confidence: 1,
        reason: 'Regla exacta recuperada de una clasificación anterior',
        suggestedCategory: null,
      }
      : classify(Number(movement.amount), movement.description, movement.merchant_key,
        movement.purpose, movement.institution_id, classificationContext);
    const resolvedSource = movement.learned_category ? 'rule' : 'agent';
    await pool.query(
      `UPDATE movements SET suggested_category=$2, classification_confidence=$3,
       classification_reason=$4,
       category=CASE WHEN $5=FALSE THEN $6 ELSE category END,
       subcategory=CASE WHEN $5=FALSE AND $8::text IS NOT NULL THEN $8 ELSE subcategory END,
       category_source=CASE WHEN $5=FALSE THEN $7 ELSE category_source END,
       needs_review=$5, updated_at=NOW() WHERE id=$1`,
      [movement.id, classification.suggestedCategory, classification.confidence,
        classification.reason, classification.needsReview, classification.category,
        resolvedSource, classification.subcategory || null],
    );
    if (!classification.needsReview) obvious += 1;
  }
  const learned = await applyLearnedMerchantRules();
  const reconciledSavings = await reconcileInternalTransfers();
  return { scanned: pending.rowCount, classified: obvious + learned + reconciledSavings,
    learned, reconciledSavings };
}

const DIGEST_EXPENSE_FILTER = `
  m.amount < 0
  AND a.purpose <> 'excluded'
  AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
    'Aporte familiar','Pago tarjeta de crédito','Pago de deuda')`;

async function sendDailyDigest() {
  const clp = (value) => `$${Math.round(Math.abs(value)).toLocaleString('es-CL')}`;
  const [plan, observedSalaryDates, yesterdayResult, topWeekResult, pendingResult] = await Promise.all([
    getFinancialPlan(),
    getObservedSalaryDates(),
    pool.query(
      `WITH card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT COALESCE(ABS(SUM(m.amount)),0)::float8 AS total, COUNT(*)::int AS count
       FROM movements m JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
       WHERE m.post_date::date = CURRENT_DATE - 1 AND ${DIGEST_EXPENSE_FILTER}`,
    ),
    pool.query(
      `WITH card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT COALESCE(NULLIF(m.merchant_name,''), m.description, 'Sin detalle') AS name,
         ABS(m.amount)::float8 AS amount
       FROM movements m JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
       WHERE m.post_date::date >= CURRENT_DATE - 7 AND ${DIGEST_EXPENSE_FILTER}
       ORDER BY ABS(m.amount) DESC LIMIT 3`,
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.needs_review=TRUE AND m.post_date >= $1 AND a.purpose<>'excluded'`,
      [SYNC_START_DATE],
    ),
  ]);

  const yesterday = yesterdayResult.rows[0];
  const lines = ['🏦 *FinSys — resumen diario*', ''];
  lines.push(yesterday.count > 0
    ? `🗓️ Ayer: ${clp(yesterday.total)} en ${yesterday.count} movimiento(s)`
    : '🗓️ Ayer no registraste gastos.');

  if (topWeekResult.rows.length) {
    lines.push('', '🏆 *Top gastos de la semana:*');
    topWeekResult.rows.forEach((row, index) => {
      lines.push(`${index + 1}. ${row.name.slice(0, 40)} — ${clp(row.amount)}`);
    });
  }

  const budget = await buildBudgetStatus(
    plan.lifestyleBudget, todayInTimezone(), observedSalaryDates, plan.paydayRule,
  );
  if (budget) {
    lines.push('', `💰 Presupuesto para vivir: *${budget.remaining >= 0 ? clp(budget.remaining) : `−${clp(budget.remaining)}`}* restante (día ${budget.dayOfCycle} de ${budget.cycleLengthDays})`);
    lines.push(budget.paceDelta >= 0
      ? `✅ Vas ${clp(budget.paceDelta)} bajo el ritmo del presupuesto.`
      : `⚠️ Vas ${clp(budget.paceDelta)} sobre el ritmo del presupuesto.`);
    lines.push(`📅 Próximo sueldo estimado: ${budget.nextPayDate}.`);
  }

  const pendingCount = pendingResult.rows[0].count;
  if (pendingCount > 0) {
    lines.push('', `🔎 ${pendingCount} gasto(s) por clasificar: http://localhost:3001`);
  }

  await sendTelegramMessage(lines.join('\n'));
}

async function performSync(sendDigest = false) {
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    const credentials = await getCredentials();
    if (!credentials) {
      const error = new Error('Configura Fintoc desde el botón “Conectar Fintoc”.');
      error.statusCode = 409;
      error.code = 'not_configured';
      throw error;
    }

    const run = await pool.query(
      `INSERT INTO sync_runs (status) VALUES ('running') RETURNING id`,
    );
    const runId = run.rows[0].id;
    let accountsCount = 0;
    let insertedCount = 0;
    let updatedCount = 0;
    let agentClassified = 0;
    const connectionErrors = [];

    try {
      const connections = await getFintocConnections();
      const financialPlan = await getFinancialPlan();
      const classificationContext = { expectedSalary: Number(financialPlan.expectedSalary) || 0 };
      const categoryRules = await loadCategoryRules(pool);
      for (const connection of connections) {
       try {
        const connectionCredentials = { secretKey: credentials.secretKey, linkToken: connection.linkToken };
        const link = await fetchLinkStatus(connectionCredentials);
        await pool.query(
          `UPDATE fintoc_connections SET link_status=$2, refresh_status=$3,
           last_refreshed_at=$4, diagnostic_checked_at=NOW(), last_health_error=NULL,
           updated_at=NOW() WHERE id=$1`,
          [connection.id, link.status || null, link.refresh_status || null,
            link.last_time_refreshed || null],
        );
        const accounts = await fetchAccounts(connectionCredentials);
        accountsCount += accounts.length;
        for (const account of accounts) {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            const savedAccount = await upsertAccount(client, account, connection);
            const movements = await fetchMovements(
              account.id,
              connectionCredentials,
              connection.sync_since || FINTOC_HISTORY_START_DATE,
            );
            for (const movement of movements) {
              const inserted = await upsertMovement(client, account.id, movement, categoryRules,
                savedAccount.purpose, connection.institution_id, account.type, classificationContext);
              if (inserted) insertedCount += 1;
              else updatedCount += 1;
            }
            updatedCount += await reconcileRemoteMovementWindow(client, account.id, movements);
            await client.query('COMMIT');
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            client.release();
          }
        }
        } catch (error) {
          connectionErrors.push({ connectionId: connection.id, name: connection.name,
            error: String(error.message).slice(0, 300) });
          await pool.query(
            `UPDATE fintoc_connections SET diagnostic_checked_at=NOW(),
             last_health_error=$2, updated_at=NOW() WHERE id=$1`,
            [connection.id, String(error.message).slice(0, 300)],
          );
        }
      }

      agentClassified = await applyLearnedMerchantRules();
      agentClassified += await reconcileInternalTransfers();

      // El digest diario solo lo envía la sincronización programada, no las manuales,
      // para no repetir el mensaje cada vez que se aprieta "Actualizar ahora".
      if (sendDigest) {
        await sendDailyDigest().catch((error) => console.error('Daily digest failed:', error.message));
      }

      const runStatus = connectionErrors.length
        ? (accountsCount > 0 ? 'partial' : 'error') : 'success';
      const errorMessage = connectionErrors.length
        ? connectionErrors.map((item) => `${item.name}: ${item.error}`).join(' | ').slice(0, 500) : null;
      await pool.query(
        `UPDATE sync_runs SET finished_at=NOW(), status=$2, accounts_count=$3,
         inserted_count=$4, updated_count=$5, error_message=$6 WHERE id=$1`,
        [runId, runStatus, accountsCount, insertedCount, updatedCount, errorMessage],
      );
      return { accountsCount, insertedCount, updatedCount, agentClassified,
        connectionErrors, status: runStatus, startDate: SYNC_START_DATE };
    } catch (error) {
      await pool.query(
        `UPDATE sync_runs SET finished_at=NOW(), status='error', accounts_count=$2,
         inserted_count=$3, updated_count=$4, error_message=$5 WHERE id=$1`,
        [runId, accountsCount, insertedCount, updatedCount, String(error.message).slice(0, 500)],
      );
      throw error;
    }
  })().finally(() => {
    syncPromise = null;
  });
  return syncPromise;
}

function dateParam(value, fallback) {
  if (!value) return fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const error = new Error('La fecha debe usar el formato YYYY-MM-DD.');
    error.statusCode = 400;
    throw error;
  }
  return value;
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8_000_000) {
      const error = new Error('La solicitud es demasiado grande.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    const error = new Error('JSON inválido.');
    error.statusCode = 400;
    throw error;
  }
}

async function summaryApi(url, res) {
  const today = todayInTimezone();
  const requestedFrom = dateParam(url.searchParams.get('from'), SYNC_START_DATE);
  const from = requestedFrom < SYNC_START_DATE ? SYNC_START_DATE : requestedFrom;
  const to = dateParam(url.searchParams.get('to'), today);
  const view = ['current', 'last', '3months', 'all', 'custom'].includes(url.searchParams.get('view'))
    ? url.searchParams.get('view') : 'all';
  const [observedSalaryDates, plan] = await Promise.all([
    getObservedSalaryDates(), getFinancialPlan(),
  ]);
  const rangeHolidays = holidayDatesForMonths(shiftMonth(from.slice(0, 7), -1), to.slice(0, 7));
  const firstFinancialMonth = currentCycleForRule(
    from, rangeHolidays, observedSalaryDates, plan.paydayRule,
  ).month;
  const lastFinancialMonth = currentCycleForRule(
    to, rangeHolidays, observedSalaryDates, plan.paydayRule,
  ).month;
  const monthlyCycles = financialCycles(
    firstFinancialMonth, lastFinancialMonth, observedSalaryDates, plan.paydayRule,
  );
  const monthlyCycleCte = cyclesCte(monthlyCycles);
  const monthlyFromParam = monthlyCycleCte.values.length + 1;
  const monthlyToParam = monthlyCycleCte.values.length + 2;
  const nightlifeMinMonth = shiftMonth(lastFinancialMonth, -5);
  const nightlifeFirstMonth = firstFinancialMonth < nightlifeMinMonth ? firstFinancialMonth : nightlifeMinMonth;
  const nightlifeCycles = financialCycles(
    nightlifeFirstMonth, lastFinancialMonth, observedSalaryDates, plan.paydayRule,
  );
  const nightlifeCycleCte = cyclesCte(nightlifeCycles);
  const nlAlcoholParam = nightlifeCycleCte.values.length + 1;
  const nlFiestaParam = nightlifeCycleCte.values.length + 2;
  const nlAllParam = nightlifeCycleCte.values.length + 3;
  const nlStartParam = nightlifeCycleCte.values.length + 4;
  const nlToParam = nightlifeCycleCte.values.length + 5;
  const [totals, categories, subcategories, monthly, allTimeTotals, coverage, topLeakMerchants, savingsFlow,
    primaryBalance, nightlifePeriod, nightlifeAllTime, nightlifeMonthly, nightlifeMerchants,
    nightlifeLast, goalsRows] = await Promise.all([
    pool.query(
      `WITH card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT COUNT(*)::int AS movement_count,
        COALESCE(SUM(CASE WHEN m.amount > 0 AND a.purpose NOT IN ('savings','savings_transport','excluded') AND m.category NOT IN ('Reembolso','Ahorro','Transferencia entre cuentas propias') THEN m.amount ELSE 0 END), 0)::float8 AS income,
        COALESCE(ABS(SUM(CASE WHEN m.amount < 0
          AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
            'Pago tarjeta de crédito','Pago de deuda')
          THEN m.amount ELSE 0 END)), 0)::float8 AS expenses,
        (COALESCE(SUM(CASE WHEN m.amount > 0 AND a.purpose NOT IN ('savings','savings_transport','excluded') AND m.category NOT IN ('Reembolso','Ahorro','Transferencia entre cuentas propias') THEN m.amount ELSE 0 END),0)
          - COALESCE(ABS(SUM(CASE WHEN m.amount < 0
            AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
              'Pago tarjeta de crédito','Pago de deuda')
            THEN m.amount ELSE 0 END)),0))::float8 AS net,
        COALESCE(SUM(CASE WHEN m.category='Sueldo' THEN m.amount ELSE 0 END), 0)::float8 AS salary
       FROM movements m JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
       WHERE m.post_date::date BETWEEN $1 AND $2 AND a.purpose<>'excluded'`,
      [from, to],
    ),
    pool.query(
      `WITH card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT m.category, ABS(SUM(m.amount))::float8 AS total, COUNT(*)::int AS count
       FROM movements m JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
       WHERE m.amount < 0 AND m.post_date::date BETWEEN $1 AND $2 AND a.purpose<>'excluded'
         AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
           'Pago tarjeta de crédito','Pago de deuda')
       GROUP BY m.category ORDER BY total DESC`,
      [from, to],
    ),
    pool.query(
      `SELECT m.category, m.subcategory, ABS(SUM(m.amount))::float8 AS total, COUNT(*)::int AS count
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND m.post_date::date BETWEEN $1 AND $2 AND a.purpose<>'excluded'
         AND m.subcategory IS NOT NULL AND m.subcategory <> ''
         AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
           'Pago tarjeta de crédito','Pago de deuda')
       GROUP BY m.category, m.subcategory
       ORDER BY m.category, total DESC`,
      [from, to],
    ),
    pool.query(
      `WITH ${monthlyCycleCte.sql}, card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT c.month,
        SUM(CASE WHEN m.amount > 0 AND a.purpose NOT IN ('savings','savings_transport','excluded') AND m.category NOT IN ('Reembolso','Ahorro','Transferencia entre cuentas propias') THEN m.amount ELSE 0 END)::float8 AS income,
        ABS(SUM(CASE WHEN m.amount < 0
          AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
            'Pago tarjeta de crédito','Pago de deuda')
          THEN m.amount ELSE 0 END))::float8 AS expenses,
        (SUM(CASE WHEN m.amount>0 AND a.purpose NOT IN ('savings','savings_transport','excluded') AND m.category NOT IN ('Reembolso','Ahorro','Transferencia entre cuentas propias') THEN m.amount ELSE 0 END)
          - ABS(SUM(CASE WHEN m.amount<0
            AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
              'Pago tarjeta de crédito','Pago de deuda')
            THEN m.amount ELSE 0 END)))::float8 AS net,
        COUNT(*)::int AS movement_count
       FROM cycles c
       JOIN movements m ON m.post_date::date >= c.start_date AND m.post_date::date < c.next_start
       JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
       WHERE m.post_date::date BETWEEN $${monthlyFromParam}::date AND $${monthlyToParam}::date
         AND a.purpose<>'excluded'
       GROUP BY c.month ORDER BY c.month`,
      [...monthlyCycleCte.values, from, to],
    ),
    pool.query(
      `WITH card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT
        (COALESCE(SUM(CASE WHEN m.amount > 0 AND a.purpose NOT IN ('savings','savings_transport','excluded') AND m.category NOT IN ('Reembolso','Ahorro','Transferencia entre cuentas propias') THEN m.amount ELSE 0 END),0)
          - COALESCE(ABS(SUM(CASE WHEN m.amount < 0
            AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
              'Pago tarjeta de crédito','Pago de deuda')
            THEN m.amount ELSE 0 END)),0))::float8 AS all_time_net
       FROM movements m JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
       WHERE m.post_date::date >= $1::date AND a.purpose<>'excluded'`,
      [SYNC_START_DATE],
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_expenses,
        COUNT(*) FILTER (WHERE category <> 'Sin clasificar' AND needs_review = FALSE)::int AS categorized_expenses,
        COUNT(*) FILTER (WHERE category = 'Sin clasificar' OR needs_review = TRUE)::int AS pending_expenses,
        COALESCE(ROUND((COUNT(*) FILTER (WHERE category <> 'Sin clasificar' AND needs_review = FALSE)::numeric / NULLIF(COUNT(*), 0)::numeric) * 100, 1), 0)::float8 AS tracking_coverage_pct
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND m.category NOT IN ('Gasto Compartido','Ahorro',
         'Transferencia entre cuentas propias','Pago tarjeta de crédito','Pago de deuda')
         AND a.purpose<>'excluded' AND m.post_date::date BETWEEN $1 AND $2`,
      [from, to],
    ),
    pool.query(
      `SELECT COALESCE(NULLIF(merchant_name, ''), description, 'Sin especificar') AS name,
        m.category,
        ABS(SUM(m.amount))::float8 AS total,
        COUNT(*)::int AS count
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND m.post_date::date BETWEEN $1 AND $2
         AND a.purpose<>'excluded'
         AND (m.category IN ('Comida y delivery', 'Alcohol', 'Fiesta', 'Entretención', 'Compras y Tiendas', 'Suscripciones', 'Sin clasificar') OR m.needs_review = TRUE)
       GROUP BY 1, m.category ORDER BY total DESC LIMIT 6`,
      [from, to],
    ),
    pool.query(
      `SELECT
        COALESCE(SUM(CASE WHEN m.amount>0 THEN m.amount ELSE 0 END),0)::float8 AS deposits,
        COALESCE(ABS(SUM(CASE WHEN m.amount<0 THEN m.amount ELSE 0 END)),0)::float8 AS outflows
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE a.purpose IN ('savings','savings_transport') AND m.post_date::date BETWEEN $1 AND $2`,
      [from, to],
    ),
    pool.query(
      `SELECT a.id, a.available_balance::float8, a.number_last4, a.currency,
        a.refreshed_at, c.institution_id FROM accounts a
       LEFT JOIN fintoc_connections c ON c.id=a.connection_id
       WHERE a.purpose='primary' AND a.currency='CLP' AND a.removed_from_link=FALSE`,
    ),
    pool.query(
      `SELECT
        COALESCE(ABS(SUM(CASE WHEN m.category = ANY($3::text[]) THEN m.amount ELSE 0 END)), 0)::float8 AS alcohol_total,
        COUNT(*) FILTER (WHERE m.category = ANY($3::text[]))::int AS alcohol_count,
        COALESCE(ABS(SUM(CASE WHEN m.category = ANY($4::text[]) THEN m.amount ELSE 0 END)), 0)::float8 AS fiesta_total,
        COUNT(*) FILTER (WHERE m.category = ANY($4::text[]))::int AS fiesta_count
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND m.post_date::date BETWEEN $1 AND $2
         AND a.purpose<>'excluded'
         AND m.category = ANY($5::text[])`,
      [from, to, ALCOHOL_CATEGORIES, FIESTA_CATEGORIES, NIGHTLIFE_CATEGORIES],
    ),
    pool.query(
      `SELECT
        COALESCE(ABS(SUM(CASE WHEN m.category = ANY($2::text[]) THEN m.amount ELSE 0 END)), 0)::float8 AS alcohol_total,
        COUNT(*) FILTER (WHERE m.category = ANY($2::text[]))::int AS alcohol_count,
        COALESCE(ABS(SUM(CASE WHEN m.category = ANY($3::text[]) THEN m.amount ELSE 0 END)), 0)::float8 AS fiesta_total,
        COUNT(*) FILTER (WHERE m.category = ANY($3::text[]))::int AS fiesta_count
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND m.post_date::date >= $1::date
         AND a.purpose<>'excluded'
         AND m.category = ANY($4::text[])`,
      [SYNC_START_DATE, ALCOHOL_CATEGORIES, FIESTA_CATEGORIES, NIGHTLIFE_CATEGORIES],
    ),
    pool.query(
      `WITH ${nightlifeCycleCte.sql}
       SELECT c.month,
        COALESCE(ABS(SUM(CASE WHEN m.category = ANY($${nlAlcoholParam}::text[]) THEN m.amount ELSE 0 END)), 0)::float8 AS alcohol,
        COALESCE(ABS(SUM(CASE WHEN m.category = ANY($${nlFiestaParam}::text[]) THEN m.amount ELSE 0 END)), 0)::float8 AS fiesta,
        COALESCE(ABS(SUM(m.amount)), 0)::float8 AS total,
        COUNT(m.id)::int AS count
       FROM cycles c
       LEFT JOIN movements m
         ON m.post_date::date >= c.start_date
        AND m.post_date::date < c.next_start
        AND m.post_date::date >= $${nlStartParam}::date
        AND m.post_date::date <= $${nlToParam}::date
        AND m.amount < 0
        AND m.category = ANY($${nlAllParam}::text[])
        AND EXISTS (SELECT 1 FROM accounts a WHERE a.id = m.account_id AND a.purpose <> 'excluded')
       GROUP BY c.month
       ORDER BY c.month`,
      [...nightlifeCycleCte.values, ALCOHOL_CATEGORIES, FIESTA_CATEGORIES, NIGHTLIFE_CATEGORIES, SYNC_START_DATE, to],
    ),
    pool.query(
      `SELECT COALESCE(NULLIF(m.merchant_name, ''), m.description, 'Sin especificar') AS name,
        CASE WHEN m.category = ANY($3::text[]) THEN 'Alcohol' ELSE 'Fiesta' END AS bucket,
        m.category,
        m.subcategory,
        ABS(SUM(m.amount))::float8 AS total,
        COUNT(*)::int AS count
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND m.post_date::date BETWEEN $1 AND $2
         AND a.purpose<>'excluded'
         AND m.category = ANY($4::text[])
       GROUP BY 1, 2, m.category, m.subcategory
       ORDER BY total DESC
       LIMIT 6`,
      [from, to, ALCOHOL_CATEGORIES, NIGHTLIFE_CATEGORIES],
    ),
    pool.query(
      `SELECT TO_CHAR(MAX(m.post_date::date), 'YYYY-MM-DD') AS last_date
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount < 0 AND a.purpose<>'excluded'
         AND m.category = ANY($1::text[])`,
      [NIGHTLIFE_CATEGORIES],
    ),
    pool.query(
      `SELECT id, name, horizon, target_amount::float8, current_amount::float8,
         monthly_contribution::float8, notes, sort_order, updated_at
       FROM savings_goals
       ORDER BY sort_order ASC, id ASC`,
    ),
  ]);

  const coverageData = coverage.rows[0] || {
    total_expenses: 0, categorized_expenses: 0, pending_expenses: 0, tracking_coverage_pct: 0,
  };

  const monthsCount = view === 'current' || view === 'last' || view === 'custom'
    ? 1
    : view === '3months' ? 3 : Math.max(1, monthly.rows.length);
  const totalInc = totals.rows[0]?.income || 0;
  const totalExp = totals.rows[0]?.expenses || 0;
  const totalNetVal = totals.rows[0]?.net || 0;

  const monthlyAvg = {
    income: Math.round(totalInc / monthsCount),
    expenses: Math.round(totalExp / monthsCount),
    net: Math.round(totalNetVal / monthsCount),
    monthsCount,
  };
  const deposits = Number(savingsFlow.rows[0]?.deposits || 0);
  const savingsOutflows = Number(savingsFlow.rows[0]?.outflows || 0);
  const savedThisCycle = Math.max(deposits - savingsOutflows, 0);
  const availableToSave = Math.max(Number(totals.rows[0]?.net || 0) - savedThisCycle, 0);

  const budget = await buildBudgetStatus(
    plan.lifestyleBudget, to, observedSalaryDates, plan.paydayRule,
  );
  const primaryAvailableBalance = Math.round(overlayLocalBalances(
    primaryBalance.rows, await latestLocalBankSnapshot(),
  ).reduce((sum, account) => sum + Number(account.available_balance || 0), 0));
  const reservedForLiving = Math.max(Math.round(Number(budget?.remaining || 0)), 0);
  const availableFromCash = cashAvailableToSave(primaryAvailableBalance, reservedForLiving);

  const nlPeriodRow = nightlifePeriod.rows[0] || {
    alcohol_total: 0, alcohol_count: 0, fiesta_total: 0, fiesta_count: 0,
  };
  const nlAllRow = nightlifeAllTime.rows[0] || {
    alcohol_total: 0, alcohol_count: 0, fiesta_total: 0, fiesta_count: 0,
  };
  const nlAlcohol = Number(nlPeriodRow.alcohol_total || 0);
  const nlFiesta = Number(nlPeriodRow.fiesta_total || 0);
  const nlCombined = nlAlcohol + nlFiesta;
  const nlMonthlyRows = nightlifeMonthly.rows.map((row) => ({
    month: row.month,
    alcohol: Number(row.alcohol || 0),
    fiesta: Number(row.fiesta || 0),
    total: Number(row.total || 0),
    count: Number(row.count || 0),
  }));
  const nlWorst = nlMonthlyRows.reduce(
    (best, row) => (row.total > (best?.total || 0) ? row : best),
    null,
  );
  const nlLastDate = nightlifeLast.rows[0]?.last_date || null;
  const nlDaysSinceLast = nlLastDate ? Math.max(daysBetween(nlLastDate, today), 0) : null;
  const nightlife = {
    alcoholTotal: nlAlcohol,
    alcoholCount: Number(nlPeriodRow.alcohol_count || 0),
    fiestaTotal: nlFiesta,
    fiestaCount: Number(nlPeriodRow.fiesta_count || 0),
    combinedTotal: nlCombined,
    combinedCount: Number(nlPeriodRow.alcohol_count || 0) + Number(nlPeriodRow.fiesta_count || 0),
    pctOfExpenses: totalExp > 0 ? Math.round((nlCombined / totalExp) * 1000) / 10 : 0,
    pctOfIncome: totalInc > 0 ? Math.round((nlCombined / totalInc) * 1000) / 10 : 0,
    lastDate: nlLastDate,
    daysSinceLast: nlDaysSinceLast,
    allTime: {
      alcohol: Number(nlAllRow.alcohol_total || 0),
      fiesta: Number(nlAllRow.fiesta_total || 0),
      total: Number(nlAllRow.alcohol_total || 0) + Number(nlAllRow.fiesta_total || 0),
      count: Number(nlAllRow.alcohol_count || 0) + Number(nlAllRow.fiesta_count || 0),
    },
    worstMonth: nlWorst,
    monthly: nlMonthlyRows,
    topMerchants: nightlifeMerchants.rows,
  };
  const goals = goalsRows.rows.map((row) => {
    const target = Number(row.target_amount || 0);
    const current = Number(row.current_amount || 0);
    const monthlyContrib = Number(row.monthly_contribution || 0);
    const remaining = Math.max(target - current, 0);
    const progressPct = target > 0 ? Math.min(Math.round((current / target) * 1000) / 10, 100) : 0;
    const monthsLeft = remaining === 0 ? 0 : (monthlyContrib > 0 ? Math.ceil(remaining / monthlyContrib) : null);
    return {
      id: row.id,
      name: row.name,
      horizon: row.horizon,
      targetAmount: target,
      currentAmount: current,
      monthlyContribution: monthlyContrib,
      remaining,
      progressPct,
      monthsLeft,
      notes: row.notes || '',
      updatedAt: row.updated_at,
    };
  });

  sendJson(res, 200, {
    from,
    to,
    analysisStartDate: SYNC_START_DATE,
    view,
    totals: totals.rows[0],
    monthlyAvg,
    allTimeTotals: allTimeTotals.rows[0],
    categories: categories.rows,
    subcategories: subcategories.rows,
    monthly: monthly.rows,
    coverage: coverageData,
    topLeakMerchants: topLeakMerchants.rows,
    nightlife,
    goals,
    savings: {
      deposits,
      outflows: savingsOutflows,
      savedThisCycle,
      availableToSave,
      cashAvailableToSave: availableFromCash,
      primaryAvailableBalance,
      reservedForLiving,
    },
    budget,
  });
}

async function buildBudgetStatus(lifestyleBudget, asOf, observedSalaryDates = [],
  paydayRule = 'third_last_business_day') {
  if (!lifestyleBudget || lifestyleBudget <= 0) return null;
  const calendar = salaryCalendarForRule(asOf, observedSalaryDates, paydayRule).current;
  const cycleStart = calendar.start < SYNC_START_DATE ? SYNC_START_DATE : calendar.start;
  const spentResult = await pool.query(
    `WITH card_start AS (
       SELECT MIN(m2.post_date) AS started_at FROM movements m2
       JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
     )
     SELECT COALESCE(ABS(SUM(m.amount)),0)::float8 AS spent
     FROM movements m JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
     WHERE m.amount<0 AND m.post_date::date BETWEEN $1::date AND $2::date
       AND a.purpose<>'excluded'
       AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
         'Aporte familiar','Servicios','Suscripciones','Vivienda','Pago tarjeta de crédito',
         'Pago de deuda')`,
    [cycleStart, asOf],
  );
  const spent = Number(spentResult.rows[0].spent || 0);
  const cycleLengthDays = calendar.cycleLengthDays;
  const dayOfCycle = calendar.dayOfCycle;
  return {
    ...budgetPace(lifestyleBudget, spent, dayOfCycle, cycleLengthDays),
    cycleStart,
    cycleEnd: calendar.end,
    financialMonth: calendar.month,
    nextPayDate: calendar.nextPayDate,
    nextPayDateSource: calendar.nextPayDateSource,
  };
}

// Categorías de compromiso mensual estable; el resto de los gastos es variable.
const FIXED_EXPENSE_CATEGORIES = ['Aporte familiar', 'Servicios', 'Suscripciones', 'Vivienda'];
// Salidas que son patrimonio, no consumo: se muestran como fila propia del flujo.
const INVESTMENT_CATEGORIES = ['Inversiones'];
// Separación de alcohol y fiesta (incluye etiquetas históricas equivalentes).
const ALCOHOL_CATEGORIES = ['Alcohol'];
const FIESTA_CATEGORIES = ['Fiesta', 'Carrete', 'Disco', 'Guardarropia', 'Guardarropía', 'After Office'];
const NIGHTLIFE_CATEGORIES = [...ALCOHOL_CATEGORIES, ...FIESTA_CATEGORIES];

async function cashflowApi(url, res) {
  const monthsBack = Math.min(Math.max(Number(url.searchParams.get('months')) || 6, 1), 24);
  const futureMonths = Math.min(Math.max(Number(url.searchParams.get('future')) || 6, 0), 12);
  const today = todayInTimezone();
  const [observedSalaryDates, financialPlan] = await Promise.all([
    getObservedSalaryDates(), getFinancialPlan(),
  ]);
  const currentSalaryCalendar = salaryCalendarForRule(
    today, observedSalaryDates, financialPlan.paydayRule,
  );
  const currentMonth = currentSalaryCalendar.current.month;
  const requestedFromMonth = shiftMonth(currentMonth, -(monthsBack - 1));
  const analysisHolidays = holidayDatesForMonths(shiftMonth(SYNC_START_DATE.slice(0, 7), -1), currentMonth);
  const analysisStartMonth = currentCycleForRule(
    SYNC_START_DATE, analysisHolidays, observedSalaryDates, financialPlan.paydayRule,
  ).month;
  const fromMonth = requestedFromMonth < analysisStartMonth ? analysisStartMonth : requestedFromMonth;
  const [currentYear, currentMonthNumber] = currentMonth.split('-').map(Number);
  const [fromYear, fromMonthNumber] = fromMonth.split('-').map(Number);
  const historicalMonths = ((currentYear - fromYear) * 12) + currentMonthNumber - fromMonthNumber + 1;
  const lastMonth = shiftMonth(currentMonth, futureMonths);
  const cycles = financialCycles(
    fromMonth, lastMonth, observedSalaryDates, financialPlan.paydayRule,
  );
  const cycleByMonth = new Map(cycles.map((cycle) => [cycle.month, cycle]));
  const cycleCte = cyclesCte(cycles);
  const analysisStartParam = cycleCte.values.length + 1;
  const planUntilMonth = shiftMonth(lastMonth, 1);

  const [incomeRows, expenseRows, savingsRows, planRows, savingsBalance] = await Promise.all([
    pool.query(
      `WITH ${cycleCte.sql}
       SELECT c.month,
         COALESCE(SUM(CASE WHEN a.purpose NOT IN ('savings','savings_transport','excluded')
           AND m.category NOT IN ('Reembolso','Ahorro','Transferencia entre cuentas propias')
           THEN m.amount ELSE 0 END),0)::float8 AS income,
         COALESCE(SUM(CASE WHEN m.category='Sueldo' THEN m.amount ELSE 0 END),0)::float8 AS salary
       FROM cycles c
       JOIN movements m ON m.post_date::date >= c.start_date AND m.post_date::date < c.next_start
       JOIN accounts a ON a.id=m.account_id
       WHERE m.amount>0 AND m.post_date::date >= $${analysisStartParam}::date
       GROUP BY c.month`,
      [...cycleCte.values, SYNC_START_DATE],
    ),
    pool.query(
      `WITH ${cycleCte.sql}
       SELECT c.month,
         m.category, ABS(SUM(m.amount))::float8 AS total
       FROM cycles c
       JOIN movements m ON m.post_date::date >= c.start_date AND m.post_date::date < c.next_start
       JOIN accounts a ON a.id=m.account_id
       WHERE m.amount<0 AND m.post_date::date >= $${analysisStartParam}::date
         AND a.purpose<>'excluded'
         AND a.type<>'credit_card'
         AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias')
       GROUP BY c.month, m.category`,
      [...cycleCte.values, SYNC_START_DATE],
    ),
    pool.query(
      `WITH ${cycleCte.sql}
       SELECT c.month,
         COALESCE(SUM(CASE WHEN m.amount>0 THEN m.amount ELSE 0 END),0)::float8 AS deposits,
         COALESCE(ABS(SUM(CASE WHEN m.amount<0 AND m.category IN ('Ahorro','Transferencia entre cuentas propias')
           THEN m.amount ELSE 0 END)),0)::float8 AS withdrawals
       FROM cycles c
       JOIN movements m ON m.post_date::date >= c.start_date AND m.post_date::date < c.next_start
       JOIN accounts a ON a.id=m.account_id
       WHERE a.purpose IN ('savings','savings_transport')
         AND m.post_date::date >= $${analysisStartParam}::date
       GROUP BY c.month`,
      [...cycleCte.values, SYNC_START_DATE],
    ),
    pool.query(
      `SELECT TO_CHAR(month,'YYYY-MM') AS month, expected_salary::float8, other_income::float8,
        fixed_commitments::float8, variable_budget::float8, card_payment::float8,
        savings_target::float8, planned_purchases::float8, purchase_notes
       FROM monthly_cashflow_plans WHERE month >= $1::date AND month < $2::date`,
      [`${fromMonth}-01`, `${planUntilMonth}-01`],
    ),
    pool.query(
      `SELECT COALESCE(SUM(current_balance),0)::float8 AS balance
       FROM accounts WHERE purpose IN ('savings','savings_transport') AND removed_from_link=FALSE`,
    ),
  ]);

  const incomeByMonth = new Map(incomeRows.rows.map((row) => [row.month, row]));
  const savingsByMonth = new Map(savingsRows.rows.map((row) => [row.month, row]));
  const expensesByMonth = new Map();
  for (const row of expenseRows.rows) {
    if (!expensesByMonth.has(row.month)) expensesByMonth.set(row.month, []);
    expensesByMonth.get(row.month).push(row);
  }
  const plansByMonth = new Map(planRows.rows.map((row) => [row.month, row]));

  const completedMonths = [];
  for (let offset = Math.min(historicalMonths - 1, 12); offset >= 1; offset -= 1) {
    const month = shiftMonth(currentMonth, -offset);
    const categories = expensesByMonth.get(month) || [];
    const fixed = categories.filter((row) => FIXED_EXPENSE_CATEGORIES.includes(row.category));
    const card = categories.filter((row) =>
      ['Pago tarjeta de crédito', 'Pago de deuda'].includes(row.category));
    const variable = categories.filter((row) => !FIXED_EXPENSE_CATEGORIES.includes(row.category)
      && !INVESTMENT_CATEGORIES.includes(row.category)
      && !['Pago tarjeta de crédito', 'Pago de deuda'].includes(row.category));
    const sum = (rows) => rows.reduce((total, row) => total + Number(row.total || 0), 0);
    completedMonths.push({ fixed: sum(fixed), variable: sum(variable), card: sum(card) });
  }
  const recent = completedMonths.slice(-3);
  const average = (key) => recent.length
    ? Math.round(recent.reduce((total, month) => total + month[key], 0) / recent.length) : 0;
  const suggested = {
    expectedSalary: Math.round(Number(financialPlan.expectedSalary) || 0),
    fixedCommitments: average('fixed'),
    variableBudget: Math.round(Number(financialPlan.lifestyleBudget) || average('variable')),
    cardPayment: average('card'),
  };
  suggested.savingsTarget = Math.round(suggested.expectedSalary
    * (Math.min(Math.max(Number(financialPlan.targetPercent) || 25, 0), 90) / 100));

  const months = [];
  for (let offset = 0; offset < historicalMonths + futureMonths; offset += 1) {
    const month = shiftMonth(fromMonth, offset);
    const monthCycle = cycleByMonth.get(month);
    const categories = expensesByMonth.get(month) || [];
    const fixedItems = categories.filter((row) => FIXED_EXPENSE_CATEGORIES.includes(row.category));
    const investmentItems = categories.filter((row) => INVESTMENT_CATEGORIES.includes(row.category));
    const cardItems = categories.filter((row) =>
      ['Pago tarjeta de crédito', 'Pago de deuda'].includes(row.category));
    const variableItems = categories.filter(
      (row) => !FIXED_EXPENSE_CATEGORIES.includes(row.category)
        && !INVESTMENT_CATEGORIES.includes(row.category)
        && !['Pago tarjeta de crédito', 'Pago de deuda'].includes(row.category),
    );
    const sum = (rows) => Math.round(rows.reduce((acc, row) => acc + Number(row.total), 0));
    const savingsFlow = savingsByMonth.get(month);
    const bankSavings = Math.round(Number(savingsFlow?.deposits || 0) - Number(savingsFlow?.withdrawals || 0));
    const investments = sum(investmentItems);
    const incomeRow = incomeByMonth.get(month);
    const income = Math.round(Number(incomeRow?.income || 0));
    const fixed = sum(fixedItems);
    const variable = sum(variableItems);
    const cardPayment = sum(cardItems);
    const isPlanningMonth = month >= currentMonth;
    const savedPlan = plansByMonth.get(month);
    const plan = savedPlan ? {
      expectedSalary: Math.round(Number(savedPlan.expected_salary)),
      otherIncome: Math.round(Number(savedPlan.other_income)),
      fixedCommitments: Math.round(Number(savedPlan.fixed_commitments)),
      variableBudget: Math.round(Number(savedPlan.variable_budget)),
      cardPayment: Math.round(Number(savedPlan.card_payment)),
      savingsTarget: Math.round(Number(savedPlan.savings_target)),
      plannedPurchases: Math.round(Number(savedPlan.planned_purchases)),
      purchaseNotes: savedPlan.purchase_notes || '',
      source: 'manual',
    } : {
      expectedSalary: isPlanningMonth ? suggested.expectedSalary : 0,
      otherIncome: 0,
      fixedCommitments: isPlanningMonth ? suggested.fixedCommitments : 0,
      variableBudget: isPlanningMonth ? suggested.variableBudget : 0,
      cardPayment: isPlanningMonth ? suggested.cardPayment : 0,
      savingsTarget: isPlanningMonth ? suggested.savingsTarget : 0,
      plannedPurchases: 0,
      purchaseNotes: '',
      source: isPlanningMonth ? 'suggested' : 'none',
    };
    Object.assign(plan, planTotals(plan));
    months.push({
      month,
      cycleStart: monthCycle?.start || null,
      cycleEnd: monthCycle?.end || null,
      income,
      salary: Math.round(Number(incomeRow?.salary || 0)),
      fixed: { total: fixed, items: fixedItems.sort((a, b) => b.total - a.total) },
      cardPayment,
      variable: {
        total: variable,
        items: variableItems.sort((a, b) => b.total - a.total).slice(0, 8),
      },
      savings: { total: bankSavings + investments, bank: bankSavings, investments },
      result: income - fixed - variable - cardPayment - (bankSavings + investments),
      plan,
      isFuture: month > currentMonth,
      isPartial: month === currentMonth,
    });
  }

  const focus = months.find((month) => month.month === currentMonth) || months.at(-1);

  sendJson(res, 200, {
    months,
    fixedCategories: FIXED_EXPENSE_CATEGORIES,
    analysisStartDate: SYNC_START_DATE,
    partialMonth: currentMonth,
    currentMonth,
    salaryCalendar: currentSalaryCalendar,
    cycleRule: financialPlan.paydayRule === 'calendar_month'
      ? 'Mes calendario, desde el día 1.'
      : 'Antepenúltimo día hábil de Chile; el abono observado tiene prioridad.',
    savingsBalance: Math.round(Number(savingsBalance.rows[0].balance || 0)),
    suggested,
    focus: focus ? {
      month: focus.month,
      expectedIncome: focus.plan.income,
      plannedOutflow: focus.plan.outflow,
      plannedResult: focus.plan.result,
      actualResult: focus.result,
      remainingToSpend: Math.max(focus.plan.variableBudget - focus.variable.total, 0),
      savingsTarget: focus.plan.savingsTarget,
    } : null,
  });
}

async function saveCashflowPlanApi(req, res) {
  const body = await readJson(req);
  const month = String(body.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) {
    const error = new Error('Selecciona un mes válido.');
    error.statusCode = 400;
    throw error;
  }
  const fields = ['expectedSalary', 'otherIncome', 'fixedCommitments', 'variableBudget',
    'cardPayment', 'savingsTarget', 'plannedPurchases'];
  const values = {};
  for (const field of fields) {
    const value = Math.round(Number(body[field]) || 0);
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000_000) {
      const error = new Error('Hay un monto inválido en el plan mensual.');
      error.statusCode = 400;
      throw error;
    }
    values[field] = value;
  }
  const purchaseNotes = String(body.purchaseNotes || '').trim().slice(0, 500) || null;
  const repeatMonths = body.repeatBase ? 12 : 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let offset = 0; offset <= repeatMonths; offset += 1) {
      const targetMonth = shiftMonth(month, offset);
      const oneTime = offset === 0;
      await client.query(
        `INSERT INTO monthly_cashflow_plans (
           month, expected_salary, other_income, fixed_commitments, variable_budget,
           card_payment, savings_target, planned_purchases, purchase_notes, updated_at
         ) VALUES ($1::date,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
         ON CONFLICT (month) DO UPDATE SET expected_salary=EXCLUDED.expected_salary,
           other_income=EXCLUDED.other_income, fixed_commitments=EXCLUDED.fixed_commitments,
           variable_budget=EXCLUDED.variable_budget, card_payment=EXCLUDED.card_payment,
           savings_target=EXCLUDED.savings_target, planned_purchases=EXCLUDED.planned_purchases,
           purchase_notes=EXCLUDED.purchase_notes, updated_at=NOW()`,
        [`${targetMonth}-01`, values.expectedSalary, oneTime ? values.otherIncome : 0,
          values.fixedCommitments, values.variableBudget, oneTime ? values.cardPayment : 0,
          values.savingsTarget, oneTime ? values.plannedPurchases : 0, oneTime ? purchaseNotes : null],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  sendJson(res, 200, { ok: true, month, repeated: repeatMonths });
}

async function planData() {
  const today = todayInTimezone();
  const [observedSalaryDates, plan] = await Promise.all([
    getObservedSalaryDates(), getFinancialPlan(),
  ]);
  const currentMonth = salaryCalendarForRule(
    today, observedSalaryDates, plan.paydayRule,
  ).current.month;
  const completedCycles = financialCycles(
    shiftMonth(currentMonth, -3), shiftMonth(currentMonth, -1), observedSalaryDates, plan.paydayRule,
  );
  const completedCycleCte = cyclesCte(completedCycles);
  const analysisStartParam = completedCycleCte.values.length + 1;
  const history = await pool.query(
      `WITH ${completedCycleCte.sql}, card_start AS (
         SELECT MIN(m2.post_date) AS started_at FROM movements m2
         JOIN accounts a2 ON a2.id=m2.account_id WHERE a2.type='credit_card'
       )
       SELECT COALESCE(AVG(expenses),0)::float8 AS average_expenses,
        COUNT(*)::int AS months_analyzed
       FROM (
         SELECT c.month,
           ABS(SUM(CASE WHEN m.amount < 0
             AND m.category NOT IN ('Gasto Compartido','Ahorro','Transferencia entre cuentas propias',
               'Pago tarjeta de crédito','Pago de deuda')
             THEN m.amount ELSE 0 END)) AS expenses
         FROM cycles c
         JOIN movements m ON m.post_date::date >= c.start_date AND m.post_date::date < c.next_start
         JOIN accounts a ON a.id=m.account_id CROSS JOIN card_start
         WHERE m.post_date::date >= $${analysisStartParam}::date AND a.purpose<>'excluded'
         GROUP BY c.month
       ) recent_months`,
      [...completedCycleCte.values, SYNC_START_DATE],
    );
  const expectedSalary = Math.max(Number(plan.expectedSalary) || 0, 0);
  const targetPercent = Math.min(Math.max(Number(plan.targetPercent) || 25, 1), 90);
  const housing = plan.housing || 'padres';
  const vehicle = plan.vehicle || 'transporte';
  const dependents = plan.dependents || 'sin_cargas';

  // Estimación de costo fijo base según respuestas del cuestionario
  let baseHousing = housing === 'arriendo' ? 450000 : housing === 'dividendo' ? 550000 : 80000;
  let baseVehicle = vehicle === 'auto' ? 180000 : 45000;
  let baseDependents = dependents === 'mascotas' ? 50000 : dependents === 'familia' ? 250000 : 0;
  let baseFoodAndLiving = housing === 'padres' ? 120000 : 250000;

  const estimatedFixedExpenses = baseHousing + baseVehicle + baseDependents + baseFoodAndLiving
    + plan.healthInsuranceMonthly;
  const averageExpenses = Math.max(Number(history.rows[0].average_expenses) || 0, 0);
  const availableAfterExpenses = Math.max(expectedSalary - averageExpenses, 0);
  const targetAmount = expectedSalary * (targetPercent / 100);
  const savingsCapacity = Number(history.rows[0].months_analyzed) > 0
    ? availableAfterExpenses
    : Math.max(expectedSalary - estimatedFixedExpenses, 0);
  const recommendedSavings = Math.min(targetAmount, savingsCapacity);

  let savingsAdvice = '';
  if (housing === 'padres') {
    savingsAdvice = `Al vivir con tus padres, tu costo fijo base es bajo. Usa tu gasto real para aumentar gradualmente el ahorro desde la meta actual de ${targetPercent}%.`;
  } else if (vehicle === 'auto') {
    savingsAdvice = 'Tener vehículo incrementa tus gastos fijos (combustible, seguro y mantención). Intenta destinar al menos un 20% al ahorro y monitorea gastos en transporte y delivery.';
  } else {
    savingsAdvice = 'Mantén tu gasto fijo controlado y procura ahorrar un mínimo del 25% de tu sueldo mensual.';
  }

  return {
    expectedSalary,
    targetPercent,
    housing,
    vehicle,
    dependents,
    paydayRule: plan.paydayRule,
    lifestyleBudget: plan.lifestyleBudget || 0,
    estimatedFixedExpenses,
    healthInsuranceMonthly: plan.healthInsuranceMonthly,
    averageExpenses,
    availableAfterExpenses,
    recommendedSavings,
    spendingLimit: Math.max(expectedSalary - recommendedSavings, 0),
    monthsAnalyzed: history.rows[0].months_analyzed,
    savingsAdvice,
  };
}

async function goalsApi(res) {
  const result = await pool.query(
    `SELECT id, name, horizon, target_amount::float8, current_amount::float8,
       monthly_contribution::float8, notes, sort_order, updated_at
     FROM savings_goals ORDER BY sort_order ASC, id ASC`,
  );
  sendJson(res, 200, { goals: result.rows });
}

async function saveGoalApi(req, goalId, res) {
  const id = String(goalId || '').trim().slice(0, 60);
  if (!/^[a-z0-9_-]+$/i.test(id)) {
    const error = new Error('Identificador de meta inválido.');
    error.statusCode = 400;
    throw error;
  }
  const body = await readJson(req);
  const name = String(body.name || '').trim().slice(0, 120);
  const horizon = body.horizon === 'long' ? 'long' : 'short';
  const targetAmount = Math.round(Number(body.targetAmount));
  const currentAmount = Math.round(Number(body.currentAmount || 0));
  const monthlyContribution = Math.round(Number(body.monthlyContribution || 0));
  const notes = String(body.notes || '').trim().slice(0, 400);
  if (!name || !Number.isSafeInteger(targetAmount) || targetAmount <= 0 || targetAmount > 10_000_000_000) {
    const error = new Error('Ingresa un nombre y monto objetivo válido.');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isSafeInteger(currentAmount) || currentAmount < 0 || currentAmount > 10_000_000_000) {
    const error = new Error('El saldo acumulado de la meta no es válido.');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isSafeInteger(monthlyContribution) || monthlyContribution < 0 || monthlyContribution > 1_000_000_000) {
    const error = new Error('El aporte mensual estimado no es válido.');
    error.statusCode = 400;
    throw error;
  }
  const sortOrder = horizon === 'short' ? 1 : 2;
  const result = await pool.query(
    `INSERT INTO savings_goals (id, name, horizon, target_amount, current_amount, monthly_contribution, notes, sort_order, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
     ON CONFLICT (id) DO UPDATE SET
       name=EXCLUDED.name,
       horizon=EXCLUDED.horizon,
       target_amount=EXCLUDED.target_amount,
       current_amount=EXCLUDED.current_amount,
       monthly_contribution=EXCLUDED.monthly_contribution,
       notes=EXCLUDED.notes,
       updated_at=NOW()
     RETURNING id, name, horizon, target_amount::float8, current_amount::float8, monthly_contribution::float8, notes, updated_at`,
    [id, name, horizon, targetAmount, currentAmount, monthlyContribution, notes, sortOrder],
  );
  sendJson(res, 200, { ok: true, goal: result.rows[0] });
}

async function planApi(res) {
  sendJson(res, 200, await planData());
}

async function savePlanApi(req, res) {
  const body = await readJson(req);
  const expectedSalary = Number(body.expectedSalary);
  const targetPercent = Number(body.targetPercent);
  const housing = String(body.housing || 'padres');
  const vehicle = String(body.vehicle || 'transporte');
  const dependents = String(body.dependents || 'sin_cargas');
  const paydayRule = body.paydayRule === 'calendar_month'
    ? 'calendar_month' : 'third_last_business_day';

  if (!Number.isFinite(expectedSalary) || expectedSalary <= 0 || expectedSalary > 1_000_000_000) {
    const error = new Error('Ingresa un sueldo líquido válido mayor a cero.');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isFinite(targetPercent) || targetPercent < 1 || targetPercent > 90) {
    const error = new Error('La meta de ahorro debe estar entre 1% y 90%.');
    error.statusCode = 400;
    throw error;
  }
  const lifestyleBudget = Number(body.lifestyleBudget) || 0;
  const healthInsuranceMonthly = body.healthInsuranceMonthly == null
    ? (await getFinancialPlan()).healthInsuranceMonthly : Number(body.healthInsuranceMonthly);
  if (!Number.isSafeInteger(healthInsuranceMonthly) || healthInsuranceMonthly < 0 || healthInsuranceMonthly > 100_000_000) {
    const error = new Error('El costo adicional mensual de Isapre no es válido.');
    error.statusCode = 400;
    throw error;
  }
  if (lifestyleBudget < 0 || lifestyleBudget > 1_000_000_000) {
    const error = new Error('El presupuesto de estilo de vida no es válido.');
    error.statusCode = 400;
    throw error;
  }
  await setFinancialPlan(
    expectedSalary, targetPercent, housing, vehicle, dependents, lifestyleBudget, paydayRule, healthInsuranceMonthly,
  );
  sendJson(res, 200, await planData());
}

function nextDayOfMonth(day) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const candidate = new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
  if (candidate < new Date(year, month, now.getDate())) {
    const nextMonthLastDay = new Date(year, month + 2, 0).getDate();
    return new Date(year, month + 1, Math.min(day, nextMonthLastDay)).toISOString().slice(0, 10);
  }
  return candidate.toISOString().slice(0, 10);
}

async function cardsDashboardApi(res) {
  const today = todayInTimezone();
  // Some banks publish a payment with the next banking day's accounting date.
  // Keep a narrow grace window so a payment made today can reconcile immediately.
  const paymentAccountingCutoff = shiftDate(today, 2);
  const [observedSalaryDates, financialPlan] = await Promise.all([
    getObservedSalaryDates(), getFinancialPlan(),
  ]);
  const currentCycle = salaryCalendarForRule(
    today, observedSalaryDates, financialPlan.paydayRule,
  ).current;
  const [cards, fintocCards, transactions, connectedProducts, cardPayments] = await Promise.all([
    pool.query(
      `SELECT c.id, c.account_id, c.name, c.institution_name, c.last4,
        c.credit_limit::float8, c.closing_day, c.due_day, c.payment_recipient_id,
        c.data_source, c.last_imported_at, c.statement_balance::float8, c.statement_due_date,
        c.statement_date,
        r.name AS payment_recipient_name,
        COALESCE(ABS(SUM(m.amount) FILTER (
          WHERE m.post_date::date BETWEEN $2::date AND $3::date AND m.amount<0)),0)::float8 AS month_spending,
        COUNT(m.id) FILTER (WHERE m.post_date::date BETWEEN $2::date AND $3::date)::int AS month_transactions,
        GREATEST(COALESCE(-SUM(m.amount) FILTER (
          WHERE m.billing_status='billed'),0),0)::float8 AS billed_spending,
        GREATEST(COALESCE(-SUM(m.amount) FILTER (
          WHERE m.billing_status='unbilled'),0),0)::float8 AS unbilled_spending,
        COUNT(m.id) FILTER (WHERE m.billing_status='billed')::int AS billed_transactions,
        COUNT(m.id) FILTER (WHERE m.billing_status='unbilled')::int AS unbilled_transactions,
        COALESCE(ABS(SUM(m.amount) FILTER (
          WHERE m.post_date::date >= $1::date AND m.amount<0)),0)::float8 AS imported_spending,
        (MIN(m.post_date) FILTER (WHERE m.post_date::date >= $1::date))::date AS history_since,
        (MAX(m.post_date) FILTER (WHERE m.post_date::date >= $1::date))::date AS history_until
       FROM credit_cards c
       LEFT JOIN payment_recipients r ON r.id=c.payment_recipient_id
       LEFT JOIN movements m ON m.account_id=c.account_id
       WHERE c.active=TRUE
       GROUP BY c.id, r.name ORDER BY c.created_at`,
      [SYNC_START_DATE, currentCycle.start, today],
    ),
    pool.query(`SELECT COUNT(*)::int AS count FROM accounts WHERE type='credit_card' AND source='fintoc'`),
    pool.query(
      `SELECT m.id, m.account_id, a.name AS card_name, m.amount::float8, m.description,
        m.post_date, m.category, m.merchant_name, m.category_source, m.needs_review,
        COALESCE(m.billing_status, 'unbilled') AS billing_status
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE a.type='credit_card' AND m.post_date::date >= $1::date
       ORDER BY m.post_date DESC, m.id DESC LIMIT 150`,
      [SYNC_START_DATE],
    ),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE a.type='credit_card')::int AS credit_cards,
        COUNT(*)::int AS products,
        MAX(a.refreshed_at) AS last_refreshed_at
       FROM accounts a JOIN fintoc_connections c ON c.id=a.connection_id
       WHERE c.active=TRUE AND a.removed_from_link=FALSE AND a.purpose<>'excluded'`,
    ),
    pool.query(
      `SELECT m.id, ABS(m.amount)::float8 AS amount, m.post_date, m.description
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.amount<0 AND m.category='Pago tarjeta de crédito'
         AND a.type<>'credit_card' AND a.purpose<>'excluded'
         AND m.post_date::date BETWEEN $1::date AND $2::date
       ORDER BY m.post_date DESC, m.id DESC`,
      [currentCycle.start, paymentAccountingCutoff],
    ),
  ]);
  const paymentsTotal = Math.round(cardPayments.rows.reduce(
    (sum, payment) => sum + Number(payment.amount || 0), 0,
  ));
  const statementTotal = Math.round(cards.rows.reduce(
    (sum, card) => sum + Number(card.statement_balance || 0), 0,
  ));
  const unexplained = paymentsTotal > 0 ? Math.abs(paymentsTotal - statementTotal) : 0;
  const latestPayment = cardPayments.rows[0] || null;
  const rows = cards.rows.map((card) => ({
    ...card,
    availableCredit: card.credit_limit == null ? null : Math.max(Number(card.credit_limit) - Number(card.month_spending), 0),
    nextDueDate: card.due_day ? nextDayOfMonth(card.due_day) : null,
    latestPayment,
    reconciliationDifference: card.statement_balance == null || !latestPayment
      ? null : Math.abs(Number(card.statement_balance) - Number(latestPayment.amount)),
  }));
  sendJson(res, 200, {
    cards: rows,
    transactions: transactions.rows,
    fintocCreditCards: fintocCards.rows[0].count,
    cardIntegration: {
      mode: Number(connectedProducts.rows[0].credit_cards) > 0 ? 'fintoc' : 'statement',
      detectedCreditCards: connectedProducts.rows[0].credit_cards,
      detectedProducts: connectedProducts.rows[0].products,
      lastRefreshedAt: connectedProducts.rows[0].last_refreshed_at,
    },
    spendingCycle: {
      month: currentCycle.month,
      start: currentCycle.start,
      end: currentCycle.end,
    },
    debtAudit: {
      paymentsTotal,
      statementTotal,
      unexplained,
      latestPayment,
      reconciled: paymentsTotal > 0 && unexplained === 0,
    },
    totals: {
      monthSpending: rows.reduce((sum, card) => sum + Number(card.month_spending), 0),
      cards: rows.length,
      transactions: rows.reduce((sum, card) => sum + Number(card.month_transactions), 0),
      billed: rows.reduce((sum, card) => sum + Number(
        card.statement_balance ?? card.billed_spending ?? 0,
      ), 0),
      unbilled: rows.reduce((sum, card) => sum + Number(card.unbilled_spending), 0),
      billedTransactions: rows.reduce((sum, card) => sum + Number(card.billed_transactions), 0),
      unbilledTransactions: rows.reduce((sum, card) => sum + Number(card.unbilled_transactions), 0),
      unexplained,
    },
  });
}

async function localBankStatusApi(res) {
  const result = await pool.query(`SELECT * FROM local_bank_sync WHERE source='santander'`);
  const row = result.rows[0] || {};
  const snapshot = row.payload_encrypted ? JSON.parse(decrypt(row.payload_encrypted)) : null;
  sendJson(res, 200, {
    status: row.status || 'not_connected', requestedAt: row.requested_at,
    observedAt: row.observed_at, lastAttemptAt: row.last_attempt_at,
    errorCode: row.error_code, imported: row.imported_count || 0, review: row.review_count || 0,
    summaries: snapshot?.summaries || [], records: snapshot?.records || [],
    warnings: snapshot?.warnings || [],
    readout: bankReadout(snapshot),
  });
}

async function latestLocalBankSnapshot() {
  const result = await pool.query(`SELECT payload_encrypted FROM local_bank_sync WHERE source='santander'`);
  return result.rows[0]?.payload_encrypted ? JSON.parse(decrypt(result.rows[0].payload_encrypted)) : null;
}

async function localBankRequestApi(res) {
  const result = await pool.query(`SELECT status FROM local_bank_sync WHERE source='santander'`);
  if (['paused', 'session_required'].includes(result.rows[0]?.status)) {
    sendJson(res, 409, {error: 'Conector pausado o sesión vencida. Se requiere iniciar una sesión local explícitamente.'});
    return;
  }
  await pool.query(`UPDATE local_bank_sync SET requested_at=NOW() WHERE source='santander'`);
  sendJson(res, 202, { ok: true, message: 'Lectura solicitada al conector de tu computador.' });
}

async function localBankWorkerApi(req, res, job = false) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8_000_000) {
      sendJson(res, 413, { error: 'La solicitud es demasiado grande.' });
      return;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  const path = job ? '/api/bank-sync/santander/job' : '/api/bank-sync/santander';
  if (!signedRequestValid(encryptionSecret, req.method, path,
    req.headers['x-bank-timestamp'], req.headers['x-bank-signature'], raw)) {
    sendJson(res, 401, { error: 'Firma del conector inválida.' });
    return;
  }
  if (job) {
    const result = await pool.query(`SELECT requested_at FROM local_bank_sync WHERE source='santander'`);
    sendJson(res, 200, { requested: Boolean(result.rows[0]?.requested_at) });
    return;
  }
  let body;
  try { body = JSON.parse(raw); } catch {
    sendJson(res, 400, { error: 'JSON inválido.' });
    return;
  }
  if (['running', 'waiting_credentials', 'error', 'paused', 'session_required'].includes(body.status)) {
    await pool.query(
      `UPDATE local_bank_sync SET status=$1,
       last_attempt_at=CASE WHEN $1='running' THEN NOW() ELSE last_attempt_at END,
       requested_at=CASE WHEN $1 IN ('running','paused','session_required') THEN NULL ELSE requested_at END,
       error_code=CASE WHEN $1='error' THEN 'bank_login_or_extraction_failed'
         WHEN $1='paused' THEN 'paused_by_user'
         WHEN $1='session_required' THEN 'manual_session_required' ELSE NULL END
       WHERE source='santander'`, [body.status],
    );
    sendJson(res, 200, { ok: true });
    return;
  }
  if (body.status !== 'success') {
    sendJson(res, 400, { error: 'Estado del conector inválido.' });
    return;
  }
  const snapshot = validateSnapshot(body);
  const client = await pool.connect();
  let imported = 0;
  let review = 0;
  try {
    await client.query('BEGIN');
    await client.query(`SELECT source FROM local_bank_sync WHERE source='santander' FOR UPDATE`);
    const cards = await client.query(
      `SELECT * FROM credit_cards WHERE active=TRUE AND LOWER(institution_name) LIKE '%santander%'`,
    );
    const categoryRules = await loadCategoryRules(client);
    const occurrences = new Map();
    const matched = new Set();
    // Billed takes precedence if a bank includes the same charge in both views during a close.
    const records = [...snapshot.records].sort((a, b) => (a.billingStatus === 'billed' ? -1 : 1)
      - (b.billingStatus === 'billed' ? -1 : 1));
    for (const record of records) {
      if (record.accountType !== 'credit' || isCardPayment(record.description)
          || isOpeningBalance(record.description)) continue;
      const matches = cards.rows.filter((c) => c.last4 === record.last4);
      // USD is retained in the bank feed, never mixed with a CLP card's spending.
      if (matches.length !== 1 || record.currency !== 'CLP') { review += 1; continue; }
      const card = matches[0];
      const descriptionKey = normalizeText(record.description).replace(/\s+/g, ' ').trim();
      const base = `${card.id}|${record.date}|${normalizeText(record.description)}|${Math.abs(record.amount)}`;
      const occurrenceKey = `${base}|${record.billingStatus}|${record.amount > 0 ? 'credit' : 'debit'}`;
      const occurrence = (occurrences.get(occurrenceKey) || 0) + 1;
      occurrences.set(occurrenceKey, occurrence);
      const candidates = await client.query(
        `SELECT id, description_key, billing_status FROM movements
         WHERE account_id=$1 AND post_date=$2::date
           AND COALESCE(source_amount, split_original_amount, amount)=$3
           AND COALESCE(source_type,'')<>'split_shared' ORDER BY id`,
        [card.account_id, record.date, record.amount],
      );
      const exact = candidates.rows.filter((r) => r.description_key === descriptionKey);
      if (exact.length >= occurrence) {
        const existing = exact[occurrence - 1];
        if (!matched.has(existing.id)) {
          await client.query(`UPDATE movements SET billing_status=$2, updated_at=NOW() WHERE id=$1`,
            [existing.id, record.billingStatus]);
          matched.add(existing.id);
        }
        continue;
      }
      if (candidates.rows.some((r) => r.description_key !== descriptionKey)) {
        review += 1;
        continue;
      }
      // A billed row may be an installment of an already imported full purchase.
      // Preserve the observed row for review instead of counting both amounts as expenses.
      if (record.billingStatus === 'billed') { review += 1; continue; }
      const nearby = await client.query(
        `SELECT id FROM movements WHERE account_id=$1 AND description_key=$2
         AND post_date BETWEEN ($3::date - 3) AND ($3::date + 3)
         AND COALESCE(source_type,'')<>'split_shared'`,
        [card.account_id, descriptionKey, record.date],
      );
      if (nearby.rowCount) { review += 1; continue; }
      // Keep the same identity as CSV/PDF imports so later statements reuse the movement.
      const id = `cardtx_${crypto.createHash('sha256').update(`${base}|${occurrence}`).digest('hex').slice(0, 32)}`;
      if (matched.has(id)) continue;
      const collision = await client.query(`SELECT id FROM movements WHERE id=$1`, [id]);
      if (collision.rowCount) { review += 1; continue; }
      const inserted = await upsertMovement(client, card.account_id, {
        id, amount: record.amount, currency: record.currency, description: record.description,
        post_date: record.date, transaction_date: record.date, pending: false,
        status: 'confirmed', type: 'card_purchase', billing_status: record.billingStatus,
        source: 'santander_local',
      }, categoryRules, 'general', 'cl_banco_santander', 'credit_card');
      matched.add(id);
      if (inserted) imported += 1;
    }
    await client.query(
      `UPDATE local_bank_sync SET status=$5, observed_at=$1, payload_encrypted=$2,
       error_code=NULL, imported_count=$3, review_count=$4 WHERE source='santander'`,
      [snapshot.observedAt, encrypt(JSON.stringify(snapshot)), imported, review,
        snapshot.warnings.length ? 'partial' : 'success'],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  sendJson(res, 200, { ok: true, imported, review });
}

async function createCardApi(req, res) {
  const body = await readJson(req);
  const name = String(body.name || '').trim().slice(0, 100);
  const institutionName = String(body.institutionName || '').trim().slice(0, 100);
  const last4 = String(body.last4 || '').replace(/\D/g, '');
  const creditLimit = body.creditLimit === '' || body.creditLimit == null ? null : Math.round(Number(body.creditLimit));
  const closingDay = body.closingDay ? Number(body.closingDay) : null;
  const dueDay = body.dueDay ? Number(body.dueDay) : null;
  const recipientId = body.paymentRecipientId || null;
  if (!name || !institutionName || !/^\d{4}$/.test(last4)) {
    const error = new Error('Indica nombre, banco y los últimos cuatro dígitos de la tarjeta.');
    error.statusCode = 400;
    throw error;
  }
  if (creditLimit !== null && (!Number.isSafeInteger(creditLimit) || creditLimit <= 0)) {
    const error = new Error('El cupo de la tarjeta no es válido.');
    error.statusCode = 400;
    throw error;
  }
  if ((closingDay !== null && (closingDay < 1 || closingDay > 31))
      || (dueDay !== null && (dueDay < 1 || dueDay > 31))) {
    const error = new Error('Los días de cierre y vencimiento deben estar entre 1 y 31.');
    error.statusCode = 400;
    throw error;
  }
  if (recipientId) {
    const recipient = await pool.query(`SELECT id FROM payment_recipients WHERE id=$1`, [recipientId]);
    if (!recipient.rowCount) {
      const error = new Error('El destinatario de pago seleccionado no existe.');
      error.statusCode = 400;
      throw error;
    }
  }
  const cardId = crypto.randomUUID();
  const accountId = `card_${cardId.replaceAll('-', '')}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO accounts (id, name, official_name, number_last4, type, currency,
       current_balance, available_balance, credit_limit, source)
       VALUES ($1,$2,$3,$4,'credit_card','CLP',0,$5,$5,'manual')`,
      [accountId, name, `${institutionName} · ${name}`, last4, creditLimit],
    );
    await client.query(
      `INSERT INTO credit_cards (id, account_id, name, institution_name, last4,
       credit_limit, closing_day, due_day, payment_recipient_id, data_source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'statement')`,
      [cardId, accountId, name, institutionName, last4, creditLimit, closingDay, dueDay, recipientId],
    );
    await client.query('COMMIT');
    sendJson(res, 201, { ok: true, id: cardId });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function cardStatementHistoryApi(res) {
  const result = await pool.query(`SELECT s.card_id, c.name AS card_name, c.last4,
    to_char(s.statement_date,'YYYY-MM-DD') AS statement_date,
    to_char(s.due_date,'YYYY-MM-DD') AS due_date, s.currency,
    s.statement_total::float8, s.imported_net::float8, s.transactions
    FROM credit_card_statements s JOIN credit_cards c ON c.id=s.card_id
    WHERE c.active=TRUE ORDER BY s.statement_date DESC, c.name, s.currency`);
  sendJson(res, 200, { statements: result.rows });
}

async function archiveCardStatement(client, cardId, statementDate, dueDate, total, transactions) {
  if (!statementDate) return;
  const rows = transactions.map((item) => {
    const description = String(item.description || '').trim().slice(0, 300);
    const amount = Math.round(Number(item.amount));
    const date = paymentDate(item.date);
    if (!description || !Number.isSafeInteger(amount) || !amount || Math.abs(amount) > 100_000_000) {
      const error = new Error('La cartola contiene un movimiento inválido.');
      error.statusCode = 400;
      throw error;
    }
    return { date, description, amount: item.kind === 'refund' ? -Math.abs(amount) : amount,
      installmentNumber: Number.isInteger(item.installmentNumber) ? item.installmentNumber : null,
      installmentTotal: Number.isInteger(item.installmentTotal) ? item.installmentTotal : null };
  });
  await client.query(`INSERT INTO credit_card_statements
    (card_id,statement_date,due_date,statement_total,imported_net,transactions)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb)
    ON CONFLICT (card_id,statement_date,currency) DO UPDATE SET
      due_date=COALESCE(EXCLUDED.due_date,credit_card_statements.due_date),
      statement_total=COALESCE(EXCLUDED.statement_total,credit_card_statements.statement_total),
      imported_net=EXCLUDED.imported_net,transactions=EXCLUDED.transactions,updated_at=NOW()`,
  [cardId, statementDate, dueDate, total, rows.reduce((sum, item) => sum + item.amount, 0), JSON.stringify(rows)]);
}

async function importCardTransactionsApi(req, res) {
  const body = await readJson(req);
  const cardId = String(body.cardId || '');
  const transactions = Array.isArray(body.transactions) ? body.transactions.slice(0, 3000) : [];
  const billingStatus = body.billingStatus === 'unbilled' ? 'unbilled' : 'billed';
  const suppliedStatementBalance = billingStatus === 'unbilled'
    || body.statementBalance === '' || body.statementBalance == null
    ? null : Math.round(Number(body.statementBalance));
  const statementDueDate = body.statementDueDate ? paymentDate(body.statementDueDate) : null;
  const statementDate = body.statementDate ? paymentDate(body.statementDate) : null;
  if (body.archiveOnly && (!statementDate || billingStatus !== 'billed')) {
    const error = new Error('Archivar requiere la fecha de cierre de una cartola facturada.');
    error.statusCode = 400;
    throw error;
  }
  const card = await pool.query(`SELECT * FROM credit_cards WHERE id=$1 AND active=TRUE`, [cardId]);
  if (!card.rowCount || !transactions.length) {
    const error = new Error('Selecciona una tarjeta y agrega al menos una compra.');
    error.statusCode = 400;
    throw error;
  }
  if (suppliedStatementBalance !== null
      && (!Number.isSafeInteger(suppliedStatementBalance)
        || suppliedStatementBalance < 0 || suppliedStatementBalance > 100_000_000)) {
    const error = new Error('El total facturado de la tarjeta no es válido.');
    error.statusCode = 400;
    throw error;
  }
  if (body.archiveOnly === true) {
    await archiveCardStatement(pool, cardId, statementDate, statementDueDate, suppliedStatementBalance, transactions);
    sendJson(res, 200, { ok: true, archived: true, inserted: 0, updated: 0 });
    return;
  }
  const categoryRules = await loadCategoryRules(pool);
  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  let refunds = 0;
  let importedNet = 0;
  const occurrences = new Map();
  try {
    await client.query('BEGIN');
    for (const item of transactions) {
      const description = String(item.description || '').trim().slice(0, 300);
      const rawAmount = Number(item.amount);
      const amount = Math.round(Math.abs(rawAmount));
      const date = paymentDate(item.date);
      if (!description || !Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000) {
        const error = new Error('Hay una compra con fecha, descripción o monto inválido.');
        error.statusCode = 400;
        throw error;
      }
      const base = `${cardId}|${date}|${normalizeText(description)}|${amount}`;
      const occurrence = (occurrences.get(base) || 0) + 1;
      occurrences.set(base, occurrence);
      const movementId = `cardtx_${crypto.createHash('sha256').update(`${base}|${occurrence}`).digest('hex').slice(0, 32)}`;
      const isRefund = rawAmount < 0 || item.kind === 'refund';
      if (isRefund) refunds += 1;
      importedNet += isRefund ? -amount : amount;
      const wasInserted = await upsertMovement(client, card.rows[0].account_id, {
        id: movementId,
        amount: isRefund ? amount : -amount,
        currency: 'CLP',
        description,
        post_date: date,
        transaction_date: item.transactionDate || date,
        pending: false,
        status: 'confirmed',
        type: 'card_purchase',
        reference_id: item.reference || null,
        comment: item.installments ? `${item.installments} cuota(s)` : null,
        source: 'manual_card_import',
        billing_status: billingStatus,
      }, categoryRules, 'general', null, 'credit_card');
      if (wasInserted) inserted += 1;
      else updated += 1;
    }
    const statementBalance = suppliedStatementBalance ?? Math.max(importedNet, 0);
    if (billingStatus === 'billed') {
      await archiveCardStatement(client, cardId, statementDate, statementDueDate, suppliedStatementBalance, transactions);
      await client.query(
        `UPDATE credit_cards SET last_imported_at=NOW(), statement_balance=$2,
         statement_due_date=COALESCE($3,statement_due_date),
         statement_date=COALESCE($4,statement_date), updated_at=NOW() WHERE id=$1
         AND ($4::date IS NULL OR statement_date IS NULL OR statement_date <= $4::date)`,
        [cardId, statementBalance, statementDueDate, statementDate],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  const agent = await reprocessAgent();
  const statementBalance = suppliedStatementBalance ?? Math.max(importedNet, 0);
  sendJson(res, 200, {
    ok: true,
    inserted,
    updated,
    refunds,
    importedNet,
    billingStatus,
    statementBalance: billingStatus === 'billed' ? statementBalance : null,
    difference: billingStatus === 'billed' ? Math.abs(statementBalance - importedNet) : null,
    agentClassified: agent.classified,
  });
}

async function parseCardStatementApi(req, res) {
  const body = await readJson(req);
  const encoded = String(body.fileBase64 || '').replace(/^data:application\/pdf;base64,/, '');
  if (!encoded || encoded.length > 6_000_000) {
    const error = new Error('El PDF debe pesar menos de 4,5 MB.');
    error.statusCode = 400;
    throw error;
  }
  const data = Buffer.from(encoded, 'base64');
  if (data.length < 5 || data.subarray(0, 4).toString() !== '%PDF') {
    const error = new Error('El archivo seleccionado no es un PDF válido.');
    error.statusCode = 400;
    throw error;
  }
  const parser = new PDFParse({ data });
  let extracted;
  try {
    extracted = await parser.getText();
  } catch (error) {
    const wrapped = new Error(/password/i.test(error.message)
      ? 'El PDF está protegido con contraseña. Descárgalo sin clave o usa CSV.'
      : 'No pude leer el PDF de Santander.');
    wrapped.statusCode = 400;
    throw wrapped;
  } finally {
    await parser.destroy().catch(() => {});
  }
  const parsed = parseStatementText(extracted.text);
  if (!parsed.transactions.length) {
    const error = new Error('No encontré compras en el PDF. Verifica que sea el estado de cuenta detallado de la tarjeta.');
    error.statusCode = 400;
    throw error;
  }
  sendJson(res, 200, parsed);
}

async function scheduleCardPaymentApi(req, cardId, res) {
  const body = await readJson(req);
  const card = await pool.query(
    `SELECT c.*, r.id AS recipient_exists FROM credit_cards c
     LEFT JOIN payment_recipients r ON r.id=c.payment_recipient_id
     WHERE c.id=$1 AND c.active=TRUE`,
    [cardId],
  );
  if (!card.rowCount || !card.rows[0].recipient_exists) {
    const error = new Error('Vincula primero un destinatario bancario para pagar esta tarjeta.');
    error.statusCode = 409;
    throw error;
  }
  const amount = Math.round(Number(body.amount));
  const nextRun = paymentDate(body.nextRun);
  if (!Number.isSafeInteger(amount) || amount < 100) {
    const error = new Error('El monto del pago no es válido.');
    error.statusCode = 400;
    throw error;
  }
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO payment_schedules (id, recipient_id, name, amount, frequency, next_run, auto_prepare)
     VALUES ($1,$2,$3,$4,$5,$6,TRUE)`,
    [id, card.rows[0].payment_recipient_id, `Pago ${card.rows[0].name}`, amount,
      body.frequency === 'monthly' ? 'monthly' : 'once', nextRun],
  );
  sendJson(res, 201, { ok: true, scheduleId: id });
}

async function agentStatusApi(res) {
  const result = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE category_source='agent')::int AS classified_by_agent,
      COUNT(*) FILTER (WHERE needs_review=TRUE)::int AS pending,
      COUNT(*) FILTER (WHERE needs_review=TRUE AND suggested_category IS NOT NULL)::int AS suggested,
      COUNT(DISTINCT merchant_key)::int AS unified_patterns
     FROM movements m JOIN accounts a ON a.id=m.account_id
     WHERE m.amount<0 AND m.post_date::date >= $1::date AND a.purpose<>'excluded'`,
    [SYNC_START_DATE],
  );
  sendJson(res, 200, result.rows[0]);
}

async function reprocessAgentApi(res) {
  sendJson(res, 200, { ok: true, ...(await reprocessAgent()) });
}

function normalizeRut(value) {
  return String(value || '').replace(/[^0-9kK]/g, '').toUpperCase();
}

function validRut(value) {
  const rut = normalizeRut(value);
  if (!/^\d{7,8}[0-9K]$/.test(rut)) return false;
  const body = rut.slice(0, -1);
  let sum = 0;
  let multiplier = 2;
  for (let index = body.length - 1; index >= 0; index -= 1) {
    sum += Number(body[index]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const result = 11 - (sum % 11);
  const checkDigit = result === 11 ? '0' : result === 10 ? 'K' : String(result);
  return checkDigit === rut.at(-1);
}

function paymentDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) {
    const error = new Error('La fecha del pago no es válida.');
    error.statusCode = 400;
    throw error;
  }
  return value;
}

async function paymentsDashboardApi(res) {
  const [publicKey, recipients, schedules, attempts] = await Promise.all([
    getPaymentPublicKey(),
    pool.query(
      `SELECT id, name, account_last4, account_type, institution_id, institution_name, created_at
       FROM payment_recipients ORDER BY name`,
    ),
    pool.query(
      `SELECT s.id, s.name, s.amount::float8, s.currency, s.frequency, s.next_run,
        s.auto_prepare, s.active, r.id AS recipient_id, r.name AS recipient_name,
        r.institution_name, r.account_last4
       FROM payment_schedules s JOIN payment_recipients r ON r.id=s.recipient_id
       ORDER BY s.active DESC, s.next_run, s.name`,
    ),
    pool.query(
      `SELECT a.id, a.schedule_id, a.scheduled_for, a.amount::float8, a.status,
        a.fintoc_checkout_id, a.redirect_url_encrypted, a.error_message,
        a.created_at, a.updated_at, a.completed_at, s.name, r.name AS recipient_name
       FROM payment_attempts a
       JOIN payment_schedules s ON s.id=a.schedule_id
       JOIN payment_recipients r ON r.id=s.recipient_id
       ORDER BY a.created_at DESC LIMIT 100`,
    ),
  ]);
  const safeAttempts = attempts.rows.map((row) => ({
    ...row,
    redirect_url: row.redirect_url_encrypted ? decrypt(row.redirect_url_encrypted) : null,
    redirect_url_encrypted: undefined,
  }));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });
  const active = schedules.rows.filter((row) => row.active);
  sendJson(res, 200, {
    configured: Boolean(publicKey),
    publicKeyMode: publicKey?.startsWith('pk_live_') ? 'live' : publicKey ? 'test' : null,
    recipients: recipients.rows,
    schedules: schedules.rows,
    attempts: safeAttempts,
    metrics: {
      active: active.length,
      due: active.filter((row) => new Date(row.next_run).toISOString().slice(0, 10) <= today).length,
      monthlyCommitted: active
        .filter((row) => row.frequency === 'monthly')
        .reduce((sum, row) => sum + Number(row.amount), 0),
      awaitingConfirmation: safeAttempts.filter((row) => row.status === 'ready').length,
    },
  });
}

async function savePaymentConfigApi(req, res) {
  const body = await readJson(req);
  const publicKey = String(body.publicKey || '').trim();
  if (!/^pk_(live|test)_/.test(publicKey)) {
    const error = new Error('La Public Key debe comenzar con pk_live_ o pk_test_.');
    error.statusCode = 400;
    throw error;
  }
  const credentials = await getCredentials();
  if (credentials?.secretKey && publicKey.split('_')[1] !== credentials.secretKey.split('_')[1]) {
    const error = new Error('La Public Key y la Secret Key deben pertenecer al mismo ambiente live/test.');
    error.statusCode = 400;
    throw error;
  }
  await setPaymentPublicKey(publicKey);
  sendJson(res, 200, { ok: true, mode: publicKey.startsWith('pk_live_') ? 'live' : 'test' });
}

async function createRecipientApi(req, res) {
  const body = await readJson(req);
  const name = String(body.name || '').trim().slice(0, 100);
  const holderId = normalizeRut(body.holderId);
  const accountNumber = String(body.accountNumber || '').replace(/\D/g, '');
  const accountType = String(body.accountType || 'checking_account');
  const institution = CHILE_INSTITUTIONS.find(([id]) => id === body.institutionId);
  if (!name) {
    const error = new Error('Escribe el nombre del destinatario.');
    error.statusCode = 400;
    throw error;
  }
  if (!validRut(holderId)) {
    const error = new Error('El RUT del destinatario no es válido.');
    error.statusCode = 400;
    throw error;
  }
  if (!/^\d{4,20}$/.test(accountNumber)) {
    const error = new Error('El número de cuenta debe contener entre 4 y 20 dígitos.');
    error.statusCode = 400;
    throw error;
  }
  if (!['checking_account', 'sight_account'].includes(accountType) || !institution) {
    const error = new Error('Selecciona un banco y tipo de cuenta válidos.');
    error.statusCode = 400;
    throw error;
  }
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO payment_recipients
      (id, name, holder_id_encrypted, account_number_encrypted, account_last4,
       account_type, institution_id, institution_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, name, encrypt(holderId), encrypt(accountNumber), accountNumber.slice(-4),
      accountType, institution[0], institution[1]],
  );
  sendJson(res, 201, { ok: true, id });
}

async function createScheduleApi(req, res) {
  const body = await readJson(req);
  const recipientId = String(body.recipientId || '');
  const name = String(body.name || '').trim().slice(0, 120);
  const amount = Math.round(Number(body.amount));
  const frequency = String(body.frequency || 'once');
  const nextRun = paymentDate(body.nextRun);
  if (!name || !Number.isSafeInteger(amount) || amount < 100 || amount > 50_000_000) {
    const error = new Error('Indica un concepto y un monto entre $100 y $50.000.000.');
    error.statusCode = 400;
    throw error;
  }
  if (!['once', 'monthly'].includes(frequency)) {
    const error = new Error('La frecuencia del pago no es válida.');
    error.statusCode = 400;
    throw error;
  }
  const recipient = await pool.query(`SELECT id FROM payment_recipients WHERE id=$1`, [recipientId]);
  if (!recipient.rowCount) {
    const error = new Error('Selecciona un destinatario válido.');
    error.statusCode = 400;
    throw error;
  }
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO payment_schedules
      (id, recipient_id, name, amount, frequency, next_run, auto_prepare)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, recipientId, name, amount, frequency, nextRun, body.autoPrepare !== false],
  );
  sendJson(res, 201, { ok: true, id });
}

async function advanceSchedule(scheduleId, scheduledFor) {
  await pool.query(
    `UPDATE payment_schedules SET
       active = CASE WHEN frequency='once' THEN FALSE ELSE active END,
       next_run = CASE WHEN frequency='monthly'
         THEN ($2::date + INTERVAL '1 month')::date ELSE next_run END,
       updated_at=NOW()
     WHERE id=$1`,
    [scheduleId, scheduledFor],
  );
}

async function markAttemptSucceeded(attemptId) {
  const result = await pool.query(
    `UPDATE payment_attempts SET status='succeeded', completed_at=NOW(), updated_at=NOW()
     WHERE id=$1 AND completed_at IS NULL RETURNING schedule_id, scheduled_for`,
    [attemptId],
  );
  if (result.rowCount) {
    await advanceSchedule(result.rows[0].schedule_id, result.rows[0].scheduled_for);
  }
}

async function preparePaymentSchedule(scheduleId) {
  const result = await pool.query(
    `SELECT s.*, r.name AS recipient_name, r.holder_id_encrypted,
      r.account_number_encrypted, r.account_type, r.institution_id
     FROM payment_schedules s JOIN payment_recipients r ON r.id=s.recipient_id
     WHERE s.id=$1`,
    [scheduleId],
  );
  if (!result.rowCount || !result.rows[0].active) {
    const error = new Error('El pago programado no está activo.');
    error.statusCode = 404;
    throw error;
  }
  const schedule = result.rows[0];
  const existing = await pool.query(
    `SELECT * FROM payment_attempts WHERE schedule_id=$1 AND scheduled_for=$2`,
    [schedule.id, schedule.next_run],
  );
  if (existing.rowCount && existing.rows[0].status === 'ready'
      && existing.rows[0].redirect_url_encrypted) {
    return {
      attemptId: existing.rows[0].id,
      status: 'ready',
      redirectUrl: decrypt(existing.rows[0].redirect_url_encrypted),
    };
  }
  const credentials = await getCredentials();
  if (!credentials) {
    const error = new Error('Conecta Fintoc antes de preparar pagos.');
    error.statusCode = 409;
    throw error;
  }
  const publicKey = await getPaymentPublicKey();
  if (!publicKey) {
    const error = new Error('Configura la Public Key de Fintoc Pagos antes de preparar transferencias.');
    error.statusCode = 409;
    throw error;
  }
  const attemptId = existing.rows[0]?.id || crypto.randomUUID();
  await pool.query(
    `INSERT INTO payment_attempts (id, schedule_id, scheduled_for, amount, status)
     VALUES ($1,$2,$3,$4,'preparing')
     ON CONFLICT (schedule_id, scheduled_for) DO UPDATE
       SET status='preparing', error_message=NULL, updated_at=NOW()`,
    [attemptId, schedule.id, schedule.next_run, schedule.amount],
  );
  try {
    const checkout = await fintocApiRequest('/v2/checkout_sessions', credentials.secretKey, {
      method: 'POST',
      body: {
        flow: 'payment',
        amount: Number(schedule.amount),
        currency: 'CLP',
        payment_method_types: ['bank_transfer'],
        payment_method_options: {
          bank_transfer: {
            recipient_account: {
              holder_id: decrypt(schedule.holder_id_encrypted),
              number: decrypt(schedule.account_number_encrypted),
              type: schedule.account_type,
              institution_id: schedule.institution_id,
            },
          },
        },
        metadata: {
          finsys_schedule_id: schedule.id,
          finsys_attempt_id: attemptId,
          concept: schedule.name,
        },
      },
    });
    if (!checkout?.redirect_url) throw new Error('Fintoc no entregó un enlace de confirmación.');
    await pool.query(
      `UPDATE payment_attempts SET status='ready', fintoc_checkout_id=$2,
       redirect_url_encrypted=$3, updated_at=NOW() WHERE id=$1`,
      [attemptId, checkout.id, encrypt(checkout.redirect_url)],
    );
    return { attemptId, status: 'ready', redirectUrl: checkout.redirect_url };
  } catch (error) {
    await pool.query(
      `UPDATE payment_attempts SET status='failed', error_message=$2, updated_at=NOW() WHERE id=$1`,
      [attemptId, String(error.message).slice(0, 300)],
    );
    throw error;
  }
}

async function preparePaymentApi(scheduleId, res) {
  sendJson(res, 200, await preparePaymentSchedule(scheduleId));
}

async function refreshPaymentApi(attemptId, res) {
  const attempt = await pool.query(
    `SELECT * FROM payment_attempts WHERE id=$1`,
    [attemptId],
  );
  if (!attempt.rowCount || !attempt.rows[0].fintoc_checkout_id) {
    const error = new Error('Este pago todavía no tiene una sesión Fintoc.');
    error.statusCode = 404;
    throw error;
  }
  const credentials = await getCredentials();
  if (!credentials?.secretKey) {
    const error = new Error('Conecta Fintoc antes de verificar el pago.');
    error.statusCode = 409;
    throw error;
  }
  const checkout = await fintocApiRequest(
    `/v2/checkout_sessions/${encodeURIComponent(attempt.rows[0].fintoc_checkout_id)}`,
    credentials.secretKey,
  );
  const paymentStatus = checkout?.payment_resource?.status;
  if (checkout.status === 'finished' && (!paymentStatus || paymentStatus === 'succeeded')) {
    await markAttemptSucceeded(attemptId);
  } else {
    const status = checkout.status === 'expired' ? 'expired' : 'ready';
    await pool.query(`UPDATE payment_attempts SET status=$2, updated_at=NOW() WHERE id=$1`, [attemptId, status]);
  }
  sendJson(res, 200, { ok: true, status: checkout.status, paymentStatus: paymentStatus || null });
}

async function toggleScheduleApi(req, scheduleId, res) {
  const body = await readJson(req);
  const result = await pool.query(
    `UPDATE payment_schedules SET active=$2, updated_at=NOW() WHERE id=$1 RETURNING id`,
    [scheduleId, Boolean(body.active)],
  );
  if (!result.rowCount) {
    const error = new Error('Pago programado no encontrado.');
    error.statusCode = 404;
    throw error;
  }
  sendJson(res, 200, { ok: true });
}

async function processDuePayments() {
  const due = await pool.query(
    `SELECT s.id FROM payment_schedules s
     WHERE s.active=TRUE AND s.auto_prepare=TRUE AND s.next_run <= CURRENT_DATE
       AND NOT EXISTS (
         SELECT 1 FROM payment_attempts a
         WHERE a.schedule_id=s.id AND a.scheduled_for=s.next_run
       )
     ORDER BY s.next_run LIMIT 20`,
  );
  for (const row of due.rows) {
    try {
      await preparePaymentSchedule(row.id);
    } catch (error) {
      console.error('Scheduled payment preparation failed:', error.message);
    }
  }
}

async function requestRefreshForConnection(connection, credentials, { force = false } = {}) {
  const stateResult = await pool.query(
    `SELECT last_refresh_request_at, refresh_capability, refresh_capability_checked_at
     FROM fintoc_connections WHERE id=$1`,
    [connection.id],
  );
  const state = stateResult.rows[0] || {};
  const capabilityAge = state.refresh_capability_checked_at
    ? Date.now() - new Date(state.refresh_capability_checked_at).getTime() : Infinity;
  const requestAge = state.last_refresh_request_at
    ? Date.now() - new Date(state.last_refresh_request_at).getTime() : Infinity;
  if (!force && state.refresh_capability === 'unavailable' && capabilityAge < 7 * 86400000) {
    return { connectionId: connection.id, name: connection.name, requested: false,
      reason: 'Refresh On Demand no está habilitado; se volverá a comprobar semanalmente.' };
  }
  if (!force && requestAge < 10 * 60000) {
    return { connectionId: connection.id, name: connection.name, requested: false,
      reason: 'Ya se solicitó una actualización recientemente.' };
  }
  try {
    const query = new URLSearchParams({ link_token: connection.linkToken, refresh_type: 'only_last' });
    const refresh = await fintocApiRequest(
      `/v1/refresh_intents?${query}`,
      credentials.secretKey,
      { method: 'POST' },
    );
    await pool.query(
      `UPDATE fintoc_connections SET last_refresh_request_at=NOW(),
       refresh_capability='available', refresh_capability_checked_at=NOW(),
       last_health_error=NULL, updated_at=NOW() WHERE id=$1`,
      [connection.id],
    );
    return { connectionId: connection.id, name: connection.name, requested: true,
      requiresMfa: Boolean(refresh?.requires_mfa), refresh };
  } catch (error) {
    const unsupported = error.code === 'fintoc_403';
    const healthError = unsupported
      ? 'Refresh On Demand no está habilitado para esta organización.'
      : String(error.message).slice(0, 300);
    await pool.query(
      `UPDATE fintoc_connections SET refresh_capability=$2,
       refresh_capability_checked_at=NOW(), last_health_error=$3, updated_at=NOW()
       WHERE id=$1`,
      [connection.id, unsupported ? 'unavailable' : 'error', healthError],
    );
    if (unsupported) {
      return { connectionId: connection.id, name: connection.name, requested: false,
        reason: 'El plan Fintoc no incluye actualización bajo demanda.' };
    }
    if (['fintoc_400', 'fintoc_402', 'fintoc_429'].includes(error.code)) {
      return { connectionId: connection.id, name: connection.name, requested: false,
        reason: error.message };
    }
    throw error;
  }
}

async function sendConnectionHealthAlert(connection, issue, refreshResult) {
  const stored = await pool.query(
    `SELECT health_alert_key, health_alerted_at FROM fintoc_connections WHERE id=$1`,
    [connection.id],
  );
  const previous = stored.rows[0] || {};
  const age = previous.health_alerted_at
    ? Date.now() - new Date(previous.health_alerted_at).getTime() : Infinity;
  if (previous.health_alert_key === issue.key && age < FINTOC_ALERT_REPEAT_HOURS * 3600000) return false;

  const lines = [
    `⚠️ Fintoc no está actualizando *${connection.name}*.`,
    issue.message,
  ];
  if (refreshResult?.requested) {
    lines.push(refreshResult.requiresMfa
      ? 'Fintoc solicitó autenticación adicional. Abre FinSys para completarla.'
      : 'FinSys pidió una actualización automática y volverá a importar los movimientos.');
  } else if (refreshResult?.reason) {
    lines.push(refreshResult.reason);
  }
  lines.push('Abre FinSys: http://localhost:3001');
  const delivered = await sendTelegramMessage(lines.join('\n'));
  if (delivered) {
    await pool.query(
      `UPDATE fintoc_connections SET health_alert_key=$2, health_alerted_at=NOW() WHERE id=$1`,
      [connection.id, issue.key],
    );
  }
  return delivered;
}

async function monitorFintocHealth({ forceRefresh = false } = {}) {
  if (healthPromise) return healthPromise;
  healthPromise = (async () => {
    const credentials = await getCredentials();
    if (!credentials) return { checked: 0, issues: [], refreshRequested: false };
    const connections = await getFintocConnections();
    const issues = [];
    let refreshRequested = false;
    for (const connection of connections) {
      try {
        const link = await fetchLinkStatus({ secretKey: credentials.secretKey, linkToken: connection.linkToken });
        const lastRefreshedAt = link.last_time_refreshed || null;
        const staleHours = lastRefreshedAt
          ? (Date.now() - new Date(lastRefreshedAt).getTime()) / 3600000 : Infinity;
        await pool.query(
          `UPDATE fintoc_connections SET link_status=$2, refresh_status=$3,
           last_refreshed_at=$4, diagnostic_checked_at=NOW(), last_health_error=NULL,
           updated_at=NOW() WHERE id=$1`,
          [connection.id, link.status || null, link.refresh_status || null, lastRefreshedAt],
        );

        let issue = null;
        if (['login_required', 'inactive'].includes(link.status)) {
          issue = { key: `link:${link.status}`,
            message: link.status === 'login_required'
              ? 'El banco exige volver a iniciar sesión.' : 'El enlace bancario está inactivo.' };
        } else if (link.refresh_status === 'interrupted') {
          issue = { key: 'refresh:interrupted', message: 'La actualización bancaria quedó interrumpida.' };
        } else if (staleHours >= FINTOC_STALE_HOURS) {
          issue = { key: 'refresh:stale',
            message: `Los datos llevan ${Math.floor(staleHours)} horas sin refrescarse.` };
        }

        let refreshResult = null;
        if (issue && link.status === 'active') {
          refreshResult = await requestRefreshForConnection(
            connection,
            credentials,
            { force: forceRefresh },
          );
          refreshRequested ||= refreshResult.requested;
        }
        if (issue) {
          issues.push({ connectionId: connection.id, name: connection.name, ...issue,
            staleHours: Number.isFinite(staleHours) ? staleHours : null, refresh: refreshResult });
          await sendConnectionHealthAlert(connection, issue, refreshResult);
        } else {
          await pool.query(
            `UPDATE fintoc_connections SET health_alert_key=NULL, health_alerted_at=NULL WHERE id=$1`,
            [connection.id],
          );
        }
      } catch (error) {
        await pool.query(
          `UPDATE fintoc_connections SET diagnostic_checked_at=NOW(), last_health_error=$2,
           updated_at=NOW() WHERE id=$1`,
          [connection.id, String(error.message).slice(0, 300)],
        );
        issues.push({ connectionId: connection.id, name: connection.name,
          key: 'health:check_failed', message: error.message });
      }
    }
    if (refreshRequested) {
      const timer = setTimeout(() => {
        performSync().catch((error) => console.error('Post-refresh sync failed:', error.message));
      }, 45_000);
      timer.unref();
    }
    return { checked: connections.length, issues, refreshRequested };
  })().finally(() => { healthPromise = null; });
  return healthPromise;
}

async function requestOnDemandRefreshApi(res) {
  const result = await monitorFintocHealth({ forceRefresh: true });
  sendJson(res, result.refreshRequested ? 201 : 200, {
    requested: result.refreshRequested,
    checked: result.checked,
    issues: result.issues,
  });
}

function verifyWebhookSignature(raw, header) {
  const secret = process.env.FINTOC_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const values = Object.fromEntries(header.split(',').map((item) => item.split('=')));
  const timestamp = Number(values.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${values.t}.${raw}`).digest('hex');
  if (!values.v1 || expected.length !== values.v1.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(values.v1));
}

async function webhookApi(req, res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) {
      sendJson(res, 413, { error: 'Evento demasiado grande.' });
      return;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!verifyWebhookSignature(raw, req.headers['fintoc-signature'])) {
    sendJson(res, 400, { error: 'Firma Fintoc inválida.' });
    return;
  }
  const event = JSON.parse(raw);
  const insertedEvent = await pool.query(
    `INSERT INTO fintoc_webhook_events (id, event_type, payload)
     VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING`,
    [event.id, event.type || 'unknown', event],
  );
  if (!insertedEvent.rowCount) {
    sendJson(res, 200, { received: true, duplicate: true });
    return;
  }
  const object = event.data?.object && typeof event.data.object === 'object'
    ? event.data.object : event.data;
  const checkoutId = object?.id || object?.checkout_session?.id || null;
  if (checkoutId && event.type === 'checkout_session.finished') {
    const attempt = await pool.query(
      `SELECT id FROM payment_attempts WHERE fintoc_checkout_id=$1`,
      [checkoutId],
    );
    const finalStatus = object?.payment_resource?.status || object?.payment_intent?.status;
    if (attempt.rowCount && finalStatus !== 'failed') await markAttemptSucceeded(attempt.rows[0].id);
    if (attempt.rowCount && finalStatus === 'failed') {
      await pool.query(
        `UPDATE payment_attempts SET status='failed', error_message='Fintoc informó que el pago falló.', updated_at=NOW()
         WHERE id=$1`,
        [attempt.rows[0].id],
      );
    }
  } else if (checkoutId && event.type === 'checkout_session.expired') {
    await pool.query(
      `UPDATE payment_attempts SET status='expired', updated_at=NOW()
       WHERE fintoc_checkout_id=$1`,
      [checkoutId],
    );
  } else if (object?.metadata?.finsys_attempt_id && event.type === 'payment_intent.succeeded') {
    await markAttemptSucceeded(object.metadata.finsys_attempt_id);
  } else if (object?.metadata?.finsys_attempt_id && event.type === 'payment_intent.failed') {
    await pool.query(
      `UPDATE payment_attempts SET status='failed', error_message=$2, updated_at=NOW() WHERE id=$1`,
      [object.metadata.finsys_attempt_id, String(object.error_reason || 'El pago falló en Fintoc.').slice(0, 300)],
    );
  }
  if (event.type === 'account.refresh_intent.movements_removed') {
    const candidates = event.data?.movements_removed || event.data?.removed_movements
      || event.data?.movements || [];
    const ids = (Array.isArray(candidates) ? candidates : [])
      .map((item) => typeof item === 'string' ? item : item?.id)
      .filter(Boolean);
    if (ids.length) {
      await pool.query(
        `UPDATE movements SET source_amount=COALESCE(source_amount,amount), amount=0,
         status='removed', removed_at=COALESCE(removed_at,NOW()), pending=FALSE,
         needs_review=FALSE, updated_at=NOW() WHERE id=ANY($1::text[])`,
        [ids],
      );
    }
  }
  sendJson(res, 200, { received: true });
  if (['account.refresh_intent.succeeded', 'link.refresh_intent.succeeded',
    'account.refresh_intent.movements_modified', 'account.refresh_intent.movements_removed'].includes(event.type)) {
    setImmediate(() => {
      performSync().catch((error) => console.error('Webhook sync failed:', error.message));
    });
  } else if (['account.refresh_intent.failed', 'account.refresh_intent.rejected',
    'link.credentials_changed'].includes(event.type)) {
    setImmediate(() => {
      monitorFintocHealth().catch((error) => console.error('Webhook health check failed:', error.message));
    });
  }
}

async function movementsApi(url, res) {
  const today = new Date().toISOString().slice(0, 10);
  const requestedFrom = dateParam(url.searchParams.get('from'), SYNC_START_DATE);
  const from = requestedFrom < SYNC_START_DATE ? SYNC_START_DATE : requestedFrom;
  const to = dateParam(url.searchParams.get('to'), today);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), 1000);
  const flowType = url.searchParams.get('type') || '';
  const category = url.searchParams.get('category') || '';
  const search = (url.searchParams.get('search') || '').slice(0, 100);
  const result = await pool.query(
    `SELECT m.id, m.account_id, a.name AS account_name, m.amount::float8, m.currency,
      m.description, m.user_note, m.subcategory, m.post_date, m.transaction_date, m.pending, m.flow_type, m.category
     FROM movements m JOIN accounts a ON a.id=m.account_id
     WHERE m.post_date::date BETWEEN $1 AND $2
       AND a.purpose<>'excluded'
       AND ($3='' OR m.flow_type=$3)
       AND ($4='' OR m.category=$4)
       AND ($5='' OR m.description ILIKE '%' || $5 || '%'
         OR COALESCE(m.user_note, '') ILIKE '%' || $5 || '%'
         OR COALESCE(m.subcategory, '') ILIKE '%' || $5 || '%'
         OR COALESCE(m.merchant_name, '') ILIKE '%' || $5 || '%')
     ORDER BY m.post_date DESC, m.id DESC LIMIT $6`,
    [from, to, flowType, category, search, limit],
  );
  sendJson(res, 200, { movements: result.rows });
}

async function movementDetailApi(movementId, res) {
  const result = await pool.query(
    `SELECT m.id, m.amount::float8, m.currency, m.description, m.user_note, m.subcategory, m.post_date,
      m.transaction_date, m.pending, m.source_type, m.flow_type, m.category,
      m.reference_id, m.bank_comment, m.sender_name, m.sender_institution,
      m.sender_account_last4, m.recipient_name, m.recipient_institution,
      m.recipient_account_last4, m.balance_after::float8,
      a.name AS account_name, a.number_last4 AS own_account_last4
     FROM movements m JOIN accounts a ON a.id=m.account_id WHERE m.id=$1`,
    [movementId],
  );
  if (!result.rowCount) {
    const error = new Error('Movimiento no encontrado.');
    error.statusCode = 404;
    throw error;
  }
  sendJson(res, 200, { movement: result.rows[0] });
}

async function accountsApi(res) {
  const result = await pool.query(
    `SELECT a.id, a.name, a.official_name, a.number_last4, a.type, a.currency, a.source,
      a.purpose, a.purpose_locked, c.name AS connection_name, c.institution_id,
      current_balance::float8, available_balance::float8, credit_limit::float8,
      refreshed_at, next_refresh, a.refresh_status, removed_from_link, a.updated_at FROM accounts a
      LEFT JOIN fintoc_connections c ON c.id=a.connection_id
      WHERE a.removed_from_link=FALSE ORDER BY a.name`,
  );
  sendJson(res, 200, { accounts: overlayLocalBalances(result.rows, await latestLocalBankSnapshot()) });
}

async function updateAccountPurposeApi(req, accountId, res) {
  const body = await readJson(req);
  const purpose = String(body.purpose || '').trim();
  if (!ACCOUNT_PURPOSES.has(purpose)) {
    const error = new Error('Selecciona un uso válido para la cuenta.');
    error.statusCode = 400;
    throw error;
  }
  const result = await pool.query(
    `UPDATE accounts SET purpose=$2, purpose_locked=TRUE, updated_at=NOW()
     WHERE id=$1 AND removed_from_link=FALSE
     RETURNING id, purpose, connection_id`,
    [accountId, purpose],
  );
  if (!result.rowCount) {
    const error = new Error('Cuenta bancaria no encontrada.');
    error.statusCode = 404;
    throw error;
  }
  let reclassified = 0;
  if (purpose !== 'excluded') {
    const [movements, financialPlan] = await Promise.all([
      pool.query(
        `SELECT m.id, m.amount::float8, m.description, m.merchant_key, c.institution_id
         FROM movements m LEFT JOIN accounts a ON a.id=m.account_id
         LEFT JOIN fintoc_connections c ON c.id=a.connection_id
         WHERE m.account_id=$1 AND m.post_date::date >= $2::date
           AND m.amount<>0 AND COALESCE(m.status,'confirmed') NOT IN ('reversed','manually_reversed','duplicated','removed')
           AND m.category_source NOT IN ('manual','split','rule')`,
        [accountId, SYNC_START_DATE],
      ),
      getFinancialPlan(),
    ]);
    const context = { expectedSalary: Number(financialPlan.expectedSalary) || 0 };
    for (const movement of movements.rows) {
      const classification = classify(Number(movement.amount), movement.description,
        movement.merchant_key, purpose, movement.institution_id, context);
      await pool.query(
        `UPDATE movements SET flow_type=$2, category=$3,
         category_source=CASE WHEN $4 THEN 'pending' ELSE 'agent' END,
         needs_review=$4, classification_confidence=$5, classification_reason=$6,
         suggested_category=$7, updated_at=NOW() WHERE id=$1`,
        [movement.id, classification.flowType, classification.category,
          classification.needsReview, classification.confidence, classification.reason,
          classification.suggestedCategory],
      );
      reclassified += 1;
    }
    await reconcileInternalTransfers();
  }
  sendJson(res, 200, { ok: true, account: result.rows[0], reclassified });
}

async function movementInstitutionsApi(res) {
  const credentials = await getCredentials();
  let institutions = [];
  if (credentials?.secretKey) {
    try {
      const { body } = await fintocRequest(
        '/institutions?country=cl&product=movements',
        credentials.secretKey,
      );
      const rows = Array.isArray(body) ? body : (Array.isArray(body?.data) ? body.data : []);
      institutions = rows
        .filter((institution) => institution?.id && institution?.name
          && (!Array.isArray(institution.products)
            || institution.products.some((product) => product?.name === 'movements')))
        .map((institution) => ({ id: institution.id, name: institution.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    } catch (error) {
      console.warn('No se pudo actualizar el catálogo de instituciones Fintoc:', error.message);
    }
  }
  if (!institutions.length) {
    institutions = CHILE_INSTITUTIONS.map(([id, name]) => ({ id, name }));
  }
  sendJson(res, 200, { institutions, source: credentials?.secretKey && institutions.length ? 'fintoc-or-fallback' : 'fallback' });
}

async function connectionsApi(res) {
  await ensureLegacyConnection();
  const result = await pool.query(
    `SELECT c.id, c.name, c.institution_id, c.purpose, c.active, c.created_at,
      c.link_status, c.refresh_status, c.last_refreshed_at, c.diagnostic_checked_at,
      COUNT(a.id) FILTER (WHERE a.removed_from_link=FALSE)::int AS account_count
     FROM fintoc_connections c LEFT JOIN accounts a ON a.connection_id=c.id
     GROUP BY c.id
     ORDER BY CASE
       WHEN c.purpose='primary' THEN 0
       WHEN c.purpose IN ('savings','savings_transport') THEN 1
       ELSE 2
     END, c.created_at`,
  );
  sendJson(res, 200, { connections: result.rows });
}

async function createConnectionApi(req, res) {
  const body = await readJson(req);
  let credentials = await getCredentials();
  const suppliedSecret = String(body.secretKey || '').trim();
  const linkToken = String(body.linkToken || '').trim();
  const secretKey = credentials?.secretKey || suppliedSecret;
  validateCredentialShape(secretKey, linkToken);
  const existingConnections = await getFintocConnections();
  if (existingConnections.some((connection) => connection.linkToken === linkToken)) {
    const error = new Error('Esta conexión bancaria ya está agregada.');
    error.statusCode = 409;
    throw error;
  }
  const requestedPurpose = String(body.purpose || 'general').trim();
  if (!ACCOUNT_PURPOSES.has(requestedPurpose)) {
    const error = new Error('Selecciona un uso válido para la cuenta.');
    error.statusCode = 400;
    throw error;
  }
  const purpose = accountPurpose(requestedPurpose);
  const [accounts, link] = await Promise.all([
    fetchAccounts({ secretKey, linkToken }),
    fetchLinkStatus({ secretKey, linkToken }),
  ]);
  const institutionId = String(link.institution?.id || body.institutionId || '').trim();
  const institutionName = String(link.institution?.name
    || CHILE_INSTITUTIONS.find(([id]) => id === institutionId)?.[1]
    || 'Institución financiera').trim();
  if (!institutionId) {
    const error = new Error('Fintoc no informó la institución asociada a este Link Token.');
    error.statusCode = 400;
    throw error;
  }
  if (!credentials?.secretKey) {
    await setGlobalSecret(secretKey);
    credentials = { secretKey };
  }
  const connection = {
    id: crypto.randomUUID(),
    name: String(body.name || institutionName).trim().slice(0, 100),
    institution_id: institutionId,
    purpose,
    linkToken,
  };
  await pool.query(
    `INSERT INTO fintoc_connections (id, name, institution_id, purpose, link_token_encrypted)
     VALUES ($1,$2,$3,$4,$5)`,
    [connection.id, connection.name, connection.institution_id, connection.purpose, encrypt(linkToken)],
  );
  try {
    const sync = await performSync();
    sendJson(res, 201, { ok: true, accountsValidated: accounts.length, sync });
  } catch (error) {
    await pool.query(`DELETE FROM fintoc_connections WHERE id=$1`, [connection.id]);
    throw error;
  }
}

async function updateConnectionApi(req, connectionId, res) {
  const body = await readJson(req);
  const credentials = await getCredentials();
  if (!credentials?.secretKey) {
    const error = new Error('Configura primero la Secret Key de Fintoc.');
    error.statusCode = 409;
    throw error;
  }
  const linkToken = String(body.linkToken || '').trim();
  validateCredentialShape(credentials.secretKey, linkToken);
  const connection = await pool.query(
    `SELECT id, name FROM fintoc_connections WHERE id=$1`,
    [connectionId],
  );
  if (!connection.rowCount) {
    const error = new Error('Conexión bancaria no encontrada.');
    error.statusCode = 404;
    throw error;
  }
  const existingConnections = await getFintocConnections();
  if (existingConnections.some((item) => item.id !== connectionId && item.linkToken === linkToken)) {
    const error = new Error('Ese Link Token ya pertenece a otra conexión.');
    error.statusCode = 409;
    throw error;
  }
  const connectionCredentials = { secretKey: credentials.secretKey, linkToken };
  const [accounts, link] = await Promise.all([
    fetchAccounts(connectionCredentials),
    fetchLinkStatus(connectionCredentials),
  ]);
  await pool.query(
    `UPDATE fintoc_connections SET link_token_encrypted=$2, active=TRUE,
     link_status=$3, refresh_status=$4, last_refreshed_at=$5,
     diagnostic_checked_at=NOW(), refresh_capability='unknown',
     refresh_capability_checked_at=NULL, last_refresh_request_at=NULL,
     health_alert_key=NULL, health_alerted_at=NULL, last_health_error=NULL,
     updated_at=NOW() WHERE id=$1`,
    [connectionId, encrypt(linkToken), link.status || null, link.refresh_status || null,
      link.last_time_refreshed || null],
  );
  const sync = await performSync();
  sendJson(res, 200, { ok: true, name: connection.rows[0].name,
    accountsValidated: accounts.length, sync });
}

async function connectionWidgetConfigApi(connectionId, res) {
  const [publicKey, credentials] = await Promise.all([getPaymentPublicKey(), getCredentials()]);
  if (!publicKey || !credentials?.secretKey) {
    const error = new Error('Falta configurar la Public Key de Fintoc.');
    error.statusCode = 409;
    throw error;
  }
  const result = await pool.query(
    `SELECT id, name, institution_id
     FROM fintoc_connections WHERE id=$1 AND active=TRUE`,
    [connectionId],
  );
  if (!result.rowCount) {
    const error = new Error('Conexión bancaria no encontrada.');
    error.statusCode = 404;
    throw error;
  }
  const connection = result.rows[0];
  const intent = await fintocApiRequest('/v1/link_intents', credentials.secretKey, {
    method: 'POST',
    body: { product: 'movements', country: 'cl', holder_type: 'individual' },
  });
  if (!intent?.widget_token) throw new Error('Fintoc no entregó un token para iniciar la vinculación.');
  await pool.query(
    `UPDATE fintoc_connections SET pending_intent_id=$2,
     pending_exchange_token_encrypted=NULL, pending_exchange_error=NULL,
     pending_exchange_expires_at=$3, updated_at=NOW() WHERE id=$1`,
    [connectionId, intent.id || null, intent.exchange_token_expires_at || null],
  );
  sendJson(res, 200, {
    publicKey,
    widgetToken: intent.widget_token,
    institutionId: connection.institution_id,
    name: connection.name,
  });
}

async function exchangeConnectionApi(req, connectionId, res) {
  const body = await readJson(req);
  const exchangeToken = String(body.exchangeToken || '').trim();
  if (!exchangeToken.startsWith('li_') || exchangeToken.length < 30) {
    const error = new Error('Fintoc no entregó un Exchange Token válido.');
    error.statusCode = 400;
    throw error;
  }
  const credentials = await getCredentials();
  if (!credentials?.secretKey) {
    const error = new Error('Falta la Secret Key de Fintoc.');
    error.statusCode = 409;
    throw error;
  }
  const oldResult = await pool.query(
    `SELECT id, name, institution_id, link_token_encrypted, sync_since
     FROM fintoc_connections WHERE id=$1 AND active=TRUE`,
    [connectionId],
  );
  if (!oldResult.rowCount) {
    const error = new Error('Conexión bancaria no encontrada.');
    error.statusCode = 404;
    throw error;
  }
  const oldConnection = oldResult.rows[0];
  await pool.query(
    `UPDATE fintoc_connections SET pending_exchange_token_encrypted=$2,
     pending_exchange_expires_at=COALESCE(pending_exchange_expires_at, NOW()+INTERVAL '30 minutes'),
     pending_exchange_error=NULL, updated_at=NOW() WHERE id=$1`,
    [connectionId, encrypt(exchangeToken)],
  );
  const oldToken = decrypt(oldConnection.link_token_encrypted);
  const exchangeQuery = new URLSearchParams({ exchange_token: exchangeToken });
  let newLink;
  try {
    newLink = await fintocApiRequest(
      `/v1/links/exchange?${exchangeQuery}`,
      credentials.secretKey,
    );
  } catch (error) {
    await pool.query(
      `UPDATE fintoc_connections SET pending_exchange_error=$2, updated_at=NOW() WHERE id=$1`,
      [connectionId, String(error.message).slice(0, 300)],
    );
    throw error;
  }
  const newToken = String(newLink?.link_token || '').trim();
  validateCredentialShape(credentials.secretKey, newToken);
  const expectedInstitution = oldConnection.institution_id || null;
  const newInstitution = newLink.institution?.id || null;
  if (expectedInstitution && newInstitution && expectedInstitution !== newInstitution) {
    const error = new Error(`Seleccionaste otro banco. Esta conexión corresponde a ${expectedInstitution}.`);
    error.statusCode = 400;
    throw error;
  }
  // El Link Token puede rotar en el mismo instante en que Fintoc completa el
  // intercambio. Persistirlo antes de cualquier otra llamada evita perderlo si
  // el token anterior ya fue invalidado o una sincronización posterior falla.
  await pool.query(
    `UPDATE fintoc_connections SET previous_link_token_encrypted=link_token_encrypted,
     link_token_encrypted=$2, institution_id=COALESCE($3,institution_id),
     link_status=$4, refresh_status=$5, last_refreshed_at=$6,
     refresh_capability='unknown', refresh_capability_checked_at=NULL,
     last_refresh_request_at=NULL, health_alert_key=NULL, health_alerted_at=NULL,
     last_health_error=NULL, pending_intent_id=NULL,
     pending_exchange_token_encrypted=NULL, pending_exchange_expires_at=NULL,
     pending_exchange_error=NULL, updated_at=NOW() WHERE id=$1`,
    [connectionId, encrypt(newToken), newInstitution, newLink.status || 'active',
      newLink.refresh_status || 'refreshing', newLink.last_time_refreshed || null],
  );
  const newAccounts = Array.isArray(newLink.accounts)
    ? newLink.accounts : await fetchAccounts({ secretKey: credentials.secretKey, linkToken: newToken });
  if (!newAccounts.length) throw new Error('La nueva conexión no contiene cuentas bancarias.');

  const [cutoffResult, oldAccountsResult] = await Promise.all([
    pool.query(
      `SELECT COALESCE((MAX(m.post_date)::date - 7), $2::date) AS sync_since
       FROM movements m JOIN accounts a ON a.id=m.account_id WHERE a.connection_id=$1`,
      [connectionId, FINTOC_HISTORY_START_DATE],
    ),
    pool.query(`SELECT id FROM accounts WHERE connection_id=$1`, [connectionId]),
  ]);
  const syncSince = cutoffResult.rows[0].sync_since;
  const oldAccountIds = oldAccountsResult.rows.map((row) => row.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE accounts SET removed_from_link=TRUE, updated_at=NOW() WHERE connection_id=$1`,
      [connectionId],
    );
    await client.query(
      `UPDATE fintoc_connections SET sync_since=$2, updated_at=NOW() WHERE id=$1`,
      [connectionId, syncSince],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  try {
    const sync = await performSync();
    const deduplicated = await pool.query(
      `DELETE FROM movements old_m USING accounts old_a, movements new_m, accounts new_a
       WHERE old_m.account_id=old_a.id AND new_m.account_id=new_a.id
         AND old_a.connection_id=$1 AND new_a.connection_id=$1
         AND old_a.removed_from_link=TRUE AND new_a.removed_from_link=FALSE
         AND old_m.id<>new_m.id AND old_m.amount=new_m.amount
         AND old_m.post_date::date=new_m.post_date::date
         AND old_m.transaction_date IS NOT DISTINCT FROM new_m.transaction_date
         AND LOWER(COALESCE(old_m.description,''))=LOWER(COALESCE(new_m.description,''))`,
      [connectionId],
    );
    let oldLinkDeactivated = false;
    try {
      await fintocApiRequest(
        `/v1/links/${encodeURIComponent(oldToken)}`,
        credentials.secretKey,
        { method: 'PATCH', body: { active: false } },
      );
      oldLinkDeactivated = true;
    } catch (error) {
      console.error(`Old Fintoc link could not be deactivated (${oldConnection.name}):`, error.message);
    }
    sendJson(res, 200, { ok: true, name: oldConnection.name,
      accountsValidated: newAccounts.length, deduplicated: deduplicated.rowCount,
      oldLinkDeactivated, sync });
  } catch (error) {
    await pool.query(
      `UPDATE fintoc_connections SET last_health_error=$2, updated_at=NOW() WHERE id=$1`,
      [connectionId, String(error.message).slice(0, 300)],
    );
    if (oldAccountIds.length) {
      await pool.query(
        `UPDATE accounts SET removed_from_link=FALSE WHERE id=ANY($1::text[])`,
        [oldAccountIds],
      );
    }
    throw error;
  }
}

async function retryPendingExchangeApi(connectionId, res) {
  const result = await pool.query(
    `SELECT pending_exchange_token_encrypted, pending_exchange_expires_at
     FROM fintoc_connections WHERE id=$1`,
    [connectionId],
  );
  if (!result.rowCount || !result.rows[0].pending_exchange_token_encrypted) {
    const error = new Error('No existe un intercambio pendiente para esta conexión.');
    error.statusCode = 409;
    throw error;
  }
  if (result.rows[0].pending_exchange_expires_at
      && new Date(result.rows[0].pending_exchange_expires_at).getTime() < Date.now()) {
    const error = new Error('El Exchange Token expiró. Inicia nuevamente la vinculación.');
    error.statusCode = 409;
    throw error;
  }
  const exchangeToken = decrypt(result.rows[0].pending_exchange_token_encrypted);
  const retryRequest = Readable.from([Buffer.from(JSON.stringify({ exchangeToken }))]);
  await exchangeConnectionApi(retryRequest, connectionId, res);
}

async function configStatusApi(res) {
  const [credentials, lastRun, reviewCount, observedSalaryDates, financialPlan, connectionHealth] = await Promise.all([
    getCredentials(),
    pool.query(`SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 1`),
    pool.query(
      `SELECT COUNT(*)::int AS count,
        COUNT(*) FILTER (WHERE post_date >= CURRENT_DATE - 7)::int AS recent_count
       FROM movements m JOIN accounts a ON a.id=m.account_id
       WHERE m.needs_review=TRUE AND m.post_date::date >= $1::date AND a.purpose<>'excluded'`,
      [SYNC_START_DATE],
    ),
    getObservedSalaryDates(),
    getFinancialPlan(),
    pool.query(
      `SELECT c.id, c.name, c.institution_id, c.purpose, c.link_status, c.refresh_status,
        c.refresh_capability, c.last_refresh_request_at, c.last_health_error,
        (c.pending_exchange_token_encrypted IS NOT NULL) AS has_pending_exchange,
        c.pending_exchange_expires_at, c.pending_exchange_error,
        (c.purpose IN ('primary','savings','savings_transport')) AS is_essential,
        EXISTS(SELECT 1 FROM accounts primary_account
          WHERE primary_account.connection_id=c.id AND primary_account.purpose='primary'
            AND primary_account.removed_from_link=FALSE) AS is_primary,
        COALESCE(c.last_refreshed_at, MAX(a.refreshed_at)) AS last_refreshed_at,
        EXTRACT(EPOCH FROM (NOW() - COALESCE(c.last_refreshed_at, MAX(a.refreshed_at)))) / 86400 AS stale_days
       FROM fintoc_connections c LEFT JOIN accounts a ON a.connection_id=c.id
       WHERE c.active=TRUE GROUP BY c.id
       ORDER BY CASE
         WHEN c.purpose='primary' THEN 0
         WHEN c.purpose IN ('savings','savings_transport') THEN 1
         ELSE 2
       END, c.created_at`,
    ),
  ]);
  const currentSalaryCalendar = salaryCalendarForRule(
    todayInTimezone(), observedSalaryDates, financialPlan.paydayRule,
  );
  sendJson(res, 200, {
    configured: Boolean(credentials),
    syncing: Boolean(syncPromise),
    startDate: SYNC_START_DATE,
    schedule: SYNC_CRON,
    healthSchedule: FINTOC_HEALTH_CRON,
    staleHours: FINTOC_STALE_HOURS,
    lastRun: lastRun.rows[0] || null,
    reviewCount: reviewCount.rows[0].count,
    recentReviewCount: reviewCount.rows[0].recent_count,
    salaryDates: observedSalaryDates,
    salaryCalendar: currentSalaryCalendar,
    connections: connectionHealth.rows.map((connection) => ({
      ...connection,
      stale_days: connection.stale_days === null ? null : Number(connection.stale_days),
    })),
  });
}

async function reviewApi(url, res) {
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 500);
  const result = await pool.query(
    `SELECT m.id, m.amount::float8, m.currency, m.description, m.user_note, m.subcategory, m.post_date,
      m.description_key, m.merchant_key, m.merchant_name, m.suggested_category,
      m.classification_confidence::float8, m.classification_reason, a.name AS account_name
     FROM movements m JOIN accounts a ON a.id=m.account_id
     WHERE m.needs_review=TRUE AND m.post_date::date >= $1::date AND a.purpose<>'excluded'
     ORDER BY m.post_date DESC, m.id DESC LIMIT $2`,
    [SYNC_START_DATE, limit],
  );
  sendJson(res, 200, { movements: result.rows });
}

async function updateCardBillingStatusApi(req, movementId, res) {
  const body = await readJson(req);
  const billingStatus = String(body.billingStatus || '');
  if (!['billed', 'unbilled'].includes(billingStatus)) {
    const error = new Error('El estado debe ser facturado o por facturar.');
    error.statusCode = 400;
    throw error;
  }
  const result = await pool.query(
    `UPDATE movements m SET billing_status=$2, updated_at=NOW()
     FROM accounts a
     WHERE m.id=$1 AND a.id=m.account_id AND a.type='credit_card'
     RETURNING m.id`,
    [movementId, billingStatus],
  );
  if (!result.rowCount) {
    const error = new Error('El movimiento de tarjeta no existe.');
    error.statusCode = 404;
    throw error;
  }
  sendJson(res, 200, { ok: true, id: movementId, billingStatus });
}

async function categorizeApi(req, movementId, res) {
  const body = await readJson(req);
  const category = String(body.category || '').trim().slice(0, 80);
  const hasSubcategory = Object.prototype.hasOwnProperty.call(body, 'subcategory');
  const subcategory = hasSubcategory ? (String(body.subcategory || '').trim().slice(0, 80) || null) : undefined;
  const hasNote = Object.prototype.hasOwnProperty.call(body, 'note');
  const userNote = hasNote ? (String(body.note || '').trim().slice(0, 240) || null) : undefined;
  const applySimilar = body.applySimilar !== false;
  if (!category) {
    const error = new Error('Selecciona una categoría.');
    error.statusCode = 400;
    throw error;
  }
  if (normalizeText(category) === 'sin clasificar') {
    const error = new Error('Usa “Dejar para después” si todavía no sabes la categoría.');
    error.statusCode = 400;
    throw error;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const movement = await client.query(
      `SELECT id, description_key, merchant_key, amount::float8, user_note, subcategory FROM movements WHERE id=$1 FOR UPDATE`,
      [movementId],
    );
    if (!movement.rowCount) {
      const error = new Error('El movimiento ya no existe.');
      error.statusCode = 404;
      throw error;
    }
    const descriptionKey = movement.rows[0].description_key;
    const merchantKey = movement.rows[0].merchant_key;
    const isExpense = Number(movement.rows[0].amount) < 0;
    const nextNote = hasNote ? userNote : movement.rows[0].user_note;
    const nextSubcategory = hasSubcategory ? subcategory : movement.rows[0].subcategory;
    await client.query(
      `UPDATE movements SET category=$2,
       subcategory=$3,
       user_note=$4,
       category_source=CASE WHEN split_original_amount IS NOT NULL THEN 'split' ELSE 'manual' END,
       needs_review=FALSE,
       classification_confidence=1, classification_reason='Clasificado por ti', suggested_category=NULL, updated_at=NOW()
       WHERE id=$1`,
      [movementId, category, nextSubcategory, nextNote],
    );
    let affected = 1;
    if (applySimilar && descriptionKey) {
      await client.query(
        `INSERT INTO category_rules (description_key, category, subcategory, updated_at)
         VALUES ($1,$2,$3,NOW())
         ON CONFLICT (description_key) DO UPDATE SET category=EXCLUDED.category,
           subcategory=COALESCE(EXCLUDED.subcategory, category_rules.subcategory),
           updated_at=NOW()`,
        [descriptionKey, category, nextSubcategory],
      );
      const similar = await client.query(
        `UPDATE movements SET category=$2,
         subcategory=CASE WHEN $5::text IS NOT NULL THEN $5 ELSE subcategory END,
         category_source=CASE WHEN split_original_amount IS NOT NULL THEN 'split' ELSE 'manual' END,
         needs_review=FALSE,
         classification_confidence=1, classification_reason='Clasificado por ti', suggested_category=NULL, updated_at=NOW()
         WHERE (CASE WHEN $4::boolean THEN amount < 0 ELSE amount > 0 END)
           AND COALESCE(source_type,'')<>'split_shared'
           AND (description_key=$1::text OR ($3::text IS NOT NULL AND LENGTH($3::text)>=4
           AND $3::text NOT IN ('compra nacional','compra internacional') AND merchant_key=$3::text))
         RETURNING id`,
        [descriptionKey, category, merchantKey, isExpense, nextSubcategory],
      );
      affected = similar.rowCount;
    }
    await client.query('COMMIT');
    sendJson(res, 200, { ok: true, affected, category, subcategory: nextSubcategory, note: nextNote });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function splitApi(req, movementId, res) {
  const body = await readJson(req);
  const userAmount = Math.round(Number(body.userAmount));
  const category = String(body.category || 'Otros gastos').trim().slice(0, 80) || 'Otros gastos';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT * FROM movements WHERE id=$1 AND amount<0 AND COALESCE(source_type,'')<>'split_shared' FOR UPDATE`,
      [movementId],
    );
    if (!result.rowCount) {
      const error = new Error('El gasto que intentas dividir no existe.');
      error.statusCode = 404;
      throw error;
    }
    const movement = result.rows[0];
    const originalAmount = Math.round(Math.abs(Number(movement.split_original_amount || movement.amount)));
    if (!Number.isSafeInteger(userAmount) || userAmount <= 0 || userAmount > originalAmount) {
      const error = new Error(`Tu parte debe estar entre $1 y $${originalAmount.toLocaleString('es-CL')}.`);
      error.statusCode = 400;
      throw error;
    }
    const sharedAmount = originalAmount - userAmount;
    const sharedId = `split_shared_${movementId}`;
    await client.query(`DELETE FROM movements WHERE id=$1`, [sharedId]);
    await client.query(
      `UPDATE movements SET amount=$2, category=$3, category_source='split', needs_review=FALSE,
       suggested_category=NULL, classification_confidence=1,
       classification_reason='Gasto dividido por ti', split_original_amount=$4,
       split_user_amount=$5, updated_at=NOW() WHERE id=$1`,
      [movementId, -userAmount, category, -originalAmount, -userAmount],
    );
    if (sharedAmount > 0) {
      await client.query(
        `INSERT INTO movements (
          id, account_id, amount, currency, description, post_date, transaction_date,
          pending, source_type, flow_type, category, category_source, needs_review,
          description_key, reference_id, bank_comment, merchant_key, merchant_name,
          classification_confidence, classification_reason, suggested_category,
          split_original_amount, split_user_amount, updated_at, synced_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE,'split_shared','Gasto','Gasto Compartido',
          'split',FALSE,$8,$9,$10,$11,$12,1,'Parte pagada por otra persona',NULL,$13,$14,NOW(),NOW())`,
        [sharedId, movement.account_id, -sharedAmount, movement.currency,
          `${movement.description || 'Gasto'} · parte compartida`, movement.post_date,
          movement.transaction_date, `${movement.description_key || ''} parte compartida`,
          movement.reference_id, movement.bank_comment, movement.merchant_key,
          movement.merchant_name, -originalAmount, -userAmount],
      );
    }
    await client.query('COMMIT');
    sendJson(res, 200, { ok: true, originalAmount, userAmount, sharedAmount, category });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function staticFile(url, res) {
  const requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const filePath = path.resolve(PUBLIC_DIR, requested);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`) && filePath !== path.join(PUBLIC_DIR, 'index.html')) {
    sendJson(res, 403, { error: 'Ruta no permitida.' });
    return;
  }
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
  }[path.extname(filePath)] || 'application/octet-stream';
  try {
    const data = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch (error) {
    if (error.code === 'ENOENT') sendJson(res, 404, { error: 'No encontrado.' });
    else throw error;
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' https://js.fintoc.com; connect-src 'self' https://*.fintoc.com; frame-src https://*.fintoc.com",
  );
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      await pool.query('SELECT 1');
      sendJson(res, 200, { status: 'ok' });
    } else if (req.method === 'GET' && url.pathname === '/api/config/status') {
      await configStatusApi(res);
    } else if (req.method === 'POST' && url.pathname === '/api/config/fintoc') {
      const body = await readJson(req);
      const currentCredentials = await getCredentials();
      const secretKey = String(body.secretKey || '').trim() || currentCredentials?.secretKey || '';
      const linkToken = String(body.linkToken || '').trim();
      validateCredentialShape(secretKey, linkToken);
      const requestedPurpose = String(body.purpose || 'primary').trim();
      if (!ACCOUNT_PURPOSES.has(requestedPurpose)) {
        const error = new Error('Selecciona un uso válido para la cuenta.');
        error.statusCode = 400;
        throw error;
      }
      const [accounts, link] = await Promise.all([
        fetchAccounts({ secretKey, linkToken }),
        fetchLinkStatus({ secretKey, linkToken }),
      ]);
      const institutionId = link.institution?.id || null;
      const connectionName = String(body.name || link.institution?.name || 'Cuenta principal')
        .trim().slice(0, 100);
      await setCredentials(secretKey, linkToken);
      await savePrimaryConnection(linkToken, {
        institutionId,
        name: connectionName,
        purpose: requestedPurpose,
      });
      const sync = await performSync();
      sendJson(res, 200, {
        ok: true,
        accountsValidated: accounts.length,
        institution: link.institution || null,
        sync,
      });
    } else if (req.method === 'GET' && url.pathname === '/api/connections') {
      await connectionsApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/fintoc/institutions') {
      await movementInstitutionsApi(res);
    } else if (req.method === 'POST' && url.pathname === '/api/connections') {
      await createConnectionApi(req, res);
    } else if (req.method === 'GET' && /^\/api\/connections\/[^/]+\/widget-config$/.test(url.pathname)) {
      await connectionWidgetConfigApi(decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'POST' && /^\/api\/connections\/[^/]+\/exchange$/.test(url.pathname)) {
      await exchangeConnectionApi(req, decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'POST' && /^\/api\/connections\/[^/]+\/retry-exchange$/.test(url.pathname)) {
      await retryPendingExchangeApi(decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'PUT' && /^\/api\/connections\/[^/]+$/.test(url.pathname)) {
      await updateConnectionApi(req, decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'POST' && url.pathname === '/api/sync') {
      const result = await performSync();
      sendJson(res, 200, { ok: true, ...result });
    } else if (req.method === 'POST' && url.pathname === '/api/fintoc/refresh') {
      await requestOnDemandRefreshApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/summary') {
      await summaryApi(url, res);
    } else if (req.method === 'GET' && url.pathname === '/api/movements') {
      await movementsApi(url, res);
    } else if (req.method === 'GET' && /^\/api\/movements\/[^/]+$/.test(url.pathname)) {
      await movementDetailApi(decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'PATCH' && /^\/api\/movements\/[^/]+\/billing-status$/.test(url.pathname)) {
      await updateCardBillingStatusApi(req, decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'GET' && url.pathname === '/api/accounts') {
      await accountsApi(res);
    } else if (req.method === 'PATCH' && /^\/api\/accounts\/[^/]+\/purpose$/.test(url.pathname)) {
      await updateAccountPurposeApi(req, decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'GET' && url.pathname === '/api/cashflow') {
      await cashflowApi(url, res);
    } else if (req.method === 'POST' && url.pathname === '/api/cashflow/plan') {
      await saveCashflowPlanApi(req, res);
    } else if (req.method === 'GET' && url.pathname === '/api/plan') {
      await planApi(res);
    } else if (req.method === 'POST' && url.pathname === '/api/plan') {
      await savePlanApi(req, res);
    } else if (req.method === 'GET' && url.pathname === '/api/goals') {
      await goalsApi(res);
    } else if (req.method === 'PUT' && /^\/api\/goals\/[^/]+$/.test(url.pathname)) {
      await saveGoalApi(req, decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'GET' && url.pathname === '/api/agent/status') {
      await agentStatusApi(res);
    } else if (req.method === 'POST' && url.pathname === '/api/agent/reprocess') {
      await reprocessAgentApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/cards') {
      await cardsDashboardApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/cards/statements') {
      await cardStatementHistoryApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/bank-sync/santander/status') {
      await localBankStatusApi(res);
    } else if (req.method === 'POST' && url.pathname === '/api/bank-sync/santander/request') {
      await localBankRequestApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/bank-sync/santander/job') {
      await localBankWorkerApi(req, res, true);
    } else if (req.method === 'POST' && url.pathname === '/api/bank-sync/santander') {
      await localBankWorkerApi(req, res);
    } else if (req.method === 'POST' && url.pathname === '/api/cards') {
      await createCardApi(req, res);
    } else if (req.method === 'POST' && url.pathname === '/api/cards/import') {
      await importCardTransactionsApi(req, res);
    } else if (req.method === 'POST' && url.pathname === '/api/cards/parse-statement') {
      await parseCardStatementApi(req, res);
    } else if (req.method === 'POST' && /^\/api\/cards\/[^/]+\/schedule-payment$/.test(url.pathname)) {
      await scheduleCardPaymentApi(req, decodeURIComponent(url.pathname.split('/')[3]), res);
    } else if (req.method === 'GET' && url.pathname === '/api/payments') {
      await paymentsDashboardApi(res);
    } else if (req.method === 'GET' && url.pathname === '/api/payments/institutions') {
      sendJson(res, 200, { institutions: CHILE_INSTITUTIONS.map(([id, name]) => ({ id, name })) });
    } else if (req.method === 'POST' && url.pathname === '/api/payments/config') {
      await savePaymentConfigApi(req, res);
    } else if (req.method === 'POST' && url.pathname === '/api/payments/recipients') {
      await createRecipientApi(req, res);
    } else if (req.method === 'POST' && url.pathname === '/api/payments/schedules') {
      await createScheduleApi(req, res);
    } else if (req.method === 'POST' && /^\/api\/payments\/schedules\/[^/]+\/prepare$/.test(url.pathname)) {
      await preparePaymentApi(decodeURIComponent(url.pathname.split('/')[4]), res);
    } else if (req.method === 'POST' && /^\/api\/payments\/schedules\/[^/]+\/toggle$/.test(url.pathname)) {
      await toggleScheduleApi(req, decodeURIComponent(url.pathname.split('/')[4]), res);
    } else if (req.method === 'POST' && /^\/api\/payments\/attempts\/[^/]+\/refresh$/.test(url.pathname)) {
      await refreshPaymentApi(decodeURIComponent(url.pathname.split('/')[4]), res);
    } else if (req.method === 'POST' && url.pathname === '/api/webhooks/fintoc') {
      await webhookApi(req, res);
    } else if (req.method === 'GET' && url.pathname === '/api/review') {
      await reviewApi(url, res);
    } else if (req.method === 'POST' && /^\/api\/movements\/[^/]+\/category$/.test(url.pathname)) {
      const movementId = decodeURIComponent(url.pathname.split('/')[3]);
      await categorizeApi(req, movementId, res);
    } else if (req.method === 'POST' && /^\/api\/movements\/[^/]+\/split$/.test(url.pathname)) {
      const movementId = decodeURIComponent(url.pathname.split('/')[3]);
      await splitApi(req, movementId, res);
    } else if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
      await staticFile(url, res);
    } else {
      sendJson(res, 404, { error: 'Endpoint no encontrado.' });
    }
  } catch (error) {
    const statusCode = Number(error.statusCode) || 500;
    if (statusCode >= 500) console.error('Request failed:', error.message);
    sendJson(res, statusCode, { error: error.message, code: error.code || 'request_failed' });
  }
});

async function start() {
  let databaseReady = false;
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      databaseReady = true;
      break;
    } catch (error) {
      if (attempt === 30) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  if (!databaseReady) throw new Error('PostgreSQL no estuvo disponible a tiempo.');
  const schema = await fs.readFile(SCHEMA_FILE, 'utf8');
  await pool.query(schema);
  await runMigrations();
  cron.schedule(SYNC_CRON, () => {
    performSync(true).catch((error) => console.error('Daily sync failed:', error.message));
  }, { timezone: TIMEZONE });
  cron.schedule(FINTOC_HEALTH_CRON, () => {
    monitorFintocHealth().catch((error) => console.error('Fintoc health monitor failed:', error.message));
  }, { timezone: TIMEZONE });
  cron.schedule(PAYMENT_CRON, () => {
    processDuePayments().catch((error) => console.error('Payment scheduler failed:', error.message));
  }, { timezone: TIMEZONE });
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FinSys dashboard listening on port ${PORT}`);
  });
  setTimeout(async () => {
    if (await getCredentials()) {
      performSync().catch((error) => console.error('Startup sync failed:', error.message));
    }
  }, 10_000).unref();
  setTimeout(() => {
    processDuePayments().catch((error) => console.error('Initial payment scheduler failed:', error.message));
  }, 15_000).unref();
  setTimeout(() => {
    monitorFintocHealth().catch((error) => console.error('Initial Fintoc health check failed:', error.message));
  }, 20_000).unref();
}

start().catch((error) => {
  console.error('Unable to start FinSys:', error.message);
  process.exit(1);
});

async function shutdown() {
  server.close();
  await pool.end();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
