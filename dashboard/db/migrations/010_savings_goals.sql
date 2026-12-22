-- Metas de ahorro separadas por horizonte (corto y largo plazo).
CREATE TABLE IF NOT EXISTS savings_goals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  horizon TEXT NOT NULL CHECK (horizon IN ('short', 'long')),
  target_amount NUMERIC(16,2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  monthly_contribution NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (monthly_contribution >= 0),
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
