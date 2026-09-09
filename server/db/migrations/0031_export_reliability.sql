CREATE TABLE IF NOT EXISTS account_export_generations (
  job_id TEXT NOT NULL REFERENCES account_export_jobs(id) ON DELETE CASCADE,
  generation INTEGER NOT NULL,
  snapshot_sealed_at TEXT,
  plan_cursor_json TEXT,
  progress_at TEXT NOT NULL,
  scratch_expires_at TEXT NOT NULL,
  entry_count INTEGER CHECK (entry_count IS NULL OR entry_count >= 0),
  central_offset INTEGER CHECK (central_offset IS NULL OR central_offset >= 0),
  central_size INTEGER CHECK (central_size IS NULL OR central_size >= 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (job_id,generation)
);
CREATE INDEX IF NOT EXISTS idx_account_export_generations_progress
  ON account_export_generations(progress_at,scratch_expires_at);

CREATE TABLE IF NOT EXISTS account_export_entries (
  job_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  entry_index INTEGER NOT NULL CHECK (entry_index >= 0),
  path TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  crc32 INTEGER NOT NULL,
  local_offset INTEGER NOT NULL CHECK (local_offset >= 0),
  central_offset INTEGER NOT NULL CHECK (central_offset >= 0),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('artifact','media')),
  source_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (job_id,generation,entry_index),
  FOREIGN KEY (job_id,generation)
    REFERENCES account_export_generations(job_id,generation) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_export_entries_path
  ON account_export_entries(job_id,generation,path);
CREATE INDEX IF NOT EXISTS idx_account_export_entries_local
  ON account_export_entries(job_id,generation,local_offset);
CREATE INDEX IF NOT EXISTS idx_account_export_entries_central
  ON account_export_entries(job_id,generation,central_offset);

CREATE TRIGGER IF NOT EXISTS account_export_generation_job_guard
BEFORE INSERT ON account_export_generations
WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
  WHERE id=NEW.job_id AND generation=NEW.generation AND state IN ('queued','preparing'))
BEGIN SELECT RAISE(ABORT,'export_job_inactive'); END;

CREATE TRIGGER IF NOT EXISTS account_export_entry_job_guard
BEFORE INSERT ON account_export_entries
WHEN NOT EXISTS (SELECT 1 FROM account_export_jobs
  WHERE id=NEW.job_id AND generation=NEW.generation AND state='preparing')
BEGIN SELECT RAISE(ABORT,'export_job_inactive'); END;

CREATE INDEX IF NOT EXISTS idx_account_export_pins_job_media
  ON account_export_media_pins(job_id,generation,media_id);
CREATE INDEX IF NOT EXISTS idx_account_export_artifact_local
  ON account_export_artifacts(job_id,generation,document_path,local_offset);
