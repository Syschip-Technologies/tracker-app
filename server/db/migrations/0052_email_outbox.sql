-- T0042: durable outbox for app-sent transactional email (billing notices, account notices).
-- Auth email (Supabase Send Email Hook) is sent synchronously and never stored: links and codes stay out of D1.
CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('billing','account')),
  template TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  to_email TEXT NOT NULL,
  data_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','discarded')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  provider_message_id TEXT,
  diagnostic_code TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_outbox_due ON email_outbox(status, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS idx_email_outbox_user ON email_outbox(user_id);
CREATE INDEX IF NOT EXISTS idx_email_outbox_cleanup ON email_outbox(status, updated_at);
