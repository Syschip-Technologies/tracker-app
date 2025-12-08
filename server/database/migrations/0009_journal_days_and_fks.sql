-- Migration number: 0009
-- Migration number: 0009
-- Purpose:
-- - Rename diary-related columns to journal terminology on `days`
-- - Rebuild full-text search index on the updated columns
-- - Ensure helpful composite indexes for day_habits lookups exist

-- 1) Drop legacy FTS index and triggers tied to `days(text, diary_entry)`
DROP TRIGGER IF EXISTS days_ai;
DROP TRIGGER IF EXISTS days_ad;
DROP TRIGGER IF EXISTS days_au;

DROP TABLE IF EXISTS days_fts;
DROP TABLE IF EXISTS days_fts_data;
DROP TABLE IF EXISTS days_fts_idx;
DROP TABLE IF EXISTS days_fts_docsize;
DROP TABLE IF EXISTS days_fts_config;

-- 2) Rename columns on base table `days` to better reflect semantics
--    text           -> summary        (short day summary)
--    diary_entry    -> journal_entry  (long-form journal text)
ALTER TABLE days RENAME COLUMN text TO summary;
ALTER TABLE days RENAME COLUMN diary_entry TO journal_entry;

-- 3) Recreate FTS index on the updated table/columns
CREATE VIRTUAL TABLE IF NOT EXISTS days_fts USING fts5(
  summary,
  journal_entry,
  content='days',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

-- Seed the FTS table from existing data
INSERT INTO days_fts(days_fts) VALUES('rebuild');

-- Keep FTS index in sync with day edits
CREATE TRIGGER IF NOT EXISTS days_ai AFTER INSERT ON days BEGIN
  INSERT INTO days_fts(rowid, summary, journal_entry)
  VALUES (new.rowid, new.summary, coalesce(new.journal_entry, ''));
END;

CREATE TRIGGER IF NOT EXISTS days_ad AFTER DELETE ON days BEGIN
  INSERT INTO days_fts(days_fts, rowid, summary, journal_entry)
  VALUES ('delete', old.rowid, old.summary, coalesce(old.journal_entry, ''));
END;

CREATE TRIGGER IF NOT EXISTS days_au AFTER UPDATE ON days BEGIN
  INSERT INTO days_fts(days_fts, rowid, summary, journal_entry)
  VALUES ('delete', old.rowid, old.summary, coalesce(old.journal_entry, ''));
  INSERT INTO days_fts(rowid, summary, journal_entry)
  VALUES (new.rowid, new.summary, coalesce(new.journal_entry, ''));
END;

-- 4) Additional helpful composite indexes for day_habits (safe no-ops if they exist)
CREATE INDEX IF NOT EXISTS idx_day_habits_user_day ON day_habits(user_id, day_date);
CREATE INDEX IF NOT EXISTS idx_day_habits_user_habit ON day_habits(user_id, habit_id);
