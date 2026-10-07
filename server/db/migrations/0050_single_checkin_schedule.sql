-- Built-in Check-in and Memories schedules are unique on both plans.
-- Duplicate historical schedules require an explicit resolution before applying.
CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_schedules_builtin_unique
  ON reminder_schedules(user_id,kind) WHERE kind IN ('checkin','resurfacing');

UPDATE billing_plan_limits SET max_account_schedules=1 WHERE plan IN ('free','pro');

DROP TRIGGER IF EXISTS reminder_schedule_insert_guard;
DROP TRIGGER IF EXISTS reminder_schedule_enable_guard;

CREATE TRIGGER reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
  WHEN NEW.kind IN ('checkin','resurfacing') AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND kind=NEW.kind
  )
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER reminder_schedule_enable_guard BEFORE UPDATE OF enabled ON reminder_schedules
  WHEN OLD.enabled=0 AND NEW.enabled=1 AND NEW.kind='checkin' AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
      AND kind='checkin' AND enabled=1
  )
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;
