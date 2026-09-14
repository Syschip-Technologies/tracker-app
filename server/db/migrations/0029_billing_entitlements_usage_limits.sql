CREATE TABLE IF NOT EXISTS billing_plan_limits (
  plan TEXT PRIMARY KEY NOT NULL CHECK (plan IN ('free', 'pro')),
  policy_version INTEGER NOT NULL,
  max_active_habits INTEGER NOT NULL CHECK (max_active_habits >= 0),
  max_story_items INTEGER NOT NULL CHECK (max_story_items >= 0),
  max_storage_bytes INTEGER NOT NULL CHECK (max_storage_bytes >= 0),
  max_account_schedules INTEGER NOT NULL CHECK (max_account_schedules >= 0),
  max_habit_schedules INTEGER NOT NULL CHECK (max_habit_schedules >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO billing_plan_limits
  (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, max_account_schedules, max_habit_schedules, created_at, updated_at)
VALUES
  ('free', 1, 3, 8, 250000000, 1, 0, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z'),
  ('pro', 1, 200, 5000, 10000000000, 5, 20, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS billing_runtime_state (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  environment TEXT NOT NULL,
  policy_version INTEGER NOT NULL,
  quota_enforcement_enabled INTEGER NOT NULL DEFAULT 0 CHECK (quota_enforcement_enabled IN (0, 1)),
  reminder_dispatch_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reminder_dispatch_enabled IN (0, 1)),
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO billing_runtime_state
  (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
VALUES (1, 'unconfigured', 1, 0, 0, '2026-09-07T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS billing_customers (
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  app_user_id TEXT NOT NULL,
  account_created_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (environment, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_customers_app_user_env ON billing_customers(environment, app_user_id);

CREATE TABLE IF NOT EXISTS billing_entitlements (
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  is_pro INTEGER NOT NULL DEFAULT 0 CHECK (is_pro IN (0, 1)),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  cadence TEXT CHECK (cadence IS NULL OR cadence IN ('monthly', 'annual')),
  source TEXT CHECK (source IS NULL OR source IN ('paddle', 'apple', 'google', 'multiple')),
  status TEXT NOT NULL,
  product_id TEXT,
  subscriptions_json TEXT NOT NULL DEFAULT '[]',
  trial_starts_at TEXT,
  trial_ends_at TEXT,
  trial_ever_started_at TEXT,
  trial_converted_at TEXT,
  current_period_starts_at TEXT,
  current_period_ends_at TEXT,
  grace_ends_at TEXT,
  billing_issue_at TEXT,
  last_billing_issue_at TEXT,
  last_billing_recovery_at TEXT,
  last_renewal_event_at TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  pending_sync INTEGER NOT NULL DEFAULT 0 CHECK (pending_sync IN (0, 1)),
  last_event_at TEXT,
  last_verified_at TEXT NOT NULL,
  verified_project_id TEXT NOT NULL,
  refresh_generation INTEGER NOT NULL DEFAULT 0,
  refresh_lease_token TEXT,
  refresh_lease_expires_at TEXT,
  last_client_refresh_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (environment, user_id)
);

CREATE TABLE IF NOT EXISTS billing_access_projection (
  user_id TEXT PRIMARY KEY NOT NULL,
  environment TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('free', 'pro')),
  valid_until TEXT,
  entitlement_generation INTEGER NOT NULL DEFAULT 0,
  policy_version INTEGER NOT NULL,
  media_accounting_state TEXT NOT NULL DEFAULT 'pending' CHECK (media_accounting_state IN ('pending', 'ready', 'locked')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_webhook_inbox (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  project_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_timestamp_at TEXT NOT NULL,
  app_user_id TEXT,
  related_app_user_ids TEXT NOT NULL DEFAULT '[]',
  user_id TEXT,
  product_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed', 'failed', 'ignored')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  processed_at TEXT,
  diagnostic_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_inbox_identity ON billing_webhook_inbox(provider, project_id, environment, event_id);
CREATE INDEX IF NOT EXISTS idx_billing_inbox_due ON billing_webhook_inbox(status, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS idx_billing_inbox_app_user ON billing_webhook_inbox(environment, app_user_id);

CREATE TABLE IF NOT EXISTS billing_acquisition_offers (
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  account_created_at TEXT,
  first_qualifying_action_at TEXT,
  eligible_at TEXT,
  claimed_at TEXT,
  shown_at TEXT,
  dismissed_at TEXT,
  converted_at TEXT,
  last_contextual_touch_at TEXT,
  last_contextual_resource TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (environment, user_id)
);

CREATE TABLE IF NOT EXISTS billing_analytics_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  event_name TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  properties_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'delivered', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  delivered_at TEXT,
  diagnostic_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_analytics_dedupe ON billing_analytics_outbox(environment, dedupe_key);
CREATE INDEX IF NOT EXISTS idx_billing_analytics_due ON billing_analytics_outbox(status, next_attempt_at, created_at);

CREATE TABLE IF NOT EXISTS media_storage_objects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  pathname TEXT NOT NULL,
  media_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('original', 'preview')),
  byte_size INTEGER CHECK (byte_size IS NULL OR byte_size >= 0),
  status TEXT NOT NULL CHECK (status IN ('stored', 'pending_delete', 'cleanup_pending')),
  reservation_id TEXT,
  delete_attempts INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_storage_pathname ON media_storage_objects(pathname);
CREATE INDEX IF NOT EXISTS idx_media_storage_user_status ON media_storage_objects(user_id, status);
CREATE INDEX IF NOT EXISTS idx_media_storage_media_id ON media_storage_objects(user_id, media_id);
CREATE INDEX IF NOT EXISTS idx_media_user_created_at ON media(user_id, created_at);

CREATE TABLE IF NOT EXISTS media_upload_reservations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  batch_id TEXT,
  media_id TEXT NOT NULL,
  pathname TEXT NOT NULL,
  expected_bytes INTEGER NOT NULL CHECK (expected_bytes > 0),
  accepted_bytes INTEGER NOT NULL DEFAULT 0 CHECK (accepted_bytes >= 0),
  allowed_pathnames TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'canceled', 'cleanup_pending', 'abandoned')),
  upload_id TEXT,
  content_type TEXT,
  parts_json TEXT NOT NULL DEFAULT '{}',
  lease_expires_at TEXT NOT NULL,
  absolute_expires_at TEXT NOT NULL,
  last_activity_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_reservations_pathname ON media_upload_reservations(pathname);
CREATE INDEX IF NOT EXISTS idx_media_reservations_user_status ON media_upload_reservations(user_id, status, lease_expires_at);

CREATE TRIGGER IF NOT EXISTS media_allocation_immutable BEFORE UPDATE OF user_id, original_pathname, thumb_pathname ON media
WHEN OLD.user_id != NEW.user_id OR OLD.original_pathname != NEW.original_pathname OR OLD.thumb_pathname != NEW.thumb_pathname
BEGIN SELECT RAISE(ABORT, 'media_allocation_immutable'); END;

CREATE TRIGGER IF NOT EXISTS media_storage_allocation_immutable BEFORE UPDATE OF user_id, pathname, media_id, role ON media_storage_objects
WHEN OLD.user_id != NEW.user_id OR OLD.pathname != NEW.pathname OR OLD.media_id != NEW.media_id OR OLD.role != NEW.role
BEGIN SELECT RAISE(ABORT, 'media_allocation_immutable'); END;

CREATE TRIGGER IF NOT EXISTS media_reservation_allocation_immutable BEFORE UPDATE OF user_id, media_id, pathname, allowed_pathnames ON media_upload_reservations
WHEN OLD.user_id != NEW.user_id OR OLD.media_id != NEW.media_id OR OLD.pathname != NEW.pathname OR OLD.allowed_pathnames != NEW.allowed_pathnames
BEGIN SELECT RAISE(ABORT, 'media_allocation_immutable'); END;

CREATE TRIGGER IF NOT EXISTS day_media_accounting_guard BEFORE INSERT ON day_media
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname = m.original_pathname
    AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
  JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
    AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
  WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
)
BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END;

CREATE TRIGGER IF NOT EXISTS story_event_media_accounting_guard BEFORE INSERT ON story_event_media
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname = m.original_pathname
    AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
  JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
    AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
  WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
)
BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END;

CREATE TRIGGER IF NOT EXISTS story_phase_media_accounting_guard BEFORE INSERT ON story_phase_media
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname = m.original_pathname
    AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
  JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
    AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
  WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
)
BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END;

CREATE TRIGGER IF NOT EXISTS story_event_media_drafts_accounting_guard BEFORE INSERT ON story_event_media_drafts
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname = m.original_pathname
    AND original.user_id = m.user_id AND original.media_id = m.id AND original.role = 'original' AND original.status = 'stored'
  JOIN media_storage_objects preview ON preview.pathname = m.thumb_pathname
    AND preview.user_id = m.user_id AND preview.media_id = m.id AND preview.role = 'preview' AND preview.status = 'stored'
  WHERE m.user_id = NEW.user_id AND m.id = NEW.media_id
)
BEGIN SELECT RAISE(ABORT, 'upload_reservation_required'); END;

CREATE TABLE IF NOT EXISTS reminder_account_settings (
  user_id TEXT PRIMARY KEY NOT NULL,
  delivery_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (delivery_opt_in IN (0, 1)),
  timezone TEXT NOT NULL,
  legacy_migrated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminder_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('checkin', 'weekly_reflection', 'custom', 'habit', 'resurfacing')),
  habit_id TEXT,
  title TEXT,
  destination TEXT NOT NULL DEFAULT 'home',
  time TEXT NOT NULL,
  days_of_week TEXT NOT NULL,
  timezone TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  paused_due_to_downgrade INTEGER NOT NULL DEFAULT 0 CHECK (paused_due_to_downgrade IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  next_due_utc TEXT NOT NULL,
  last_delivered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_habit_once ON reminder_schedules(user_id, habit_id) WHERE kind = 'habit';
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_user_kind ON reminder_schedules(user_id, kind, enabled);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_due ON reminder_schedules(enabled, next_due_utc);

CREATE TABLE IF NOT EXISTS reminder_delivery_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  occurrence_key TEXT NOT NULL UNIQUE,
  schedule_id TEXT NOT NULL,
  schedule_revision INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('checkin', 'weekly_reflection', 'custom', 'habit', 'resurfacing')),
  local_day TEXT NOT NULL,
  resurfacing_key TEXT,
  due_utc TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  target_device_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'unknown', 'suppressed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  diagnostic_code TEXT,
  payload TEXT NOT NULL,
  submitted_at TEXT,
  delivered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminder_outbox_due ON reminder_delivery_outbox(status, next_attempt_at, due_utc);
CREATE INDEX IF NOT EXISTS idx_reminder_outbox_user_day ON reminder_delivery_outbox(user_id, local_day, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_outbox_resurfacing_once ON reminder_delivery_outbox(user_id, resurfacing_key) WHERE resurfacing_key IS NOT NULL;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_allocation_immutable BEFORE UPDATE OF user_id, kind, habit_id ON reminder_schedules
WHEN OLD.user_id != NEW.user_id OR OLD.kind != NEW.kind OR OLD.habit_id IS NOT NEW.habit_id
BEGIN SELECT RAISE(ABORT, 'reminder_schedule_allocation_immutable'); END;

CREATE TRIGGER IF NOT EXISTS reminder_schedule_insert_guard BEFORE INSERT ON reminder_schedules
WHEN
  (NEW.kind = 'resurfacing' AND EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id = NEW.user_id AND kind = 'resurfacing'
  ))
  OR (NEW.kind = 'habit' AND COALESCE((
    SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
  ), 0) = 0)
  OR (NEW.kind = 'habit' AND NEW.enabled = 1 AND (SELECT COUNT(*) FROM reminder_schedules WHERE user_id = NEW.user_id AND kind = 'habit' AND enabled = 1) >=
    COALESCE((SELECT max_habit_schedules FROM billing_plan_limits WHERE plan = 'pro'), 0))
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
  (NEW.kind != 'resurfacing' AND COALESCE((
    SELECT CASE WHEN plan = 'pro' AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 1 ELSE 0 END FROM billing_access_projection WHERE user_id = NEW.user_id
  ), 0) = 0 AND (NEW.kind != 'checkin' OR EXISTS (
    SELECT 1 FROM reminder_schedules WHERE user_id=NEW.user_id AND id!=NEW.id
      AND kind NOT IN ('habit', 'resurfacing') AND enabled=1
  )))
  OR (NEW.kind='habit' AND (SELECT count(*) FROM reminder_schedules
    WHERE user_id=NEW.user_id AND kind='habit' AND enabled=1) >=
    COALESCE((SELECT max_habit_schedules FROM billing_plan_limits WHERE plan='pro'), 0))
)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:reminder_schedules'); END;

CREATE TRIGGER IF NOT EXISTS habits_active_quota_insert BEFORE INSERT ON habits
WHEN NEW.archived_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM habits WHERE user_id = NEW.user_id AND id = NEW.id)
  AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
  AND (SELECT COUNT(*) FROM habits WHERE user_id = NEW.user_id AND archived_at IS NULL) >=
    COALESCE((SELECT max_active_habits FROM billing_plan_limits WHERE plan = COALESCE((SELECT CASE WHEN plan = 'pro'
      AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 'pro' ELSE 'free' END FROM billing_access_projection WHERE user_id = NEW.user_id), 'free')), 0)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:active_habits'); END;

CREATE TRIGGER IF NOT EXISTS habits_active_quota_update BEFORE UPDATE OF archived_at ON habits
WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
  AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
  AND (SELECT COUNT(*) FROM habits WHERE user_id = NEW.user_id AND archived_at IS NULL AND id != NEW.id) >=
    COALESCE((SELECT max_active_habits FROM billing_plan_limits WHERE plan = COALESCE((SELECT CASE WHEN plan = 'pro'
      AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 'pro' ELSE 'free' END FROM billing_access_projection WHERE user_id = NEW.user_id), 'free')), 0)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:active_habits'); END;

CREATE TRIGGER IF NOT EXISTS story_events_quota_insert BEFORE INSERT ON story_events
WHEN NOT EXISTS (SELECT 1 FROM story_events WHERE user_id = NEW.user_id AND id = NEW.id)
  AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
  AND ((SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) + (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)) >=
    COALESCE((SELECT max_story_items FROM billing_plan_limits WHERE plan = COALESCE((SELECT CASE WHEN plan = 'pro'
      AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 'pro' ELSE 'free' END FROM billing_access_projection WHERE user_id = NEW.user_id), 'free')), 0)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:story_items'); END;

CREATE TRIGGER IF NOT EXISTS story_phases_quota_insert BEFORE INSERT ON story_phases
WHEN NOT EXISTS (SELECT 1 FROM story_phases WHERE user_id = NEW.user_id AND id = NEW.id)
  AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
  AND ((SELECT COUNT(*) FROM story_events WHERE user_id = NEW.user_id) + (SELECT COUNT(*) FROM story_phases WHERE user_id = NEW.user_id)) >=
    COALESCE((SELECT max_story_items FROM billing_plan_limits WHERE plan = COALESCE((SELECT CASE WHEN plan = 'pro'
      AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 'pro' ELSE 'free' END FROM billing_access_projection WHERE user_id = NEW.user_id), 'free')), 0)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:story_items'); END;

CREATE TRIGGER IF NOT EXISTS media_reservation_accounting_guard BEFORE INSERT ON media_upload_reservations
WHEN COALESCE((SELECT media_accounting_state FROM billing_access_projection WHERE user_id = NEW.user_id), 'pending') != 'ready'
BEGIN SELECT RAISE(ABORT, 'media_accounting_pending'); END;

CREATE TRIGGER IF NOT EXISTS media_reservation_quota_insert BEFORE INSERT ON media_upload_reservations
WHEN COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
  AND ((SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = NEW.user_id AND status IN ('stored', 'pending_delete', 'cleanup_pending')) +
       (SELECT COALESCE(SUM(expected_bytes), 0) FROM media_upload_reservations WHERE user_id = NEW.user_id AND status IN ('active', 'cleanup_pending')) + NEW.expected_bytes) >
    COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = COALESCE((SELECT CASE WHEN plan = 'pro'
      AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 'pro' ELSE 'free' END FROM billing_access_projection WHERE user_id = NEW.user_id), 'free')), 0)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:storage_bytes'); END;

