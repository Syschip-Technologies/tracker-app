-- T0036: deploy with matching Worker; this prepares preferences/capabilities only.
-- No existing consent, schedule, activity baseline or submitted outcome is reset.
-- Pause HTTP/export and scheduled producers and drain executions before applying.
ALTER TABLE reminder_account_settings ADD COLUMN photo_previews_enabled INTEGER NOT NULL DEFAULT 0 CHECK (photo_previews_enabled IN (0,1));
ALTER TABLE reminder_account_settings ADD COLUMN notification_defaults_version INTEGER NOT NULL DEFAULT 0 CHECK (notification_defaults_version IN (0,1));
ALTER TABLE push_device_tokens ADD COLUMN notification_media_version INTEGER NOT NULL DEFAULT 0 CHECK (notification_media_version IN (0,1));

-- Existing accounts without initialized settings must not receive new onboarding.
INSERT INTO reminder_account_settings
  (user_id,delivery_opt_in,timezone,reactivation_enabled,photo_previews_enabled,notification_defaults_version,created_at,updated_at)
SELECT user_id,0,'UTC',0,0,0,created_at,updated_at FROM account_lifecycle
WHERE state='active' AND NOT EXISTS (SELECT 1 FROM reminder_account_settings r WHERE r.user_id=account_lifecycle.user_id)
  AND NOT EXISTS (SELECT 1 FROM user_preferences p WHERE p.user_id=account_lifecycle.user_id
    AND json_valid(p.prefs) AND (json_type(p.prefs,'$.dailyReminderEnabled') IS NOT NULL
      OR json_type(p.prefs,'$.dailyReminderTime') IS NOT NULL));

CREATE TABLE retention_activity_state_t0036 (
  user_id TEXT PRIMARY KEY NOT NULL,
  last_foreground_at TEXT, last_today_foreground_at TEXT, last_action_at TEXT,
  baseline_at TEXT NOT NULL,
  cycle_generation INTEGER NOT NULL DEFAULT 1 CHECK (cycle_generation > 0),
  completed_stage INTEGER NOT NULL DEFAULT 0 CHECK (completed_stage IN (0,1,3,5,7,14,30)),
  next_due_utc TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  first_native_seen_at TEXT, day_zero_handled_at TEXT,
  policy_version INTEGER NOT NULL DEFAULT 1 CHECK (policy_version IN (0,1))
);
INSERT INTO retention_activity_state_t0036
  (user_id,last_foreground_at,last_today_foreground_at,last_action_at,baseline_at,
   cycle_generation,completed_stage,next_due_utc,created_at,updated_at,day_zero_handled_at,policy_version)
SELECT user_id,last_foreground_at,last_today_foreground_at,last_action_at,baseline_at,
  cycle_generation+1,completed_stage,
  CASE WHEN NOT EXISTS (SELECT 1 FROM account_lifecycle a WHERE a.user_id=r.user_id AND a.state!='active')
    THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,
  created_at,updated_at,strftime('%Y-%m-%dT%H:%M:%fZ','now'),0
FROM retention_activity_state r;
DROP TABLE retention_activity_state;
ALTER TABLE retention_activity_state_t0036 RENAME TO retention_activity_state;
CREATE INDEX idx_retention_activity_due ON retention_activity_state(next_due_utc);
CREATE INDEX idx_retention_activity_policy ON retention_activity_state(policy_version,next_due_utc);
CREATE TRIGGER retention_activity_state_account_active_insert BEFORE INSERT ON retention_activity_state
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_activity_state_account_active_update BEFORE UPDATE ON retention_activity_state
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

-- Fence legacy unsent campaigns; do not replay anything already submitted.
UPDATE reminder_delivery_outbox SET status='suppressed',diagnostic_code='reactivation_cycle_changed',
  next_attempt_at=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='reactivation' AND submitted_at IS NULL AND status IN ('pending','processing');

-- v8 adds the user-facing preview preference. Reset partial archives through
-- the existing exact-identity cleanup owner; READY archives retain their bytes.
UPDATE account_export_jobs
SET phase='snapshot', snapshot_cursor_json='{"document":"reset"}', capture_attempts=0,
    lease_token=NULL, lease_expires_at=NULL,
    next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE state='preparing';
