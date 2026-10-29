-- Pause HTTP/export and scheduled producers and drain existing executions.
-- Existing schedules retain weekdays, consent, revisions and disabled states.
ALTER TABLE reminder_schedules ADD COLUMN habit_reminder_mode TEXT NOT NULL DEFAULT 'selected_days'
  CHECK (habit_reminder_mode IN ('selected_days','when_due') AND (kind='habit' OR habit_reminder_mode='selected_days'));

DROP TRIGGER IF EXISTS reminder_habit_active_update;
CREATE TRIGGER reminder_habit_active_update
  BEFORE UPDATE OF enabled,time,days_of_week,habit_reminder_mode ON reminder_schedules
  WHEN NEW.kind='habit' AND NEW.enabled=1 AND NOT EXISTS (SELECT 1 FROM habits
    WHERE user_id=NEW.user_id AND id=NEW.habit_id AND archived_at IS NULL)
  BEGIN SELECT RAISE(ABORT, 'habit_reminder_unavailable'); END;

DROP TRIGGER IF EXISTS reminder_schedules_account_active_update;
CREATE TRIGGER reminder_schedules_account_active_update BEFORE UPDATE ON reminder_schedules
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
    AND NOT (OLD.enabled=1 AND NEW.enabled=0
      AND OLD.kind=NEW.kind AND OLD.habit_id IS NEW.habit_id AND OLD.title IS NEW.title
      AND OLD.destination=NEW.destination AND OLD.time=NEW.time AND OLD.days_of_week=NEW.days_of_week
      AND OLD.habit_reminder_mode=NEW.habit_reminder_mode
      AND OLD.timezone=NEW.timezone AND OLD.paused_due_to_downgrade=NEW.paused_due_to_downgrade)
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;

DROP TRIGGER IF EXISTS reminder_schedules_account_revision_update;
CREATE TRIGGER reminder_schedules_account_revision_update
  AFTER UPDATE OF kind,habit_id,title,destination,time,days_of_week,habit_reminder_mode,timezone,enabled,paused_due_to_downgrade ON reminder_schedules
  BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;

-- v6 preserves the reminder-mode preference. Clean partial v5 packages using
-- the existing exact-identity reset protocol; never rewrite READY archives.
UPDATE account_export_jobs
SET phase='snapshot', snapshot_cursor_json='{"document":"reset"}', capture_attempts=0,
    lease_token=NULL, lease_expires_at=NULL,
    next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE state='preparing';
