CREATE TABLE story_mutation_versions (
  user_id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER story_phases_version_insert AFTER INSERT ON story_phases BEGIN
  INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
  ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
END;
CREATE TRIGGER story_phases_version_update AFTER UPDATE ON story_phases BEGIN
  INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
  ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
END;
CREATE TRIGGER story_phases_version_delete AFTER DELETE ON story_phases BEGIN
  INSERT INTO story_mutation_versions(user_id, version) VALUES (OLD.user_id, 1)
  ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
END;
CREATE TRIGGER story_events_version_insert AFTER INSERT ON story_events BEGIN
  INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
  ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
END;
CREATE TRIGGER story_events_version_update AFTER UPDATE ON story_events BEGIN
  INSERT INTO story_mutation_versions(user_id, version) VALUES (NEW.user_id, 1)
  ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
END;
CREATE TRIGGER story_events_version_delete AFTER DELETE ON story_events BEGIN
  INSERT INTO story_mutation_versions(user_id, version) VALUES (OLD.user_id, 1)
  ON CONFLICT(user_id) DO UPDATE SET version = version + 1;
END;

CREATE TRIGGER story_phases_overlap_insert BEFORE INSERT ON story_phases
WHEN EXISTS (
  SELECT 1
  FROM (
    SELECT NEW.start_date AS boundary
    UNION SELECT start_date FROM story_phases WHERE user_id = NEW.user_id
  ) boundaries
  WHERE boundary BETWEEN NEW.start_date AND COALESCE(NEW.end_date, '9999-12-31')
    AND 1 + (
      SELECT COUNT(*) FROM story_phases existing
      WHERE existing.user_id = NEW.user_id
        AND existing.start_date <= boundary
        AND COALESCE(existing.end_date, '9999-12-31') >= boundary
    ) > 3
)
BEGIN
  SELECT RAISE(ABORT, 'story_phase_overlap');
END;

CREATE TRIGGER story_phases_overlap_update BEFORE UPDATE OF start_date, end_date ON story_phases
WHEN EXISTS (
  SELECT 1
  FROM (
    SELECT NEW.start_date AS boundary
    UNION SELECT start_date FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id
  ) boundaries
  WHERE boundary BETWEEN NEW.start_date AND COALESCE(NEW.end_date, '9999-12-31')
    AND 1 + (
      SELECT COUNT(*) FROM story_phases existing
      WHERE existing.user_id = NEW.user_id
        AND existing.id != NEW.id
        AND existing.start_date <= boundary
        AND COALESCE(existing.end_date, '9999-12-31') >= boundary
    ) > 3
)
BEGIN
  SELECT RAISE(ABORT, 'story_phase_overlap');
END;

CREATE TABLE story_ingestion_drafts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('capturing','processing','review','failed','committed','discarded','expired')),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('life_setup_text','life_setup_audio')),
  typed_source TEXT,
  draft_json TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  processing_attempt_id TEXT,
  processing_digest TEXT,
  processing_lease_expires_at TEXT,
  error_code TEXT,
  receipt_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  receipt_expires_at TEXT,
  UNIQUE(user_id, request_id)
);
CREATE UNIQUE INDEX idx_story_ingestion_one_active_user
  ON story_ingestion_drafts(user_id)
  WHERE state IN ('capturing','processing','review','failed');
CREATE INDEX idx_story_ingestion_user_state ON story_ingestion_drafts(user_id, state, updated_at);
CREATE INDEX idx_story_ingestion_expiry ON story_ingestion_drafts(expires_at);
CREATE INDEX idx_story_ingestion_receipt_expiry ON story_ingestion_drafts(receipt_expires_at) WHERE receipt_expires_at IS NOT NULL;

CREATE TABLE story_ingestion_attempts (
  attempt_id TEXT PRIMARY KEY NOT NULL,
  draft_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  usage_day TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  content_digest TEXT NOT NULL,
  draft_revision INTEGER NOT NULL,
  user_daily_limit INTEGER NOT NULL,
  global_daily_limit INTEGER NOT NULL,
  outcome_code TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX idx_story_ingestion_attempts_user_day ON story_ingestion_attempts(user_id, usage_day);
CREATE INDEX idx_story_ingestion_attempts_day ON story_ingestion_attempts(usage_day);

CREATE TRIGGER story_ingestion_attempt_state BEFORE INSERT ON story_ingestion_attempts
WHEN NOT EXISTS (
    SELECT 1 FROM story_ingestion_drafts
    WHERE id = NEW.draft_id AND user_id = NEW.user_id
      AND state IN ('capturing', 'failed') AND revision = NEW.draft_revision
      AND expires_at > NEW.created_at
  )
BEGIN
  SELECT RAISE(ABORT, 'story_ingestion_attempt_conflict');
END;

CREATE TRIGGER story_ingestion_attempt_quota BEFORE INSERT ON story_ingestion_attempts
WHEN (SELECT COUNT(*) FROM story_ingestion_attempts WHERE user_id = NEW.user_id AND usage_day = NEW.usage_day) >= NEW.user_daily_limit
  OR (SELECT COUNT(*) FROM story_ingestion_attempts WHERE usage_day = NEW.usage_day) >= NEW.global_daily_limit
BEGIN
  SELECT RAISE(ABORT, 'story_ingestion_quota');
END;

CREATE TABLE story_commit_guards (
  user_id TEXT PRIMARY KEY NOT NULL,
  draft_id TEXT NOT NULL,
  expected_story_version INTEGER NOT NULL,
  expected_preferences TEXT NOT NULL,
  expected_draft_revision INTEGER NOT NULL,
  confirmation_id TEXT NOT NULL,
  now_iso TEXT NOT NULL
);

CREATE TRIGGER story_commit_guard_validate BEFORE INSERT ON story_commit_guards
WHEN COALESCE((SELECT version FROM story_mutation_versions WHERE user_id = NEW.user_id), 0) != NEW.expected_story_version
  OR COALESCE((SELECT prefs FROM user_preferences WHERE user_id = NEW.user_id), '') != NEW.expected_preferences
  OR NOT EXISTS (
    SELECT 1 FROM story_ingestion_drafts
    WHERE id = NEW.draft_id AND user_id = NEW.user_id AND state = 'review'
      AND revision = NEW.expected_draft_revision AND expires_at > NEW.now_iso
  )
BEGIN
  SELECT RAISE(ABORT, 'story_commit_guard_conflict');
END;

CREATE TRIGGER story_phases_dense_boundaries_insert BEFORE INSERT ON story_phases
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
  ) candidates
  WHERE (SELECT COUNT(*) FROM (
    SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND start_date_precision = 'day' AND start_date_approximate = 0
    UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND end_date IS NOT NULL AND end_date_precision = 'day' AND end_date_approximate = 0
    UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
  ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
)
BEGIN
  SELECT RAISE(ABORT, 'story_phase_dense_boundary');
END;

CREATE TRIGGER story_phases_dense_boundaries_update
BEFORE UPDATE OF start_date, start_date_precision, start_date_approximate, end_date, end_date_precision, end_date_approximate ON story_phases
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
  ) candidates
  WHERE (SELECT COUNT(*) FROM (
    SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND start_date_precision = 'day' AND start_date_approximate = 0
    UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND end_date IS NOT NULL AND end_date_precision = 'day' AND end_date_approximate = 0
    UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day' AND NEW.start_date_approximate = 0
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day' AND NEW.end_date_approximate = 0
  ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
)
BEGIN
  SELECT RAISE(ABORT, 'story_phase_dense_boundary');
END;
