-- T0051 deploy compatibility: an account with no trial row yet counts as in its trial, so a worker still on
-- pre-trial code (which never writes account_trials) keeps working while 0058/0059 are live. Only an ended
-- trial archives. Same six quota triggers as 0058, recreated with the new access-plan expression.
DROP TRIGGER IF EXISTS habits_active_quota_insert;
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

DROP TRIGGER IF EXISTS habits_active_quota_update;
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

DROP TRIGGER IF EXISTS story_events_quota_insert;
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

DROP TRIGGER IF EXISTS story_phases_quota_insert;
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

DROP TRIGGER IF EXISTS media_reservation_quota_insert;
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

DROP TRIGGER IF EXISTS media_reservation_quota_complete;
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
