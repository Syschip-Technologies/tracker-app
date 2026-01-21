-- Full-text search index for diary entries (per-user)
CREATE VIRTUAL TABLE IF NOT EXISTS days_fts USING fts5(
  text,
  diary_entry,
  content='days',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

-- Seed the FTS table from existing data
INSERT INTO days_fts(days_fts) VALUES('rebuild');

-- Keep FTS index in sync with day edits
CREATE TRIGGER IF NOT EXISTS days_ai AFTER INSERT ON days BEGIN
  INSERT INTO days_fts(rowid, text, diary_entry)
  VALUES (new.rowid, new.text, coalesce(new.diary_entry, ''));
END;

CREATE TRIGGER IF NOT EXISTS days_ad AFTER DELETE ON days BEGIN
  INSERT INTO days_fts(days_fts, rowid, text, diary_entry)
  VALUES ('delete', old.rowid, old.text, coalesce(old.diary_entry, ''));
END;

CREATE TRIGGER IF NOT EXISTS days_au AFTER UPDATE ON days BEGIN
  INSERT INTO days_fts(days_fts, rowid, text, diary_entry)
  VALUES ('delete', old.rowid, old.text, coalesce(old.diary_entry, ''));
  INSERT INTO days_fts(rowid, text, diary_entry)
  VALUES (new.rowid, new.text, coalesce(new.diary_entry, ''));
END;
