-- T0031 Part 2: route legacy Weekly Review work through the validated review destination.
-- Applied migrations are immutable; this correction follows 0036 additively.

CREATE TABLE IF NOT EXISTS retention_activity_intents (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  action_kind TEXT CHECK (action_kind IS NULL OR action_kind IN ('journal','habit','story','media')),
  foreground INTEGER NOT NULL DEFAULT 0 CHECK (foreground IN (0,1)),
  today_surface INTEGER NOT NULL DEFAULT 0 CHECK (today_surface IN (0,1)),
  occurred_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  lease_token TEXT,
  lease_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (action_kind IS NOT NULL OR foreground=1),
  CHECK (today_surface=0 OR foreground=1)
);

CREATE INDEX IF NOT EXISTS idx_retention_activity_intents_due
  ON retention_activity_intents(next_attempt_at,lease_expires_at,created_at);

CREATE TRIGGER IF NOT EXISTS retention_activity_intents_account_active_insert
BEFORE INSERT ON retention_activity_intents
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;

CREATE TRIGGER IF NOT EXISTS retention_activity_intents_account_active_update
BEFORE UPDATE ON retention_activity_intents
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;

CREATE TRIGGER IF NOT EXISTS home_resurfacing_suppressions_account_active_insert
BEFORE INSERT ON home_resurfacing_suppressions
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;

UPDATE reminder_delivery_outbox
SET status='suppressed',
    diagnostic_code='legacy_weekly_route_migrated',
    lease_token=NULL,
    lease_expires_at=NULL,
    next_attempt_at=NULL,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='weekly_reflection'
  AND submitted_at IS NULL
  AND status IN ('pending','processing')
  AND json_valid(payload)
  AND coalesce(json_extract(payload, '$.destination'), '')!='review';

UPDATE reminder_delivery_outbox
SET payload=json_set(payload, '$.destination', 'review'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='weekly_reflection'
  AND json_valid(payload)
  AND coalesce(json_extract(payload, '$.destination'), '')!='review';

UPDATE reminder_schedules
SET destination='review',
    revision=revision+1,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='weekly_reflection' AND destination!='review';
