-- Write-path tuning from the 2026-10-12 backend review (T0038). Idempotent.
-- 0051 skips 0047-0050 on purpose: those names are applied on preview from the T0031 branch (K3).

-- Same columns as idx_habit_entries_user_habit_date_unique; it only added write cost.
DROP INDEX IF EXISTS idx_habit_entries_habit_date;

-- Media reference checks and the media -> day_media cascade look links up by media.
CREATE INDEX IF NOT EXISTS idx_day_media_media ON day_media(user_id, media_id);

-- Reindex journal text only when the indexed text changes, not on color/tag/status edits.
DROP TRIGGER IF EXISTS days_au;
CREATE TRIGGER IF NOT EXISTS days_au AFTER UPDATE OF summary, journal_entry ON days
WHEN old.summary IS NOT new.summary OR old.journal_entry IS NOT new.journal_entry
BEGIN
  INSERT INTO days_fts(days_fts, rowid, summary, journal_entry)
  VALUES ('delete', old.rowid, old.summary, coalesce(old.journal_entry, ''));
  INSERT INTO days_fts(rowid, summary, journal_entry)
  VALUES (new.rowid, new.summary, coalesce(new.journal_entry, ''));
END;
