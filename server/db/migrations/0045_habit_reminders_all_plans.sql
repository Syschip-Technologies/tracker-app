-- Habit reminders are available for every owned active habit on every plan.
-- Preserve schedules, revisions, opt-ins and existing downgrade-paused states.
-- Deploy under paused reminder dispatch; old workers still apply paid-only policy.
DROP TRIGGER IF EXISTS reminder_schedule_insert_guard;
DROP TRIGGER IF EXISTS reminder_schedule_enable_guard;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
  WHEN
    (NEW.kind = 'resurfacing' AND EXISTS (
      SELECT 1 FROM reminder_schedules WHERE user_id = NEW.user_id AND kind = 'resurfacing'
    ))
    OR (NEW.kind NOT IN ('habit', 'resurfacing') AND COALESCE((
      SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
        AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
        THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
    ), 0) = 0 AND (NEW.kind != 'checkin' OR EXISTS (
      SELECT 1 FROM reminder_schedules WHERE user_id = NEW.user_id AND kind NOT IN ('habit', 'resurfacing')
    )))
    OR (NEW.kind NOT IN ('habit', 'resurfacing') AND COALESCE((
      SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
        AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
        THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
    ), 0) = 1 AND (SELECT COUNT(*) FROM reminder_schedules WHERE user_id = NEW.user_id AND kind NOT IN ('habit', 'resurfacing')) >=
      COALESCE((SELECT max_account_schedules FROM billing_plan_limits WHERE plan = 'pro'), 0))
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_enable_guard BEFORE UPDATE OF enabled ON reminder_schedules
  WHEN OLD.enabled = 0 AND NEW.enabled = 1 AND (
    (NEW.kind NOT IN ('habit', 'resurfacing') AND COALESCE((
      SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
        AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
        THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
    ), 0) = 0 AND (NEW.kind != 'checkin' OR EXISTS (
      SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
        AND kind NOT IN ('habit', 'resurfacing') AND enabled=1
    )))
  )
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER IF NOT EXISTS reminder_habit_active_insert BEFORE INSERT ON reminder_schedules
   WHEN NEW.kind='habit' AND NOT EXISTS (SELECT 1 FROM habits
     WHERE user_id=NEW.user_id AND id=NEW.habit_id AND archived_at IS NULL)
   BEGIN SELECT RAISE(ABORT, 'habit_reminder_unavailable'); END;

-- Global timezone recalculation preserves archived schedules. Individual
-- reminder edits also write enabled and are still fenced against archive races.
CREATE TRIGGER IF NOT EXISTS reminder_habit_active_update
   BEFORE UPDATE OF enabled,time,days_of_week ON reminder_schedules
   WHEN NEW.kind='habit' AND NEW.enabled=1 AND NOT EXISTS (SELECT 1 FROM habits
     WHERE user_id=NEW.user_id AND id=NEW.habit_id AND archived_at IS NULL)
   BEGIN SELECT RAISE(ABORT, 'habit_reminder_unavailable'); END;
