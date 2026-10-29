-- T0031 scope correction: remove Weekly Review while preserving reminder and retention delivery.
-- Apply after 0042_scheduled_work_indexes.sql; its effects are already present in staging.

-- Stop request/scheduled producers and take a backup before this destructive migration.
-- Do not erase a recent submission from the shared daily budget/spacing ledger.
-- Forty-eight hours covers a local day in every supported timezone, including DST.
CREATE TABLE IF NOT EXISTS removal_submission_guard (
  recent_submissions INTEGER NOT NULL
    CONSTRAINT retired_review_submissions_require_48h_cooldown CHECK (recent_submissions=0)
);
INSERT INTO removal_submission_guard
SELECT count(*) FROM reminder_delivery_outbox
WHERE kind='weekly_reflection' AND submitted_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-48 hours');
DROP TABLE removal_submission_guard;

-- Resume in-flight archives through the existing reset/cleanup protocol, so no
-- checkpoint can mix a v2/v3 header/reflection section with v4 data or manifest.
UPDATE account_export_jobs
SET phase='snapshot', snapshot_cursor_json='{"document":"reset"}', capture_attempts=0,
    lease_token=NULL, lease_expires_at=NULL,
    next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE state='preparing';

UPDATE account_lifecycle
SET content_revision=content_revision+1,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE user_id IN (
  SELECT user_id FROM weekly_reviews
  UNION
  SELECT user_id FROM reminder_schedules WHERE kind='weekly_reflection' OR destination='review'
);

ALTER TABLE reminder_schedules RENAME TO reminder_schedules_t0041_old;
CREATE TABLE reminder_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('checkin','custom','habit','resurfacing')),
  habit_id TEXT,
  title TEXT,
  destination TEXT NOT NULL DEFAULT 'home' CHECK (destination IN ('home','journal','habits','story')),
  time TEXT NOT NULL,
  days_of_week TEXT NOT NULL,
  timezone TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  paused_due_to_downgrade INTEGER NOT NULL DEFAULT 0 CHECK (paused_due_to_downgrade IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  next_due_utc TEXT NOT NULL,
  last_delivered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO reminder_schedules (
  id,user_id,kind,habit_id,title,destination,time,days_of_week,timezone,enabled,
  paused_due_to_downgrade,revision,next_due_utc,last_delivered_at,created_at,updated_at
)
SELECT id,user_id,kind,habit_id,title,
  CASE WHEN destination='review' THEN 'home' ELSE destination END,
  time,days_of_week,timezone,enabled,paused_due_to_downgrade,
  revision + CASE WHEN destination='review' THEN 1 ELSE 0 END,
  next_due_utc,last_delivered_at,created_at,updated_at
FROM reminder_schedules_t0041_old
WHERE kind!='weekly_reflection';
DROP TABLE reminder_schedules_t0041_old;

CREATE UNIQUE INDEX idx_reminder_habit_once
  ON reminder_schedules(user_id,habit_id) WHERE kind='habit';
CREATE INDEX idx_reminder_schedules_user_kind ON reminder_schedules(user_id,kind,enabled);
CREATE INDEX idx_reminder_schedules_due ON reminder_schedules(enabled,next_due_utc);

CREATE TRIGGER reminder_schedule_allocation_immutable
BEFORE UPDATE OF user_id,kind,habit_id ON reminder_schedules
WHEN OLD.user_id!=NEW.user_id OR OLD.kind!=NEW.kind OR OLD.habit_id IS NOT NEW.habit_id
BEGIN SELECT RAISE(ABORT,'reminder_schedule_allocation_immutable'); END;

CREATE TRIGGER reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
WHEN
  (NEW.kind='resurfacing' AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND kind='resurfacing'
  ))
  OR (NEW.kind='habit' AND COALESCE((
    SELECT CASE WHEN plan='pro' AND valid_until>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      AND environment=(SELECT environment FROM billing_runtime_state WHERE id=1)
      AND policy_version=(SELECT policy_version FROM billing_runtime_state WHERE id=1)
      THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id=NEW.user_id
  ),0)=0)
  OR (NEW.kind='habit' AND NEW.enabled=1 AND (
    SELECT COUNT(*) FROM reminder_schedules
    WHERE user_id=NEW.user_id AND kind='habit' AND enabled=1
  )>=COALESCE((SELECT max_habit_schedules FROM billing_plan_limits WHERE plan='pro'),0))
  OR (NEW.kind NOT IN ('habit','resurfacing') AND COALESCE((
    SELECT CASE WHEN plan='pro' AND valid_until>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      AND environment=(SELECT environment FROM billing_runtime_state WHERE id=1)
      AND policy_version=(SELECT policy_version FROM billing_runtime_state WHERE id=1)
      THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id=NEW.user_id
  ),0)=0 AND (NEW.kind!='checkin' OR EXISTS (
    SELECT 1 FROM reminder_schedules
    WHERE user_id=NEW.user_id AND kind NOT IN ('habit','resurfacing')
  )))
  OR (NEW.kind NOT IN ('habit','resurfacing') AND COALESCE((
    SELECT CASE WHEN plan='pro' AND valid_until>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      AND environment=(SELECT environment FROM billing_runtime_state WHERE id=1)
      AND policy_version=(SELECT policy_version FROM billing_runtime_state WHERE id=1)
      THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id=NEW.user_id
  ),0)=1 AND (
    SELECT COUNT(*) FROM reminder_schedules
    WHERE user_id=NEW.user_id AND kind NOT IN ('habit','resurfacing')
  )>=COALESCE((SELECT max_account_schedules FROM billing_plan_limits WHERE plan='pro'),0))
