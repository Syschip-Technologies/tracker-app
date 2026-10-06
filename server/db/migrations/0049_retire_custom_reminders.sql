-- Retire custom reminder delivery without deleting historical schedules or exports.
-- Deploy with matching Worker; keep already-submitted provider outcomes intact.
-- Pause scheduled dispatch and reminder writes while replacing the guards.
UPDATE reminder_delivery_outbox SET status='suppressed',diagnostic_code='category_retired',
  lease_token=NULL,lease_expires_at=NULL,next_attempt_at=NULL,
  updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='custom' AND submitted_at IS NULL AND status IN ('pending','processing');

UPDATE reminder_schedules SET enabled=0,paused_due_to_downgrade=0,revision=revision+1,
  updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE kind='custom' AND enabled=1 AND NOT EXISTS (
  SELECT 1 FROM account_lifecycle a WHERE a.user_id=reminder_schedules.user_id AND a.state!='active'
);

DROP TRIGGER IF EXISTS reminder_schedule_insert_guard;
DROP TRIGGER IF EXISTS reminder_schedule_enable_guard;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_supported_insert BEFORE INSERT ON reminder_schedules
   WHEN NEW.kind NOT IN ('checkin','habit','resurfacing')
   BEGIN SELECT RAISE(ABORT, 'unsupported_reminder_category'); END;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_supported_enable BEFORE UPDATE OF enabled ON reminder_schedules
   WHEN NEW.enabled=1 AND NEW.kind NOT IN ('checkin','habit','resurfacing')
   BEGIN SELECT RAISE(ABORT, 'unsupported_reminder_category'); END;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
  WHEN
    (NEW.kind = 'resurfacing' AND EXISTS (
      SELECT 1 FROM reminder_schedules WHERE user_id = NEW.user_id AND kind = 'resurfacing'
    ))
    OR (NEW.kind = 'checkin' AND COALESCE((
      SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
        AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
        THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
    ), 0) = 0 AND (NEW.kind != 'checkin' OR EXISTS (
      SELECT 1 FROM reminder_schedules WHERE user_id = NEW.user_id AND kind = 'checkin'
    )))
    OR (NEW.kind = 'checkin' AND COALESCE((
      SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
        AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
        THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
    ), 0) = 1 AND (SELECT COUNT(*) FROM reminder_schedules WHERE user_id = NEW.user_id AND kind = 'checkin') >=
      COALESCE((SELECT max_account_schedules FROM billing_plan_limits WHERE plan = 'pro'), 0))
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_enable_guard BEFORE UPDATE OF enabled ON reminder_schedules
  WHEN OLD.enabled = 0 AND NEW.enabled = 1 AND (
    (NEW.kind = 'checkin' AND COALESCE((
      SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
        AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
        THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
    ), 0) = 0 AND (NEW.kind != 'checkin' OR EXISTS (
      SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
        AND kind = 'checkin' AND enabled=1
    )))
  )
  BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;
