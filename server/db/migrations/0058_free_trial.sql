-- T0051: a 7-day free trial replaces the permanent Free plan. After a trial that ends without a
-- purchase the account is a read-only archive (zero limits). The trial is its own record, never a
-- paid projection, so RevenueCat refreshes cannot erase it and purchases stay possible during it.
CREATE TABLE IF NOT EXISTS account_trials (
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL CHECK (ends_at > starts_at),
  source TEXT NOT NULL CHECK (source IN ('signup', 'release')),
  reminder_sent_at TEXT,
  ended_recorded_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, environment)
);
CREATE INDEX IF NOT EXISTS idx_account_trials_ends ON account_trials(environment, ends_at);
CREATE TRIGGER IF NOT EXISTS account_trials_account_active_insert BEFORE INSERT ON account_trials
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;

-- Plan rows become pro | trial | archive. 0029's CHECK only allowed free/pro, so the table is rebuilt
-- (no plan-value CHECK: a worker still on the old code may upsert 'free' during the deploy; it is unused).
-- The deployment sync keeps the rows current; they are seeded here so the triggers never see a
-- missing row (a missing row means a zero limit).
-- The quota triggers read billing_plan_limits, so they are dropped before the rebuild and recreated below.
DROP TRIGGER IF EXISTS habits_active_quota_insert;
DROP TRIGGER IF EXISTS habits_active_quota_update;
DROP TRIGGER IF EXISTS story_events_quota_insert;
DROP TRIGGER IF EXISTS story_phases_quota_insert;
DROP TRIGGER IF EXISTS media_reservation_quota_insert;
DROP TRIGGER IF EXISTS media_reservation_quota_complete;
CREATE TABLE billing_plan_limits_t0051 (
  plan TEXT PRIMARY KEY NOT NULL,
  policy_version INTEGER NOT NULL,
  max_active_habits INTEGER NOT NULL CHECK (max_active_habits >= 0),
  max_story_items INTEGER NOT NULL CHECK (max_story_items >= 0),
  max_storage_bytes INTEGER NOT NULL CHECK (max_storage_bytes >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  max_account_schedules INTEGER,
  max_habit_schedules INTEGER
);
INSERT INTO billing_plan_limits_t0051 (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at)
  SELECT plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at
  FROM billing_plan_limits WHERE plan = 'pro';
DROP TABLE billing_plan_limits;
ALTER TABLE billing_plan_limits_t0051 RENAME TO billing_plan_limits;
INSERT OR IGNORE INTO billing_plan_limits (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at)
  VALUES ('trial', 1, 200, 5000, 2000000000, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
INSERT OR IGNORE INTO billing_plan_limits (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at)
  VALUES ('archive', 1, 0, 0, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- Quota triggers: paid Pro, else the archive once a trial row shows the trial ended, else the trial. An
-- account with no trial row counts as in its trial, so workers still on pre-trial code keep working (0059
-- repeats these for databases that applied an earlier draft of this file).
CREATE TRIGGER IF NOT EXISTS habits_active_quota_insert
  BEFORE INSERT ON habits
  WHEN NEW.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM habits WHERE user_id = NEW.user_id AND id = NEW.id)
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND (
      SELECT COUNT(*) FROM habits
      WHERE user_id = NEW.user_id AND archived_at IS NULL
    ) >= COALESCE((
      SELECT max_active_habits FROM billing_plan_limits
      WHERE plan = (CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:active_habits');
  END;

CREATE TRIGGER IF NOT EXISTS habits_active_quota_update
  BEFORE UPDATE OF archived_at ON habits
  WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND (
      SELECT COUNT(*) FROM habits
      WHERE user_id = NEW.user_id AND archived_at IS NULL AND id != NEW.id
    ) >= COALESCE((
      SELECT max_active_habits FROM billing_plan_limits
      WHERE plan = (CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:active_habits');
  END;

CREATE TRIGGER IF NOT EXISTS story_events_quota_insert
  BEFORE INSERT ON story_events
  WHEN NOT EXISTS (SELECT 1 FROM story_events WHERE user_id = NEW.user_id AND id = NEW.id)
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1 AND (
      (SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) +
      (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)
    ) >= COALESCE((
      SELECT max_story_items FROM billing_plan_limits
      WHERE plan = (CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:story_items');
  END;

CREATE TRIGGER IF NOT EXISTS story_phases_quota_insert
  BEFORE INSERT ON story_phases
  WHEN NOT EXISTS (SELECT 1 FROM story_phases WHERE user_id = NEW.user_id AND id = NEW.id)
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1 AND (
      (SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) +
      (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)
    ) >= COALESCE((
      SELECT max_story_items FROM billing_plan_limits
      WHERE plan = (CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)
    ), 0)
  BEGIN
    SELECT RAISE(ABORT, 'quota_exceeded:story_items');
  END;

CREATE TRIGGER IF NOT EXISTS media_reservation_quota_insert BEFORE INSERT ON media_upload_reservations
  WHEN COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND ((SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = NEW.user_id AND status IN ('stored', 'pending_delete', 'cleanup_pending')) +
      (SELECT COALESCE(SUM(expected_bytes), 0) FROM media_upload_reservations WHERE user_id = NEW.user_id AND status IN ('active', 'cleanup_pending')) + NEW.expected_bytes) >
      COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = (CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)), 0)
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:storage_bytes'); END;

CREATE TRIGGER IF NOT EXISTS media_reservation_quota_complete BEFORE UPDATE OF status ON media_upload_reservations
  WHEN OLD.status = 'active' AND NEW.status = 'completed'
    AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
    AND ((SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = NEW.user_id AND status IN ('stored', 'pending_delete', 'cleanup_pending')) +
      (SELECT COALESCE(SUM(expected_bytes), 0) FROM media_upload_reservations WHERE user_id = NEW.user_id AND id != NEW.id AND status IN ('active', 'cleanup_pending'))) >
      COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = (CASE
        WHEN EXISTS (SELECT 1 FROM billing_access_projection p WHERE p.user_id = NEW.user_id AND p.plan = 'pro'
          AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          AND p.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND p.policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)) THEN 'pro'
        WHEN EXISTS (SELECT 1 FROM account_trials t WHERE t.user_id = NEW.user_id
          AND t.environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
          AND t.ends_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) THEN 'archive'
        ELSE 'trial' END)), 0)
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:storage_bytes'); END;
