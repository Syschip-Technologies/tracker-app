-- Global maintenance queries cannot use indexes whose first column is user_id.
ALTER TABLE media_storage_objects ADD COLUMN unattached_expires_at TEXT;
UPDATE media_storage_objects
SET unattached_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+1 day')
WHERE status='stored' AND NOT EXISTS (
  SELECT 1 FROM media WHERE media.user_id=media_storage_objects.user_id AND media.id=media_storage_objects.media_id
);
CREATE INDEX IF NOT EXISTS idx_media_storage_unattached ON media_storage_objects(status, unattached_expires_at);
CREATE INDEX IF NOT EXISTS idx_media_storage_cleanup ON media_storage_objects(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_media_reservations_cleanup ON media_upload_reservations(status, lease_expires_at);
CREATE INDEX IF NOT EXISTS idx_account_exports_expiry ON account_export_jobs(state, expires_at);
CREATE INDEX IF NOT EXISTS idx_billing_entitlements_pending ON billing_entitlements(environment, pending_sync, updated_at);
CREATE INDEX IF NOT EXISTS idx_billing_entitlements_expiry ON billing_entitlements(environment, is_pro, current_period_ends_at, last_verified_at, updated_at);
CREATE INDEX IF NOT EXISTS idx_billing_inbox_project_due ON billing_webhook_inbox(environment, project_id, status, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS idx_billing_analytics_environment_due ON billing_analytics_outbox(environment, status, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS idx_billing_analytics_cleanup ON billing_analytics_outbox(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_reminder_outbox_expiry ON reminder_delivery_outbox(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_reminder_outbox_lease ON reminder_delivery_outbox(status, lease_expires_at);
CREATE INDEX IF NOT EXISTS idx_reminder_outbox_cleanup ON reminder_delivery_outbox(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_retention_activity_days_cleanup ON retention_activity_days(occurred_at);
CREATE INDEX IF NOT EXISTS idx_retention_source_exposures_cleanup ON retention_source_exposures(exposed_at);
CREATE INDEX IF NOT EXISTS idx_account_deletions_retire ON account_deletion_jobs(state, retire_at);

-- Maintain orphan eligibility at the write boundary, including legacy upload callers.
-- The sweeper rechecks the absence of media before claiming an object for deletion.
CREATE TRIGGER IF NOT EXISTS media_storage_track_unattached AFTER INSERT ON media_storage_objects
WHEN NEW.status='stored' AND NOT EXISTS (SELECT 1 FROM media WHERE user_id=NEW.user_id AND id=NEW.media_id)
BEGIN
  UPDATE media_storage_objects SET unattached_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ', NEW.updated_at, '+1 day') WHERE id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS media_storage_clear_unattached AFTER INSERT ON media
BEGIN
  UPDATE media_storage_objects SET unattached_expires_at=NULL WHERE user_id=NEW.user_id AND media_id=NEW.id AND unattached_expires_at IS NOT NULL;
END;
CREATE TRIGGER IF NOT EXISTS media_storage_retrack_unattached AFTER DELETE ON media
BEGIN
  UPDATE media_storage_objects SET unattached_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 day')
    WHERE user_id=OLD.user_id AND media_id=OLD.id AND status='stored';
END;