BEGIN SELECT RAISE(ABORT,'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER reminder_schedule_enable_guard BEFORE UPDATE OF enabled ON reminder_schedules
WHEN OLD.enabled=0 AND NEW.enabled=1 AND (
  (NEW.kind!='resurfacing' AND COALESCE((
    SELECT CASE WHEN plan='pro' AND valid_until>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      AND environment=(SELECT environment FROM billing_runtime_state WHERE id=1)
      AND policy_version=(SELECT policy_version FROM billing_runtime_state WHERE id=1)
      THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id=NEW.user_id
  ),0)=0 AND (NEW.kind!='checkin' OR EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
      AND kind NOT IN ('habit','resurfacing') AND enabled=1
  )))
  OR (NEW.kind='habit' AND (
    SELECT COUNT(*) FROM reminder_schedules
    WHERE user_id=NEW.user_id AND kind='habit' AND enabled=1
  )>=COALESCE((SELECT max_habit_schedules FROM billing_plan_limits WHERE plan='pro'),0))
)
BEGIN SELECT RAISE(ABORT,'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER reminder_schedules_account_active_insert BEFORE INSERT ON reminder_schedules
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER reminder_schedules_account_active_update BEFORE UPDATE ON reminder_schedules
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
 AND NOT (OLD.enabled=1 AND NEW.enabled=0
   AND OLD.kind=NEW.kind AND OLD.habit_id IS NEW.habit_id AND OLD.title IS NEW.title
   AND OLD.destination=NEW.destination AND OLD.time=NEW.time AND OLD.days_of_week=NEW.days_of_week
   AND OLD.timezone=NEW.timezone AND OLD.paused_due_to_downgrade=NEW.paused_due_to_downgrade)
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER reminder_schedules_account_revision_insert AFTER INSERT ON reminder_schedules
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER reminder_schedules_account_revision_update
AFTER UPDATE OF kind,habit_id,title,destination,time,days_of_week,timezone,enabled,paused_due_to_downgrade ON reminder_schedules
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER reminder_schedules_account_revision_delete AFTER DELETE ON reminder_schedules
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

ALTER TABLE reminder_delivery_outbox RENAME TO reminder_delivery_outbox_t0041_old;
CREATE TABLE reminder_delivery_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  occurrence_key TEXT NOT NULL UNIQUE,
  schedule_id TEXT,
  schedule_revision INTEGER,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('checkin','custom','habit','resurfacing','reactivation')),
  local_day TEXT NOT NULL,
  resurfacing_key TEXT,
  category_ref TEXT,
  activity_generation INTEGER,
  due_utc TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  target_device_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','accepted','delivered','failed','unknown','suppressed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  diagnostic_code TEXT,
  payload TEXT NOT NULL,
  submitted_at TEXT,
  delivered_at TEXT,
  received_at TEXT,
  opened_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (kind='reactivation' AND schedule_id IS NULL AND schedule_revision IS NULL
      AND category_ref='reactivation' AND activity_generation IS NOT NULL)
    OR
    (kind!='reactivation' AND schedule_id IS NOT NULL AND schedule_revision IS NOT NULL
      AND category_ref IS NULL AND activity_generation IS NULL)
  )
);
INSERT INTO reminder_delivery_outbox (
  id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,resurfacing_key,
  category_ref,activity_generation,due_utc,expires_at,target_device_id,status,attempts,
  next_attempt_at,lease_token,lease_expires_at,diagnostic_code,payload,submitted_at,
  delivered_at,received_at,opened_at,created_at,updated_at
)
SELECT id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,resurfacing_key,
  category_ref,activity_generation,due_utc,expires_at,target_device_id,
  CASE WHEN CASE WHEN json_valid(payload) THEN json_extract(payload,'$.destination')='review' ELSE 0 END
    AND submitted_at IS NULL AND status IN ('pending','processing') THEN 'suppressed' ELSE status END,
  attempts,
  CASE WHEN CASE WHEN json_valid(payload) THEN json_extract(payload,'$.destination')='review' ELSE 0 END
    AND submitted_at IS NULL THEN NULL ELSE next_attempt_at END,
  CASE WHEN CASE WHEN json_valid(payload) THEN json_extract(payload,'$.destination')='review' ELSE 0 END
    AND submitted_at IS NULL THEN NULL ELSE lease_token END,
  CASE WHEN CASE WHEN json_valid(payload) THEN json_extract(payload,'$.destination')='review' ELSE 0 END
    AND submitted_at IS NULL THEN NULL ELSE lease_expires_at END,
  CASE WHEN CASE WHEN json_valid(payload) THEN json_extract(payload,'$.destination')='review' ELSE 0 END
    AND submitted_at IS NULL THEN 'removed_weekly_review' ELSE diagnostic_code END,
  CASE WHEN json_valid(payload)
    THEN json_remove(json_set(payload,'$.destination',
      CASE WHEN json_extract(payload,'$.destination')='review' THEN 'home'
        ELSE json_extract(payload,'$.destination') END), '$.weekStart')
    ELSE payload END,
  submitted_at,delivered_at,received_at,opened_at,created_at,updated_at
