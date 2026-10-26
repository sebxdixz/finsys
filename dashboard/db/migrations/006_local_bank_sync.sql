CREATE TABLE IF NOT EXISTS local_bank_sync (
  source TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'not_connected',
  requested_at TIMESTAMPTZ,
  last_attempt_at TIMESTAMPTZ,
  observed_at TIMESTAMPTZ,
  payload_encrypted TEXT,
  error_code TEXT,
  imported_count INTEGER NOT NULL DEFAULT 0,
  review_count INTEGER NOT NULL DEFAULT 0
);
INSERT INTO local_bank_sync(source) VALUES ('santander') ON CONFLICT DO NOTHING;
