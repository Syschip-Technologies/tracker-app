-- Reminders are not a plan limit (2026-10-13): every plan gets one Check-in, one Memories schedule
-- and one reminder per active habit. Uniqueness stays enforced, but no longer reports as a quota.

-- The reminder limit columns become inert, nullable legacy columns. Workers deployed before this
-- migration still read and write them during a deploy overlap (old values kept so their policy
-- probe matches); current code never touches them. A later migration drops them.
ALTER TABLE billing_plan_limits DROP COLUMN max_account_schedules;
ALTER TABLE billing_plan_limits DROP COLUMN max_habit_schedules;
ALTER TABLE billing_plan_limits ADD COLUMN max_account_schedules INTEGER;
ALTER TABLE billing_plan_limits ADD COLUMN max_habit_schedules INTEGER;
UPDATE billing_plan_limits SET max_account_schedules=1, max_habit_schedules=CASE plan WHEN 'pro' THEN 200 ELSE 3 END;

DROP TRIGGER IF EXISTS reminder_schedule_insert_guard;
DROP TRIGGER IF EXISTS reminder_schedule_enable_guard;

CREATE TRIGGER reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
  WHEN NEW.kind IN ('checkin','resurfacing') AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND kind=NEW.kind
  )
  BEGIN SELECT RAISE(ABORT, 'reminder_already_exists'); END;

CREATE TRIGGER reminder_schedule_enable_guard BEFORE UPDATE OF enabled ON reminder_schedules
  WHEN OLD.enabled=0 AND NEW.enabled=1 AND NEW.kind='checkin' AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
      AND kind='checkin' AND enabled=1
  )
  BEGIN SELECT RAISE(ABORT, 'reminder_already_exists'); END;

-- Downgrades no longer pause reminders. Earlier pauses stay off (the user re-enables them, which
-- recalculates the next occurrence) but lose the "paused by plan" marker. Accounts being deleted
-- are skipped: the lifecycle guard forbids edits and their schedules are about to be erased.
UPDATE reminder_schedules SET paused_due_to_downgrade=0
  WHERE paused_due_to_downgrade=1
    AND NOT EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=reminder_schedules.user_id AND state!='active');
