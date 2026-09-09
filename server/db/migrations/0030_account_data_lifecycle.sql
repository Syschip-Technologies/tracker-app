CREATE TABLE IF NOT EXISTS account_runtime_state (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id=1),
  export_requests_enabled INTEGER NOT NULL DEFAULT 0 CHECK (export_requests_enabled IN (0,1)),
  deletion_acceptance_enabled INTEGER NOT NULL DEFAULT 0 CHECK (deletion_acceptance_enabled IN (0,1)),
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO account_runtime_state
  (id, export_requests_enabled, deletion_acceptance_enabled, updated_at)
VALUES (1, 0, 0, '2026-09-08T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS account_lifecycle (
  user_id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','deleting')),
  content_revision INTEGER NOT NULL DEFAULT 0 CHECK (content_revision >= 0),
  deletion_job_id TEXT,
  deletion_accepted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Keep these as separate statements: D1 rejects a single compound SELECT across
-- this many ownership tables. INSERT OR IGNORE preserves the same distinct-user
-- result while allowing the migration to run through D1's normal import path.
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM habits;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM habit_config_versions;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM habit_entries;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM days;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM day_habits;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM day_media;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM media;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM media_storage_objects;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM media_upload_reservations;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_phases;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_events;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_plans;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_event_media;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_phase_media;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_event_media_drafts;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_mutation_versions;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_ingestion_drafts;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_ingestion_attempts;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM story_commit_guards;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM home_resurfacing_daily_cache;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM home_resurfacing_history;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM home_resurfacing_seen;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM user_preferences;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM push_device_tokens;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM billing_customers;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM billing_entitlements;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM billing_access_projection;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM billing_webhook_inbox WHERE user_id IS NOT NULL;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM billing_acquisition_offers;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM billing_analytics_outbox;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM reminder_account_settings;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM reminder_schedules;
INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
SELECT user_id,'active',0,'2026-09-08T00:00:00.000Z','2026-09-08T00:00:00.000Z' FROM reminder_delivery_outbox;

CREATE TABLE IF NOT EXISTS account_export_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','preparing','ready','failed','expired','cleanup')),
  phase TEXT NOT NULL DEFAULT 'snapshot' CHECK (phase IN ('snapshot','archive','finalize','cleanup')),
  generation INTEGER NOT NULL DEFAULT 1,
  capture_attempts INTEGER NOT NULL DEFAULT 0,
  snapshot_revision INTEGER,
  snapshot_at TEXT,
  snapshot_cursor_json TEXT,
  generated_at TEXT NOT NULL,
  ready_at TEXT,
  expires_at TEXT,
  archive_pathname TEXT,
  multipart_upload_id TEXT,
  multipart_part_size INTEGER,
  archive_bytes INTEGER,
  progress_entries INTEGER NOT NULL DEFAULT 0,
  progress_bytes INTEGER NOT NULL DEFAULT 0,
  total_entries INTEGER,
  total_bytes INTEGER,
  lease_token TEXT,
  lease_expires_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_exports_user_request ON account_export_jobs(user_id, request_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_exports_one_active ON account_export_jobs(user_id)
  WHERE state IN ('queued','preparing');
CREATE INDEX IF NOT EXISTS idx_account_exports_due ON account_export_jobs(state,next_attempt_at,created_at);
CREATE INDEX IF NOT EXISTS idx_account_exports_user_created ON account_export_jobs(user_id,created_at);

CREATE TABLE IF NOT EXISTS account_export_artifacts (
  job_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  artifact_key TEXT NOT NULL,
  document_path TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  pathname TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  crc32 INTEGER,
  entry_index INTEGER,
  zip_path TEXT,
  local_offset INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (job_id,generation,artifact_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_export_artifact_path ON account_export_artifacts(pathname);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_export_artifact_sequence
  ON account_export_artifacts(job_id,generation,document_path,sequence);

CREATE TABLE IF NOT EXISTS account_export_parts (
  job_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  part_number INTEGER NOT NULL CHECK (part_number > 0),
  etag TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (job_id,generation,part_number)
);

CREATE TABLE IF NOT EXISTS account_export_media_pins (
  job_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  pathname TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  crc32 INTEGER,
  crc_state INTEGER NOT NULL DEFAULT 4294967295,
  crc_offset INTEGER NOT NULL DEFAULT 0 CHECK (crc_offset >= 0),
  entry_index INTEGER,
  zip_path TEXT,
  local_offset INTEGER,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (job_id,generation,pathname)
);
CREATE INDEX IF NOT EXISTS idx_account_export_pins_pathname ON account_export_media_pins(pathname,expires_at);

CREATE TRIGGER account_export_artifact_job_guard BEFORE INSERT ON account_export_artifacts
WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
  WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
BEGIN SELECT RAISE(ABORT,'export_job_inactive'); END;
CREATE TRIGGER account_export_part_job_guard BEFORE INSERT ON account_export_parts
WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
  WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
BEGIN SELECT RAISE(ABORT,'export_job_inactive'); END;

CREATE TABLE IF NOT EXISTS account_deletion_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  session_digest TEXT NOT NULL,
  email_digest TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified','consumed','expired')),
  verify_attempts INTEGER NOT NULL DEFAULT 0,
  proof_digest TEXT,
  proof_expires_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_deletion_challenges_user ON account_deletion_challenges(user_id,created_at);

CREATE TABLE IF NOT EXISTS account_deletion_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE,
  request_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','retrying','needs_attention','complete')),
  phase TEXT NOT NULL DEFAULT 'revoke' CHECK (phase IN ('revoke','storage','database','providers','verify','complete')),
  auth_user_deleted INTEGER NOT NULL DEFAULT 0 CHECK (auth_user_deleted IN (0,1)),
  revenuecat_deleted INTEGER NOT NULL DEFAULT 0 CHECK (revenuecat_deleted IN (0,1)),
  storage_cursor TEXT,
  storage_sweep INTEGER NOT NULL DEFAULT 0,
  late_storage_sweep INTEGER NOT NULL DEFAULT 0 CHECK (late_storage_sweep IN (0,1)),
  lease_token TEXT,
  lease_expires_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  error_code TEXT,
  provider_refs_json TEXT NOT NULL DEFAULT '[]',
  accepted_at TEXT NOT NULL,
  completed_at TEXT,
  retire_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_deletions_due ON account_deletion_jobs(state,next_attempt_at,accepted_at);

ALTER TABLE media ADD COLUMN display_pathname TEXT;
ALTER TABLE media ADD COLUMN original_fidelity TEXT NOT NULL DEFAULT 'legacy-stored'
  CHECK (original_fidelity IN ('source-preserved','legacy-stored'));
ALTER TABLE media ADD COLUMN display_content_type TEXT;
ALTER TABLE media ADD COLUMN display_bytes INTEGER;
ALTER TABLE media ADD COLUMN display_width INTEGER;
ALTER TABLE media ADD COLUMN display_height INTEGER;

DROP TRIGGER IF EXISTS media_storage_allocation_immutable;
DROP TRIGGER IF EXISTS media_allocation_immutable;
DROP TRIGGER IF EXISTS day_media_accounting_guard;
DROP TRIGGER IF EXISTS story_event_media_accounting_guard;
DROP TRIGGER IF EXISTS story_phase_media_accounting_guard;
DROP TRIGGER IF EXISTS story_event_media_drafts_accounting_guard;
DROP TRIGGER IF EXISTS media_reservation_quota_insert;
DROP TRIGGER IF EXISTS media_reservation_quota_complete;

ALTER TABLE media_storage_objects RENAME TO media_storage_objects_t0029;
CREATE TABLE media_storage_objects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  pathname TEXT NOT NULL,
  media_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('original','display','preview')),
  byte_size INTEGER CHECK (byte_size IS NULL OR byte_size >= 0),
  status TEXT NOT NULL CHECK (status IN ('stored','pending_delete','cleanup_pending')),
  reservation_id TEXT,
  delete_attempts INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO media_storage_objects
SELECT id,user_id,pathname,media_id,role,byte_size,status,reservation_id,delete_attempts,last_error_code,created_at,updated_at
FROM media_storage_objects_t0029;
DROP TABLE media_storage_objects_t0029;
CREATE UNIQUE INDEX idx_media_storage_pathname ON media_storage_objects(pathname);
CREATE INDEX idx_media_storage_user_status ON media_storage_objects(user_id,status);
CREATE INDEX idx_media_storage_media_id ON media_storage_objects(user_id,media_id);

CREATE TRIGGER account_export_pin_stored_guard BEFORE INSERT ON account_export_media_pins
WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
  WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing') OR NOT EXISTS (
  SELECT 1 FROM media_storage_objects
  WHERE pathname=NEW.pathname AND user_id=NEW.user_id AND media_id=NEW.media_id
    AND role='original' AND status='stored' AND byte_size=NEW.byte_size
)
OR EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'media_unavailable'); END;

CREATE TRIGGER media_allocation_immutable BEFORE UPDATE OF user_id,original_pathname,display_pathname,thumb_pathname ON media
WHEN OLD.user_id != NEW.user_id OR OLD.original_pathname != NEW.original_pathname
  OR OLD.display_pathname IS NOT NEW.display_pathname OR OLD.thumb_pathname != NEW.thumb_pathname
BEGIN SELECT RAISE(ABORT,'media_allocation_immutable'); END;
CREATE TRIGGER media_storage_allocation_immutable BEFORE UPDATE OF user_id,pathname,media_id,role ON media_storage_objects
WHEN OLD.user_id != NEW.user_id OR OLD.pathname != NEW.pathname OR OLD.media_id != NEW.media_id OR OLD.role != NEW.role
BEGIN SELECT RAISE(ABORT,'media_allocation_immutable'); END;
CREATE TRIGGER media_storage_role_unique BEFORE INSERT ON media_storage_objects
WHEN EXISTS (SELECT 1 FROM media_storage_objects
  WHERE user_id=NEW.user_id AND media_id=NEW.media_id AND role=NEW.role AND pathname!=NEW.pathname)
BEGIN SELECT RAISE(ABORT,'media_role_already_allocated'); END;

CREATE TRIGGER media_storage_pin_delete_guard BEFORE DELETE ON media_storage_objects
WHEN EXISTS (SELECT 1 FROM account_export_media_pins WHERE pathname=OLD.pathname AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
BEGIN SELECT RAISE(ABORT,'export_media_pinned'); END;
CREATE TRIGGER media_storage_pin_status_guard BEFORE UPDATE OF status ON media_storage_objects
WHEN OLD.status='stored' AND NEW.status!='stored'
  AND EXISTS (SELECT 1 FROM account_export_media_pins WHERE pathname=OLD.pathname AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
BEGIN SELECT RAISE(ABORT,'export_media_pinned'); END;

CREATE TRIGGER media_storage_account_active_insert BEFORE INSERT ON media_storage_objects
WHEN NEW.status='stored' AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER media_storage_account_active_update BEFORE UPDATE OF status ON media_storage_objects
WHEN NEW.status='stored' AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER media_reservation_account_active_insert BEFORE INSERT ON media_upload_reservations
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER media_reservation_account_active_update BEFORE UPDATE ON media_upload_reservations
WHEN NEW.status IN ('active','completed') AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

CREATE TRIGGER billing_customer_account_active_insert BEFORE INSERT ON billing_customers
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_webhook_account_active_insert BEFORE INSERT ON billing_webhook_inbox
WHEN NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_webhook_account_active_update BEFORE UPDATE OF user_id ON billing_webhook_inbox
WHEN NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_entitlement_account_active_insert BEFORE INSERT ON billing_entitlements
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_entitlement_account_active_update BEFORE UPDATE ON billing_entitlements
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_projection_account_active_insert BEFORE INSERT ON billing_access_projection
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_projection_account_active_update BEFORE UPDATE ON billing_access_projection
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_offer_account_active_insert BEFORE INSERT ON billing_acquisition_offers
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_offer_account_active_update BEFORE UPDATE ON billing_acquisition_offers
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER reminder_outbox_account_active_insert BEFORE INSERT ON reminder_delivery_outbox
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER push_token_account_active_insert BEFORE INSERT ON push_device_tokens
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER push_token_account_active_update BEFORE UPDATE OF enabled,fcm_token ON push_device_tokens
WHEN NEW.enabled=1 AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_ingestion_draft_account_active_insert BEFORE INSERT ON story_ingestion_drafts
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_ingestion_draft_account_active_update BEFORE UPDATE ON story_ingestion_drafts
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_ingestion_attempt_account_active_insert BEFORE INSERT ON story_ingestion_attempts
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_event_media_drafts_account_active_insert BEFORE INSERT ON story_event_media_drafts
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_event_media_drafts_account_active_update BEFORE UPDATE ON story_event_media_drafts
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_mutation_versions_account_active_insert BEFORE INSERT ON story_mutation_versions
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_mutation_versions_account_active_update BEFORE UPDATE ON story_mutation_versions
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER story_commit_guards_account_active_insert BEFORE INSERT ON story_commit_guards
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER home_resurfacing_cache_account_active_insert BEFORE INSERT ON home_resurfacing_daily_cache
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER home_resurfacing_cache_account_active_update BEFORE UPDATE ON home_resurfacing_daily_cache
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER home_resurfacing_history_account_active_insert BEFORE INSERT ON home_resurfacing_history
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER home_resurfacing_seen_account_active_insert BEFORE INSERT ON home_resurfacing_seen
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER home_resurfacing_seen_account_active_update BEFORE UPDATE ON home_resurfacing_seen
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;
CREATE TRIGGER billing_analytics_account_active_insert BEFORE INSERT ON billing_analytics_outbox
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT,'account_inactive'); END;

CREATE TRIGGER day_media_accounting_guard BEFORE INSERT ON day_media
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname=m.original_pathname AND original.user_id=m.user_id AND original.media_id=m.id AND original.role='original' AND original.status='stored'
  JOIN media_storage_objects preview ON preview.pathname=m.thumb_pathname AND preview.user_id=m.user_id AND preview.media_id=m.id AND preview.role='preview' AND preview.status='stored'
  WHERE m.user_id=NEW.user_id AND m.id=NEW.media_id
    AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
)
BEGIN SELECT RAISE(ABORT,'upload_reservation_required'); END;
CREATE TRIGGER story_event_media_accounting_guard BEFORE INSERT ON story_event_media
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname=m.original_pathname AND original.user_id=m.user_id AND original.media_id=m.id AND original.role='original' AND original.status='stored'
  JOIN media_storage_objects preview ON preview.pathname=m.thumb_pathname AND preview.user_id=m.user_id AND preview.media_id=m.id AND preview.role='preview' AND preview.status='stored'
  WHERE m.user_id=NEW.user_id AND m.id=NEW.media_id
    AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
)
BEGIN SELECT RAISE(ABORT,'upload_reservation_required'); END;
CREATE TRIGGER story_phase_media_accounting_guard BEFORE INSERT ON story_phase_media
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname=m.original_pathname AND original.user_id=m.user_id AND original.media_id=m.id AND original.role='original' AND original.status='stored'
  JOIN media_storage_objects preview ON preview.pathname=m.thumb_pathname AND preview.user_id=m.user_id AND preview.media_id=m.id AND preview.role='preview' AND preview.status='stored'
  WHERE m.user_id=NEW.user_id AND m.id=NEW.media_id
    AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
)
BEGIN SELECT RAISE(ABORT,'upload_reservation_required'); END;
CREATE TRIGGER story_event_media_drafts_accounting_guard BEFORE INSERT ON story_event_media_drafts
WHEN NOT EXISTS (
  SELECT 1 FROM media m
  JOIN media_storage_objects original ON original.pathname=m.original_pathname AND original.user_id=m.user_id AND original.media_id=m.id AND original.role='original' AND original.status='stored'
  JOIN media_storage_objects preview ON preview.pathname=m.thumb_pathname AND preview.user_id=m.user_id AND preview.media_id=m.id AND preview.role='preview' AND preview.status='stored'
  WHERE m.user_id=NEW.user_id AND m.id=NEW.media_id
    AND (m.display_pathname IS NULL OR EXISTS (SELECT 1 FROM media_storage_objects display WHERE display.pathname=m.display_pathname AND display.user_id=m.user_id AND display.media_id=m.id AND display.role='display' AND display.status='stored'))
)
BEGIN SELECT RAISE(ABORT,'upload_reservation_required'); END;

