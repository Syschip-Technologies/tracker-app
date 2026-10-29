-- One-time migration after 0046. Pause HTTP/export and all scheduled producers,
-- drain executions and back up the target before applying the matching v7 app.
-- Legacy when_due schedules evaluated daily, regardless of their hidden weekday
-- draft. Expand those drafts to all days to preserve delivery behavior. Never
-- replay this migration after users have configured the new weekday due filter.
-- Temporarily remove only the two update fences so archived/deleting accounts'
-- existing rows can be converted without enabling them or changing their state.
DROP TRIGGER reminder_habit_active_update;
DROP TRIGGER reminder_schedules_account_active_update;

UPDATE reminder_schedules
SET days_of_week='[0,1,2,3,4,5,6]', revision=revision+1,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='habit' AND habit_reminder_mode='when_due'
  AND days_of_week!='[0,1,2,3,4,5,6]';
-- The revision fence invalidates unsubmitted occurrences using the old draft.
-- Do not change submitted/unknown occurrences or their conservative budget.

CREATE TRIGGER reminder_habit_active_update
  BEFORE UPDATE OF enabled,time,days_of_week,habit_reminder_mode ON reminder_schedules
  WHEN NEW.kind='habit' AND NEW.enabled=1 AND NOT EXISTS (SELECT 1 FROM habits
    WHERE user_id=NEW.user_id AND id=NEW.habit_id AND archived_at IS NULL)
  BEGIN SELECT RAISE(ABORT, 'habit_reminder_unavailable'); END;

CREATE TRIGGER reminder_schedules_account_active_update BEFORE UPDATE ON reminder_schedules
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
    AND NOT (OLD.enabled=1 AND NEW.enabled=0
      AND OLD.kind=NEW.kind AND OLD.habit_id IS NEW.habit_id AND OLD.title IS NEW.title
      AND OLD.destination=NEW.destination AND OLD.time=NEW.time AND OLD.days_of_week=NEW.days_of_week
      AND OLD.habit_reminder_mode=NEW.habit_reminder_mode
      AND OLD.timezone=NEW.timezone AND OLD.paused_due_to_downgrade=NEW.paused_due_to_downgrade)
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;

-- v7 changes the meaning of when_due to a filter within selected days. Use the
-- existing exact-identity cleanup protocol for partial v6 packages only.
UPDATE account_export_jobs
SET phase='snapshot', snapshot_cursor_json='{"document":"reset"}', capture_attempts=0,
    lease_token=NULL, lease_expires_at=NULL,
    next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE state='preparing';
