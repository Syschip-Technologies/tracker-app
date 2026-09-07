CREATE TABLE IF NOT EXISTS billing_plan_limits (
  plan TEXT PRIMARY KEY NOT NULL,
  max_active_habits INTEGER NOT NULL,
  max_story_items INTEGER NOT NULL,
  max_storage_bytes INTEGER NOT NULL,
  max_account_schedules INTEGER NOT NULL,
  max_habit_schedules INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO billing_plan_limits (plan, max_active_habits, max_story_items, max_storage_bytes, max_account_schedules, max_habit_schedules, created_at, updated_at)
VALUES
  ('free', 3, 8, 250000000, 1, 0, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z'),
  ('pro', 200, 5000, 10000000000, 5, 20, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS billing_customers (
  user_id TEXT PRIMARY KEY NOT NULL,
  environment TEXT NOT NULL,
  app_user_id TEXT NOT NULL,
  revenue_cat_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_customers_app_user_env ON billing_customers(environment, app_user_id);

CREATE TABLE IF NOT EXISTS billing_entitlements (
  user_id TEXT PRIMARY KEY NOT NULL,
  is_pro INTEGER NOT NULL DEFAULT 0,
  plan TEXT NOT NULL DEFAULT 'free',
  cadence TEXT,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  trial_starts_at TEXT,
  trial_ends_at TEXT,
  current_period_starts_at TEXT,
  current_period_ends_at TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  last_verified_at TEXT NOT NULL,
  fencing_generation INTEGER NOT NULL DEFAULT 1,
  raw_snapshot TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_webhook_inbox (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL DEFAULT 'revenuecat',
  environment TEXT NOT NULL,
  event_type TEXT NOT NULL,
  app_user_id TEXT NOT NULL,
  user_id TEXT,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_expires_at TEXT,
  processed_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_billing_inbox_status ON billing_webhook_inbox(status, created_at);
CREATE INDEX IF NOT EXISTS idx_billing_inbox_app_user ON billing_webhook_inbox(app_user_id);

CREATE TABLE IF NOT EXISTS billing_acquisition_offers (
  user_id TEXT PRIMARY KEY NOT NULL,
  first_qualifying_action_at TEXT,
  shown_at TEXT,
  dismissed_at TEXT,
  converted_at TEXT,
  last_contextual_touch_at TEXT,
  last_contextual_resource TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_storage_objects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  pathname TEXT NOT NULL,
  media_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'original',
  byte_size INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'stored',
  reservation_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_storage_pathname ON media_storage_objects(pathname);
CREATE INDEX IF NOT EXISTS idx_media_storage_user_status ON media_storage_objects(user_id, status);
CREATE INDEX IF NOT EXISTS idx_media_storage_media_id ON media_storage_objects(user_id, media_id);

CREATE TABLE IF NOT EXISTS media_upload_reservations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  batch_id TEXT,
  media_id TEXT NOT NULL,
  expected_bytes INTEGER NOT NULL,
  allowed_pathnames TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  lease_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_reservations_user_status ON media_upload_reservations(user_id, status, lease_expires_at);

CREATE TABLE IF NOT EXISTS reminder_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  habit_id TEXT,
  title TEXT,
  time TEXT NOT NULL,
  days_of_week TEXT NOT NULL,
  timezone TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  paused_due_to_downgrade INTEGER NOT NULL DEFAULT 0,
  next_due_utc TEXT NOT NULL,
  last_delivered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_user_kind ON reminder_schedules(user_id, kind, enabled);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_due ON reminder_schedules(enabled, next_due_utc);

CREATE TABLE IF NOT EXISTS reminder_delivery_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  schedule_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  due_utc TEXT NOT NULL,
  target_device_token_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  lease_token TEXT,
  lease_expires_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminder_outbox_status_due ON reminder_delivery_outbox(status, due_utc);

-- Triggers for atomic quota enforcement
CREATE TRIGGER IF NOT EXISTS habits_active_quota_insert
BEFORE INSERT ON habits
WHEN NEW.archived_at IS NULL
  AND (
    SELECT COUNT(*) FROM habits
    WHERE user_id = NEW.user_id AND archived_at IS NULL
  ) >= (
    SELECT max_active_habits FROM billing_plan_limits
    WHERE plan = COALESCE((
      SELECT plan FROM billing_entitlements
      WHERE user_id = NEW.user_id AND is_pro = 1
    ), 'free')
  )
BEGIN
  SELECT RAISE(ABORT, 'quota_exceeded:active_habits');
END;

CREATE TRIGGER IF NOT EXISTS habits_active_quota_update
BEFORE UPDATE OF archived_at ON habits
WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
  AND (
    SELECT COUNT(*) FROM habits
    WHERE user_id = NEW.user_id AND archived_at IS NULL AND id != NEW.id
  ) >= (
    SELECT max_active_habits FROM billing_plan_limits
    WHERE plan = COALESCE((
      SELECT plan FROM billing_entitlements
      WHERE user_id = NEW.user_id AND is_pro = 1
    ), 'free')
  )
BEGIN
  SELECT RAISE(ABORT, 'quota_exceeded:active_habits');
END;

CREATE TRIGGER IF NOT EXISTS story_events_quota_insert
BEFORE INSERT ON story_events
WHEN (
    (SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) +
    (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)
  ) >= (
    SELECT max_story_items FROM billing_plan_limits
    WHERE plan = COALESCE((
      SELECT plan FROM billing_entitlements
      WHERE user_id = NEW.user_id AND is_pro = 1
    ), 'free')
  )
BEGIN
  SELECT RAISE(ABORT, 'quota_exceeded:story_items');
END;

CREATE TRIGGER IF NOT EXISTS story_phases_quota_insert
BEFORE INSERT ON story_phases
WHEN (
    (SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) +
    (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)
  ) >= (
    SELECT max_story_items FROM billing_plan_limits
    WHERE plan = COALESCE((
      SELECT plan FROM billing_entitlements
      WHERE user_id = NEW.user_id AND is_pro = 1
    ), 'free')
  )
BEGIN
  SELECT RAISE(ABORT, 'quota_exceeded:story_items');
END;

CREATE TRIGGER IF NOT EXISTS push_device_tokens_single_owner
BEFORE INSERT ON push_device_tokens
BEGIN
  UPDATE push_device_tokens
  SET enabled = 0, revoked_at = NEW.created_at
  WHERE fcm_token = NEW.fcm_token AND user_id != NEW.user_id AND enabled = 1;
END;