CREATE TRIGGER media_reservation_quota_insert BEFORE INSERT ON media_upload_reservations
WHEN COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id=1),0)=1
 AND ((SELECT COALESCE(SUM(byte_size),0) FROM media_storage_objects WHERE user_id=NEW.user_id AND status IN ('stored','pending_delete','cleanup_pending'))
 + (SELECT COALESCE(SUM(expected_bytes),0) FROM media_upload_reservations WHERE user_id=NEW.user_id AND status IN ('active','cleanup_pending'))
 + NEW.expected_bytes) > COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan=COALESCE((SELECT CASE WHEN plan='pro'
 AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ','now') AND environment=(SELECT environment FROM billing_runtime_state WHERE id=1)
 AND policy_version=(SELECT policy_version FROM billing_runtime_state WHERE id=1) THEN 'pro' ELSE 'free' END
 FROM billing_access_projection WHERE user_id=NEW.user_id),'free')),0)
BEGIN SELECT RAISE(ABORT,'quota_exceeded:storage_bytes'); END;
CREATE TRIGGER media_reservation_quota_complete BEFORE UPDATE OF status ON media_upload_reservations
WHEN OLD.status='active' AND NEW.status='completed' AND COALESCE((SELECT quota_enforcement_enabled FROM billing_runtime_state WHERE id=1),0)=1
 AND ((SELECT COALESCE(SUM(byte_size),0) FROM media_storage_objects WHERE user_id=NEW.user_id AND status IN ('stored','pending_delete','cleanup_pending'))
 + (SELECT COALESCE(SUM(expected_bytes),0) FROM media_upload_reservations WHERE user_id=NEW.user_id AND id!=NEW.id AND status IN ('active','cleanup_pending')))
 > COALESCE((SELECT max_storage_bytes FROM billing_plan_limits WHERE plan=COALESCE((SELECT CASE WHEN plan='pro'
 AND valid_until > strftime('%Y-%m-%dT%H:%M:%fZ','now') AND environment=(SELECT environment FROM billing_runtime_state WHERE id=1)
 AND policy_version=(SELECT policy_version FROM billing_runtime_state WHERE id=1) THEN 'pro' ELSE 'free' END
 FROM billing_access_projection WHERE user_id=NEW.user_id),'free')),0)
