ALTER TABLE fintoc_connections
  DROP CONSTRAINT IF EXISTS fintoc_connections_purpose_check;

ALTER TABLE fintoc_connections
  ADD CONSTRAINT fintoc_connections_purpose_check
  CHECK (purpose IN ('primary', 'general', 'savings', 'transport', 'savings_transport', 'excluded'));

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS purpose_locked BOOLEAN NOT NULL DEFAULT FALSE;

WITH first_general AS (
  SELECT id
  FROM fintoc_connections
  WHERE purpose='general' AND active=TRUE
  ORDER BY created_at
  LIMIT 1
)
UPDATE fintoc_connections c
SET purpose='primary', updated_at=NOW()
FROM first_general f
WHERE c.id=f.id;

UPDATE accounts a
SET purpose=c.purpose, updated_at=NOW()
FROM fintoc_connections c
WHERE a.connection_id=c.id AND a.purpose_locked=FALSE;
