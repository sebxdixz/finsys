-- Cartolas conservadas por cierre. Este archivo documental NO es deuda pendiente
-- ni crea movimientos contables por sí solo.
CREATE TABLE IF NOT EXISTS credit_card_statements (
  card_id UUID NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
  statement_date DATE NOT NULL,
  due_date DATE,
  currency TEXT NOT NULL DEFAULT 'CLP' CHECK (currency IN ('CLP', 'USD')),
  statement_total NUMERIC(16,2),
  imported_net NUMERIC(16,2) NOT NULL,
  transactions JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (card_id, statement_date, currency)
);