CREATE TRIGGER IF NOT EXISTS media_reservation_quota_complete BEFORE UPDATE OF status ON media_upload_reservations
WHEN OLD.status = 'active' AND NEW.status = 'completed'
  AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id = 1), 0) = 1
  AND ((SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = NEW.user_id AND status IN ('stored', 'pending_delete', 'cleanup_pending')) +
       (SELECT COALESCE(SUM(expected_bytes), 0) FROM media_upload_reservations WHERE user_id = NEW.user_id AND id != NEW.id AND status IN ('active', 'cleanup_pending'))) >
    COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = COALESCE((SELECT CASE WHEN plan = 'pro'
      AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND environment = (SELECT environment FROM billing_runtime_state WHERE id = 1)
      AND policy_version = (SELECT policy_version FROM billing_runtime_state WHERE id = 1)
      THEN 'pro' ELSE 'free' END FROM billing_access_projection WHERE user_id = NEW.user_id), 'free')), 0)
BEGIN SELECT RAISE(ABORT, 'quota_exceeded:storage_bytes'); END;

CREATE TRIGGER IF NOT EXISTS push_device_tokens_single_owner_insert BEFORE INSERT ON push_device_tokens
BEGIN
  UPDATE push_device_tokens SET enabled = 0, revoked_at = NEW.created_at, updated_at = NEW.created_at
  WHERE fcm_token = NEW.fcm_token AND user_id != NEW.user_id AND enabled = 1;
END;

CREATE TRIGGER IF NOT EXISTS push_device_tokens_single_owner_update BEFORE UPDATE OF fcm_token, enabled ON push_device_tokens
WHEN NEW.enabled = 1
BEGIN
  UPDATE push_device_tokens SET enabled = 0, revoked_at = NEW.updated_at, updated_at = NEW.updated_at
  WHERE fcm_token = NEW.fcm_token AND (user_id != NEW.user_id OR device_id != NEW.device_id) AND enabled = 1;
END;
