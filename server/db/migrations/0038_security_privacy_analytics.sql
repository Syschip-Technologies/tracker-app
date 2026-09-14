-- T0032: explicit optional-analytics consent, cohort state, occurrence time,
-- and restricted provider-erasure handoff records.
CREATE TABLE analytics_consent (
  user_id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('allowed','denied')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  decided_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('account','anonymous')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE account_analytics_measurement (
  user_id TEXT PRIMARY KEY NOT NULL,
  consent_revision INTEGER NOT NULL CHECK (consent_revision >= 1),
  observed_from_at TEXT NOT NULL,
  verified_signup_at TEXT,
  cohort_eligible INTEGER NOT NULL DEFAULT 0 CHECK (cohort_eligible IN (0,1)),
  signup_emitted_at TEXT, story_threshold_at TEXT, qualifying_action_at TEXT,
  story_viewed_at TEXT, activated_at TEXT,
  acquisition_source TEXT, acquisition_medium TEXT, acquisition_campaign TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE analytics_erasure_handoffs (
  user_id TEXT PRIMARY KEY NOT NULL, requested_at TEXT NOT NULL, due_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','complete','failed')),
  completed_at TEXT, updated_at TEXT NOT NULL
);
-- Rebuild instead of ALTER so the original four-state CHECK also learns the
-- consent/retention terminal states. Existing event time is its creation time.
CREATE TABLE billing_analytics_outbox_t0032 (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  event_name TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  properties_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','delivered','failed','suppressed','discarded')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  delivered_at TEXT,
  diagnostic_code TEXT,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO billing_analytics_outbox_t0032
  (id,user_id,environment,event_name,dedupe_key,properties_json,status,attempts,
   next_attempt_at,lease_token,lease_expires_at,delivered_at,diagnostic_code,
   occurred_at,created_at,updated_at)
SELECT id,user_id,environment,event_name,dedupe_key,properties_json,status,attempts,
  next_attempt_at,lease_token,lease_expires_at,delivered_at,diagnostic_code,
  created_at,created_at,updated_at
FROM billing_analytics_outbox;
DROP TABLE billing_analytics_outbox;
ALTER TABLE billing_analytics_outbox_t0032 RENAME TO billing_analytics_outbox;
CREATE UNIQUE INDEX idx_billing_analytics_dedupe ON billing_analytics_outbox(environment,dedupe_key);
CREATE INDEX idx_billing_analytics_due ON billing_analytics_outbox(status,next_attempt_at,created_at);
CREATE TRIGGER billing_analytics_account_active_insert BEFORE INSERT ON billing_analytics_outbox
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER analytics_consent_account_active_insert BEFORE INSERT ON analytics_consent
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER analytics_consent_account_active_update BEFORE UPDATE ON analytics_consent
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER account_analytics_measurement_account_active_insert BEFORE INSERT ON account_analytics_measurement
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER account_analytics_measurement_account_active_update BEFORE UPDATE ON account_analytics_measurement
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
