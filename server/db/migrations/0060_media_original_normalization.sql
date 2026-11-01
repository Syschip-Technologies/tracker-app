-- T0046: an uploaded MP4/QuickTime original may be stored with its container losslessly rearranged so playback
-- starts from the first bytes (faststart: moov before mdat; same samples and metadata, different byte layout).
-- NULL means stored as uploaded. Numbered after T0051's 0058/0059, already applied on preview.
-- Apply before deploying the Worker that writes the column, during a drained HTTP/export pause.
ALTER TABLE media ADD COLUMN original_normalization TEXT
  CHECK (original_normalization IS NULL OR original_normalization = 'mp4-faststart');

-- Export v9 labels these originals `container-normalized`. Reset partial archives through the existing
-- exact-identity cleanup owner; READY archives retain their bytes.
UPDATE account_export_jobs
SET phase='snapshot', snapshot_cursor_json='{"document":"reset"}', capture_attempts=0,
    lease_token=NULL, lease_expires_at=NULL,
    next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE state='preparing';
