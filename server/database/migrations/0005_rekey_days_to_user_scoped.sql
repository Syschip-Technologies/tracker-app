-- Migration number: 0003
-- Purpose: Re-key legacy `days` table from PRIMARY KEY(date) to
--          PRIMARY KEY(user_id, date) to enable multi-user writes.
--          Preserves existing data.

PRAGMA foreign_keys=OFF;

-- 1) Create new days table with composite primary key
CREATE TABLE IF NOT EXISTS __days_new (
  date TEXT NOT NULL,
  text TEXT NOT NULL,
  diary_entry TEXT,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);

-- 2) Migrate existing rows, keeping current user_id where present
--    If any legacy rows have NULL user_id, assign a placeholder to preserve data.
-- Clear any partial copy from a previous attempt
DELETE FROM __days_new;

INSERT OR IGNORE INTO __days_new (date, text, diary_entry, color, created_at, updated_at, user_id)
SELECT date, text, diary_entry, color, created_at, updated_at, COALESCE(user_id, 'legacy')
FROM days;

-- 3) Replace old table
DROP TABLE days;
ALTER TABLE __days_new RENAME TO days;

-- 4) Helpful secondary index (safe if added previously)
CREATE INDEX IF NOT EXISTS idx_days_date ON days(date);

PRAGMA foreign_keys=ON;
