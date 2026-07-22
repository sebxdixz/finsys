ALTER TABLE movements ADD COLUMN IF NOT EXISTS source_amount NUMERIC(18, 2);
ALTER TABLE movements ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed';
ALTER TABLE movements ADD COLUMN IF NOT EXISTS remote_updated_at TIMESTAMPTZ;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;
ALTER TABLE movements ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE movements
SET source_amount = amount
WHERE source_amount IS NULL;

UPDATE movements
SET needs_review = TRUE,
    category_source = CASE WHEN category_source = 'manual' THEN category_source ELSE 'pending' END
WHERE amount < 0 AND category = 'Sin clasificar';

CREATE INDEX IF NOT EXISTS idx_movements_status ON movements(status, removed_at);
CREATE INDEX IF NOT EXISTS idx_movements_last_seen ON movements(account_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS monthly_cashflow_plans (
  month DATE PRIMARY KEY CHECK (month = DATE_TRUNC('month', month)::date),
  expected_salary BIGINT NOT NULL DEFAULT 0 CHECK (expected_salary >= 0),
  other_income BIGINT NOT NULL DEFAULT 0 CHECK (other_income >= 0),
  fixed_commitments BIGINT NOT NULL DEFAULT 0 CHECK (fixed_commitments >= 0),
  variable_budget BIGINT NOT NULL DEFAULT 0 CHECK (variable_budget >= 0),
  card_payment BIGINT NOT NULL DEFAULT 0 CHECK (card_payment >= 0),
  savings_target BIGINT NOT NULL DEFAULT 0 CHECK (savings_target >= 0),
  planned_purchases BIGINT NOT NULL DEFAULT 0 CHECK (planned_purchases >= 0),
  purchase_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS data_source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS last_imported_at TIMESTAMPTZ;
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS statement_balance BIGINT;
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS statement_due_date DATE;

CREATE INDEX IF NOT EXISTS idx_cashflow_plans_month ON monthly_cashflow_plans(month);
