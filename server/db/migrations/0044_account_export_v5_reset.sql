-- Canonical archive v5 excludes retired plans and operational acquisition/offer state,
-- adds portable display preferences and complete saved-collection counts.
-- Pause HTTP and scheduled producers and drain existing executions before applying.
-- Restart in-flight v2/v3/v4 archives via the existing reset protocol: it cleans
-- exact scratch/archive/multipart identities before generating a fresh snapshot.
-- Completed historical archives and saved account content are deliberately untouched.
UPDATE account_export_jobs
SET phase='snapshot', snapshot_cursor_json='{"document":"reset"}', capture_attempts=0,
    lease_token=NULL, lease_expires_at=NULL,
    next_attempt_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE state='preparing';
