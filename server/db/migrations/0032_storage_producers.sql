CREATE TABLE account_storage_producers (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  pathname TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('put','create','part','complete')),
  upload_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('pending','uncertain','multipart')),
  started_at TEXT NOT NULL,
  deadline_at TEXT NOT NULL
);
CREATE INDEX idx_account_storage_producers_owner ON account_storage_producers(user_id,state);
CREATE INDEX idx_account_storage_producers_upload ON account_storage_producers(pathname,upload_id);
-- Re-enable only after all producer entry points run the tracked-write version.
UPDATE account_runtime_state SET export_requests_enabled=0,deletion_acceptance_enabled=0;
