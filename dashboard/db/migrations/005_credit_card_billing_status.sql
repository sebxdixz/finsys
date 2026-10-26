ALTER TABLE movements
  ADD COLUMN IF NOT EXISTS billing_status TEXT
  CHECK (billing_status IN ('billed', 'unbilled'));

ALTER TABLE credit_cards
  ADD COLUMN IF NOT EXISTS statement_date DATE;

-- Los movimientos de tarjeta existentes provienen de cartolas ya cerradas.
UPDATE movements m
SET billing_status = 'billed'
FROM credit_cards c
WHERE m.account_id = c.account_id
  AND m.billing_status IS NULL;

CREATE INDEX IF NOT EXISTS idx_movements_card_billing_status
  ON movements (account_id, billing_status, post_date)
  WHERE billing_status IS NOT NULL;
