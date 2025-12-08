-- Migration number: 0009
-- Purpose:
-- - Rename generic `days` table to `journal_days`
-- - Rename `diary_entry` column to `journal_entry` and clarify `text` as summary
-- - Rebuild full-text search index on the new table/columns
-- - Add foreign key from habits.current_config_id -> habit_config_versions(id)
-- - Add helpful composite indexes for day_habits lookups

PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;

-- 1) Drop legacy FTS index and triggers tied to `days`
DROP TRIGGER IF EXISTS days_ai;
DROP TRIGGER IF EXISTS days_ad;
DROP TRIGGER IF EXISTS days_au;

DROP TABLE IF EXISTS days_fts;
DROP TABLE IF EXISTS days_fts_data;
DROP TABLE IF EXISTS days_fts_idx;
DROP TABLE IF EXISTS days_fts_docsize;
DROP TABLE IF EXISTS days_fts_config;

-- 2) Rename base table `days` -> `journal_days`
--    (primary key and existing data are preserved)
ALTER TABLE days RENAME TO journal_days;

-- 3) Rename columns to better reflect semantics
--    text           -> summary        (short day summary)
--    diary_entry    -> journal_entry  (long-form journal text)
ALTER TABLE journal_days RENAME COLUMN text TO summary;
ALTER TABLE journal_days RENAME COLUMN diary_entry TO journal_entry;

-- 4) Add foreign key from habits.current_config_id -> habit_config_versions.id
--    Requires table recreation in SQLite.
CREATE TABLE __habits_new (
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  completed_at TEXT,
  description TEXT,
  missed_entry_mode TEXT NOT NULL DEFAULT 'neutral',
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  current_config_id TEXT,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_habits_current_config FOREIGN KEY (current_config_id) REFERENCES habit_config_versions(id)
);

INSERT INTO __habits_new (
  id,
  title,
  start_date,
  end_date,
  completed_at,
  description,
  missed_entry_mode,
  archived_at,
  created_at,
  updated_at,
  user_id,
  current_config_id
)
SELECT
  id,
  title,
  start_date,
  end_date,
  completed_at,
  description,
  missed_entry_mode,
  archived_at,
  created_at,
  updated_at,
  user_id,
  current_config_id
FROM habits;

DROP TABLE habits;
ALTER TABLE __habits_new RENAME TO habits;

COMMIT;
PRAGMA foreign_keys=ON;

-- 5) Recreate FTS index on the renamed table/columns
CREATE VIRTUAL TABLE IF NOT EXISTS journal_days_fts USING fts5(
  summary,
  journal_entry,
  content='journal_days',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

-- Seed the FTS table from existing data
INSERT INTO journal_days_fts(journal_days_fts) VALUES('rebuild');

-- Keep FTS index in sync with journal day edits
CREATE TRIGGER IF NOT EXISTS journal_days_ai AFTER INSERT ON journal_days BEGIN
  INSERT INTO journal_days_fts(rowid, summary, journal_entry)
  VALUES (new.rowid, new.summary, coalesce(new.journal_entry, ''));
END;

CREATE TRIGGER IF NOT EXISTS journal_days_ad AFTER DELETE ON journal_days BEGIN
  INSERT INTO journal_days_fts(journal_days_fts, rowid, summary, journal_entry)
  VALUES ('delete', old.rowid, old.summary, coalesce(old.journal_entry, ''));
END;

CREATE TRIGGER IF NOT EXISTS journal_days_au AFTER UPDATE ON journal_days BEGIN
  INSERT INTO journal_days_fts(journal_days_fts, rowid, summary, journal_entry)
  VALUES ('delete', old.rowid, old.summary, coalesce(old.journal_entry, ''));
  INSERT INTO journal_days_fts(rowid, summary, journal_entry)
  VALUES (new.rowid, new.summary, coalesce(new.journal_entry, ''));
END;

-- 6) Additional helpful composite indexes for day_habits
CREATE INDEX IF NOT EXISTS idx_day_habits_user_day ON day_habits(user_id, day_date);
CREATE INDEX IF NOT EXISTS idx_day_habits_user_habit ON day_habits(user_id, habit_id);

