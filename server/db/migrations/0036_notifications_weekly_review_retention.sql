-- T0031: Weekly Review, operational retention activity, and owned notification routing.
-- Apply after 0035_story_detail_prompt_dismissal.sql and before enabling reminder dispatch.

ALTER TABLE reminder_account_settings ADD COLUMN reactivation_enabled INTEGER NOT NULL DEFAULT 0
  CHECK (reactivation_enabled IN (0, 1));
ALTER TABLE reminder_account_settings ADD COLUMN contextual_offer_state TEXT NOT NULL DEFAULT 'unseen'
  CHECK (contextual_offer_state IN ('unseen', 'available', 'shown', 'dismissed'));
ALTER TABLE push_device_tokens ADD COLUMN routing_version INTEGER NOT NULL DEFAULT 1
  CHECK (routing_version BETWEEN 1 AND 10);

UPDATE reminder_schedules
SET destination='home', revision=revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='checkin' AND destination!='home';

ALTER TABLE reminder_delivery_outbox RENAME TO reminder_delivery_outbox_t0031_old;
CREATE TABLE reminder_delivery_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  occurrence_key TEXT NOT NULL UNIQUE,
  schedule_id TEXT,
  schedule_revision INTEGER,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('checkin','weekly_reflection','custom','habit','resurfacing','reactivation')),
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
INSERT INTO reminder_delivery_outbox
  (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,resurfacing_key,
   due_utc,expires_at,target_device_id,status,attempts,next_attempt_at,lease_token,lease_expires_at,
   diagnostic_code,payload,submitted_at,delivered_at,created_at,updated_at)
SELECT id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,resurfacing_key,
   due_utc,expires_at,target_device_id,status,attempts,next_attempt_at,lease_token,lease_expires_at,
   diagnostic_code,
   CASE WHEN kind='checkin' THEN json_set(payload,'$.destination','home') ELSE payload END,
   submitted_at,delivered_at,created_at,updated_at
FROM reminder_delivery_outbox_t0031_old;
DROP TABLE reminder_delivery_outbox_t0031_old;

CREATE INDEX idx_reminder_outbox_due ON reminder_delivery_outbox(status,next_attempt_at,due_utc);
CREATE INDEX idx_reminder_outbox_user_day ON reminder_delivery_outbox(user_id,local_day,status);
CREATE UNIQUE INDEX idx_reminder_outbox_resurfacing_once
  ON reminder_delivery_outbox(user_id,resurfacing_key) WHERE resurfacing_key IS NOT NULL;
CREATE INDEX idx_reminder_outbox_occurrence_owner ON reminder_delivery_outbox(user_id,id);

CREATE TABLE retention_activity_state (
  user_id TEXT PRIMARY KEY NOT NULL,
  last_foreground_at TEXT,
  last_today_foreground_at TEXT,
  last_action_at TEXT,
  baseline_at TEXT NOT NULL,
  cycle_generation INTEGER NOT NULL DEFAULT 1 CHECK (cycle_generation > 0),
  completed_stage INTEGER NOT NULL DEFAULT 0 CHECK (completed_stage IN (0,3,7)),
  next_due_utc TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_retention_activity_due ON retention_activity_state(next_due_utc);

CREATE TABLE retention_activity_days (
  user_id TEXT NOT NULL,
  local_date TEXT NOT NULL,
  action_kind TEXT NOT NULL CHECK (action_kind IN ('journal','habit','story','media')),
  occurred_at TEXT NOT NULL,
  PRIMARY KEY (user_id,local_date,action_kind)
);
CREATE INDEX idx_retention_activity_days_user_date ON retention_activity_days(user_id,local_date);

CREATE TABLE weekly_reviews (
  user_id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  week_end_exclusive TEXT NOT NULL,
  timezone TEXT NOT NULL,
  viewed_at TEXT,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  selected_source_kind TEXT CHECK (selected_source_kind IS NULL OR selected_source_kind IN
    ('journal-day','story-event','story-phase','habit-achievement')),
  selected_source_id TEXT,
  reflection_revision INTEGER NOT NULL DEFAULT 1 CHECK (reflection_revision > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id,week_start),
  CHECK ((selected_source_kind IS NULL) = (selected_source_id IS NULL))
);
CREATE INDEX idx_weekly_reviews_user_date ON weekly_reviews(user_id,week_start);

CREATE TABLE retention_source_exposures (
  user_id TEXT NOT NULL,
  source_identity TEXT NOT NULL,
  surface TEXT NOT NULL CHECK (surface IN ('home','review','notification')),
  exposed_on TEXT NOT NULL,
  exposed_at TEXT NOT NULL,
  PRIMARY KEY (user_id,source_identity,surface)
);
CREATE INDEX idx_retention_source_exposures_recent ON retention_source_exposures(user_id,exposed_on);

CREATE TRIGGER reminder_delivery_outbox_account_active_insert BEFORE INSERT ON reminder_delivery_outbox
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

CREATE TRIGGER retention_activity_state_account_active_insert BEFORE INSERT ON retention_activity_state
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_activity_state_account_active_update BEFORE UPDATE ON retention_activity_state
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_activity_days_account_active_insert BEFORE INSERT ON retention_activity_days
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_activity_days_account_active_update BEFORE UPDATE ON retention_activity_days
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER weekly_reviews_account_active_insert BEFORE INSERT ON weekly_reviews
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER weekly_reviews_account_active_update BEFORE UPDATE ON weekly_reviews
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_source_exposures_account_active_insert BEFORE INSERT ON retention_source_exposures
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER retention_source_exposures_account_active_update BEFORE UPDATE ON retention_source_exposures
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

CREATE TRIGGER weekly_reviews_account_revision_insert AFTER INSERT ON weekly_reviews
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER weekly_reviews_account_revision_update AFTER UPDATE OF note,selected_source_kind,selected_source_id ON weekly_reviews
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;

-- Existing consent is preserved. New reactivation consent remains off. Old weekly-reflection
-- schedules remain intact, but all check-ins and pending check-in payloads now open Today.