FROM reminder_delivery_outbox_t0041_old
WHERE kind!='weekly_reflection';
DROP TABLE reminder_delivery_outbox_t0041_old;

CREATE INDEX idx_reminder_outbox_due
  ON reminder_delivery_outbox(status,next_attempt_at,due_utc);
CREATE INDEX idx_reminder_outbox_user_day
  ON reminder_delivery_outbox(user_id,local_day,status);
CREATE UNIQUE INDEX idx_reminder_outbox_resurfacing_once
  ON reminder_delivery_outbox(user_id,resurfacing_key) WHERE resurfacing_key IS NOT NULL;
CREATE INDEX idx_reminder_outbox_occurrence_owner
  ON reminder_delivery_outbox(user_id,id);
CREATE INDEX idx_reminder_outbox_expiry
  ON reminder_delivery_outbox(status,expires_at);
CREATE INDEX idx_reminder_outbox_lease
  ON reminder_delivery_outbox(status,lease_expires_at);
CREATE INDEX idx_reminder_outbox_cleanup
  ON reminder_delivery_outbox(status,updated_at);
CREATE TRIGGER reminder_delivery_outbox_account_active_insert
BEFORE INSERT ON reminder_delivery_outbox
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

ALTER TABLE retention_source_exposures RENAME TO retention_source_exposures_t0041_old;
CREATE TABLE retention_source_exposures (
  user_id TEXT NOT NULL,
  source_identity TEXT NOT NULL,
  surface TEXT NOT NULL CHECK (surface IN ('home','notification')),
  exposed_on TEXT NOT NULL,
  exposed_at TEXT NOT NULL,
  PRIMARY KEY (user_id,source_identity,surface)
);
INSERT INTO retention_source_exposures
  (user_id,source_identity,surface,exposed_on,exposed_at)
SELECT user_id,source_identity,surface,exposed_on,exposed_at
FROM retention_source_exposures_t0041_old
WHERE surface IN ('home','notification');
DROP TABLE retention_source_exposures_t0041_old;
CREATE INDEX idx_retention_source_exposures_recent
  ON retention_source_exposures(user_id,exposed_on);
CREATE INDEX idx_retention_source_exposures_cleanup
  ON retention_source_exposures(exposed_at);
CREATE TRIGGER retention_source_exposures_account_active_insert
BEFORE INSERT ON retention_source_exposures
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_source_exposures_account_active_update
BEFORE UPDATE ON retention_source_exposures
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

DROP TABLE weekly_reviews;
DROP TABLE retention_activity_days;

DELETE FROM billing_analytics_outbox
WHERE event_name IN ('weekly_review_viewed','weekly_reflection_saved')
  OR CASE WHEN json_valid(properties_json) THEN
    json_extract(properties_json,'$.category')='weekly_reflection'
    OR json_extract(properties_json,'$.action_kind') IN ('review_view','reflection_save')
    ELSE 0 END;