BEGIN SELECT RAISE(ABORT,'quota_exceeded:storage_bytes'); END;

CREATE TRIGGER IF NOT EXISTS days_account_active_insert BEFORE INSERT ON days
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS days_account_active_update BEFORE UPDATE ON days
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS days_account_revision_insert AFTER INSERT ON days
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS days_account_revision_update AFTER UPDATE ON days
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS days_account_revision_delete AFTER DELETE ON days
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS day_habits_account_active_insert BEFORE INSERT ON day_habits
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS day_habits_account_active_update BEFORE UPDATE ON day_habits
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS day_habits_account_revision_insert AFTER INSERT ON day_habits
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS day_habits_account_revision_update AFTER UPDATE ON day_habits
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS day_habits_account_revision_delete AFTER DELETE ON day_habits
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS day_media_account_active_insert BEFORE INSERT ON day_media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS day_media_account_active_update BEFORE UPDATE ON day_media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS day_media_account_revision_insert AFTER INSERT ON day_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS day_media_account_revision_update AFTER UPDATE ON day_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS day_media_account_revision_delete AFTER DELETE ON day_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS habits_account_active_insert BEFORE INSERT ON habits
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS habits_account_active_update BEFORE UPDATE ON habits
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS habits_account_revision_insert AFTER INSERT ON habits
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS habits_account_revision_update AFTER UPDATE ON habits
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS habits_account_revision_delete AFTER DELETE ON habits
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS habit_config_versions_account_active_insert BEFORE INSERT ON habit_config_versions
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS habit_config_versions_account_active_update BEFORE UPDATE ON habit_config_versions
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS habit_config_versions_account_revision_insert AFTER INSERT ON habit_config_versions
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS habit_config_versions_account_revision_update AFTER UPDATE ON habit_config_versions
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS habit_config_versions_account_revision_delete AFTER DELETE ON habit_config_versions
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS habit_entries_account_active_insert BEFORE INSERT ON habit_entries
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS habit_entries_account_active_update BEFORE UPDATE ON habit_entries
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS habit_entries_account_revision_insert AFTER INSERT ON habit_entries
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS habit_entries_account_revision_update AFTER UPDATE ON habit_entries
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS habit_entries_account_revision_delete AFTER DELETE ON habit_entries
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS story_phases_account_active_insert BEFORE INSERT ON story_phases
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_phases_account_active_update BEFORE UPDATE ON story_phases
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_phases_account_revision_insert AFTER INSERT ON story_phases
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_phases_account_revision_update AFTER UPDATE ON story_phases
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_phases_account_revision_delete AFTER DELETE ON story_phases
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS story_events_account_active_insert BEFORE INSERT ON story_events
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_events_account_active_update BEFORE UPDATE ON story_events
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_events_account_revision_insert AFTER INSERT ON story_events
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_events_account_revision_update AFTER UPDATE ON story_events
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_events_account_revision_delete AFTER DELETE ON story_events
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS story_plans_account_active_insert BEFORE INSERT ON story_plans
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_plans_account_active_update BEFORE UPDATE ON story_plans
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_plans_account_revision_insert AFTER INSERT ON story_plans
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_plans_account_revision_update AFTER UPDATE ON story_plans
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_plans_account_revision_delete AFTER DELETE ON story_plans
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS story_event_media_account_active_insert BEFORE INSERT ON story_event_media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_event_media_account_active_update BEFORE UPDATE ON story_event_media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_event_media_account_revision_insert AFTER INSERT ON story_event_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_event_media_account_revision_update AFTER UPDATE ON story_event_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_event_media_account_revision_delete AFTER DELETE ON story_event_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS story_phase_media_account_active_insert BEFORE INSERT ON story_phase_media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_phase_media_account_active_update BEFORE UPDATE ON story_phase_media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS story_phase_media_account_revision_insert AFTER INSERT ON story_phase_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_phase_media_account_revision_update AFTER UPDATE ON story_phase_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS story_phase_media_account_revision_delete AFTER DELETE ON story_phase_media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS user_preferences_account_active_insert BEFORE INSERT ON user_preferences
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS user_preferences_account_active_update BEFORE UPDATE ON user_preferences
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS user_preferences_account_revision_insert AFTER INSERT ON user_preferences
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS user_preferences_account_revision_update AFTER UPDATE ON user_preferences
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS user_preferences_account_revision_delete AFTER DELETE ON user_preferences
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS reminder_account_settings_account_active_insert BEFORE INSERT ON reminder_account_settings
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS reminder_account_settings_account_active_update BEFORE UPDATE ON reminder_account_settings
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS reminder_account_settings_account_revision_insert AFTER INSERT ON reminder_account_settings
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS reminder_account_settings_account_revision_update AFTER UPDATE ON reminder_account_settings
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS reminder_account_settings_account_revision_delete AFTER DELETE ON reminder_account_settings
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_active_insert BEFORE INSERT ON reminder_schedules
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_active_update BEFORE UPDATE ON reminder_schedules
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
 AND NOT (OLD.enabled=1 AND NEW.enabled=0
   AND OLD.kind=NEW.kind AND OLD.habit_id IS NEW.habit_id AND OLD.title IS NEW.title
   AND OLD.destination=NEW.destination AND OLD.time=NEW.time AND OLD.days_of_week=NEW.days_of_week
   AND OLD.timezone=NEW.timezone AND OLD.paused_due_to_downgrade=NEW.paused_due_to_downgrade)
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_revision_insert AFTER INSERT ON reminder_schedules
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_revision_update
AFTER UPDATE OF kind,habit_id,title,destination,time,days_of_week,timezone,enabled,paused_due_to_downgrade ON reminder_schedules
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS reminder_schedules_account_revision_delete AFTER DELETE ON reminder_schedules
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;

CREATE TRIGGER IF NOT EXISTS media_account_active_insert BEFORE INSERT ON media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS media_account_active_update BEFORE UPDATE ON media
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS media_account_revision_insert AFTER INSERT ON media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS media_account_revision_update AFTER UPDATE ON media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=NEW.user_id; END;
CREATE TRIGGER IF NOT EXISTS media_account_revision_delete AFTER DELETE ON media
BEGIN UPDATE account_lifecycle SET content_revision=content_revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=OLD.user_id; END;
