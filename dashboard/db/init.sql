CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  encrypted_value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fintoc_connections (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  institution_id TEXT,
  purpose TEXT NOT NULL DEFAULT 'general'
    CHECK (purpose IN ('primary', 'general', 'savings', 'transport', 'savings_transport', 'excluded')),
  link_token_encrypted TEXT NOT NULL,
  previous_link_token_encrypted TEXT,
  sync_since DATE,
  pending_intent_id TEXT,
  pending_exchange_token_encrypted TEXT,
  pending_exchange_expires_at TIMESTAMPTZ,
  pending_exchange_error TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  link_status TEXT,
  refresh_status TEXT,
  last_refreshed_at TIMESTAMPTZ,
  diagnostic_checked_at TIMESTAMPTZ,
  last_refresh_request_at TIMESTAMPTZ,
  refresh_capability TEXT NOT NULL DEFAULT 'unknown',
  refresh_capability_checked_at TIMESTAMPTZ,
  health_alert_key TEXT,
  health_alerted_at TIMESTAMPTZ,
  last_health_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS link_status TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS refresh_status TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS last_refreshed_at TIMESTAMPTZ;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS diagnostic_checked_at TIMESTAMPTZ;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS last_refresh_request_at TIMESTAMPTZ;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS refresh_capability TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS refresh_capability_checked_at TIMESTAMPTZ;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS health_alert_key TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS health_alerted_at TIMESTAMPTZ;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS last_health_error TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS previous_link_token_encrypted TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS sync_since DATE;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS pending_intent_id TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS pending_exchange_token_encrypted TEXT;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS pending_exchange_expires_at TIMESTAMPTZ;
ALTER TABLE fintoc_connections ADD COLUMN IF NOT EXISTS pending_exchange_error TEXT;

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT,
  official_name TEXT,
  number_last4 TEXT,
  type TEXT,
  currency TEXT NOT NULL DEFAULT 'CLP',
  current_balance NUMERIC(18, 2),
  available_balance NUMERIC(18, 2),
  credit_limit NUMERIC(18, 2),
  refreshed_at TIMESTAMPTZ,
  next_refresh TIMESTAMPTZ,
  refresh_status TEXT,
  removed_from_link BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'fintoc',
  connection_id UUID REFERENCES fintoc_connections(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL DEFAULT 'general',
  purpose_locked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'fintoc';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS connection_id UUID REFERENCES fintoc_connections(id) ON DELETE SET NULL;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'general';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS purpose_locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS next_refresh TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS refresh_status TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS removed_from_link BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS movements (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount NUMERIC(18, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'CLP',
  description TEXT,
  -- Fintoc entrega post_date como fecha contable, no como instante. Usar DATE
  -- evita que la medianoche UTC retroceda un día al convertirla a hora chilena.
  post_date DATE NOT NULL,
  transaction_date TIMESTAMPTZ,
  pending BOOLEAN NOT NULL DEFAULT FALSE,
  source_type TEXT,
  flow_type TEXT NOT NULL,
  category TEXT NOT NULL,
  category_source TEXT NOT NULL DEFAULT 'auto',
  needs_review BOOLEAN NOT NULL DEFAULT FALSE,
  description_key TEXT,
  reference_id TEXT,
  bank_comment TEXT,
  sender_name TEXT,
  sender_institution TEXT,
  sender_account_last4 TEXT,
  recipient_name TEXT,
  recipient_institution TEXT,
  recipient_account_last4 TEXT,
  balance_after NUMERIC(18, 2),
  raw_encrypted TEXT,
  merchant_key TEXT,
  merchant_name TEXT,
  classification_confidence NUMERIC(4, 3),
  classification_reason TEXT,
  suggested_category TEXT,
  billing_status TEXT CHECK (billing_status IN ('billed', 'unbilled')),
  split_original_amount NUMERIC(18, 2),
  split_user_amount NUMERIC(18, 2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE movements ADD COLUMN IF NOT EXISTS category_source TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE movements ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS description_key TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS reference_id TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS bank_comment TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS sender_institution TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS sender_account_last4 TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS recipient_name TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS recipient_institution TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS recipient_account_last4 TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS balance_after NUMERIC(18, 2);
ALTER TABLE movements ADD COLUMN IF NOT EXISTS raw_encrypted TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS merchant_key TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS merchant_name TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS classification_confidence NUMERIC(4, 3);
ALTER TABLE movements ADD COLUMN IF NOT EXISTS classification_reason TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS suggested_category TEXT;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS billing_status TEXT
  CHECK (billing_status IN ('billed', 'unbilled'));
ALTER TABLE movements ADD COLUMN IF NOT EXISTS split_original_amount NUMERIC(18, 2);
ALTER TABLE movements ADD COLUMN IF NOT EXISTS split_user_amount NUMERIC(18, 2);

CREATE TABLE IF NOT EXISTS category_rules (
  description_key TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id BIGSERIAL PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  accounts_count INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS payment_recipients (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  holder_id_encrypted TEXT NOT NULL,
  account_number_encrypted TEXT NOT NULL,
  account_last4 TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('checking_account', 'sight_account')),
  institution_id TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_cards (
  id UUID PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  last4 TEXT NOT NULL,
  credit_limit BIGINT,
  closing_day INTEGER CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER CHECK (due_day BETWEEN 1 AND 31),
  statement_date DATE,
  payment_recipient_id UUID REFERENCES payment_recipients(id) ON DELETE SET NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_schedules (
  id UUID PRIMARY KEY,
  recipient_id UUID NOT NULL REFERENCES payment_recipients(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'CLP' CHECK (currency = 'CLP'),
  frequency TEXT NOT NULL CHECK (frequency IN ('once', 'monthly')),
  next_run DATE NOT NULL,
  auto_prepare BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_attempts (
  id UUID PRIMARY KEY,
  schedule_id UUID NOT NULL REFERENCES payment_schedules(id) ON DELETE CASCADE,
  scheduled_for DATE NOT NULL,
  amount BIGINT NOT NULL,
  status TEXT NOT NULL,
  fintoc_checkout_id TEXT,
  redirect_url_encrypted TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE(schedule_id, scheduled_for)
);

CREATE TABLE IF NOT EXISTS fintoc_webhook_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_movements_post_date ON movements(post_date DESC);
CREATE INDEX IF NOT EXISTS idx_movements_category ON movements(category);
CREATE INDEX IF NOT EXISTS idx_movements_flow_type ON movements(flow_type);
CREATE INDEX IF NOT EXISTS idx_movements_account_id ON movements(account_id);
CREATE INDEX IF NOT EXISTS idx_movements_needs_review ON movements(needs_review) WHERE needs_review = TRUE;
CREATE INDEX IF NOT EXISTS idx_movements_merchant_key ON movements(merchant_key);
CREATE INDEX IF NOT EXISTS idx_payment_schedules_due ON payment_schedules(next_run) WHERE active = TRUE;
CREATE INDEX IF NOT EXISTS idx_payment_attempts_status ON payment_attempts(status, created_at DESC);
