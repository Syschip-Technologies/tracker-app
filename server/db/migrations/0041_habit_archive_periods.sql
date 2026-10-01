ALTER TABLE habits ADD COLUMN archive_periods_json TEXT NOT NULL DEFAULT '[]';

-- Existing archived habits have no recorded local day. Preserve the known
-- timestamp and use its UTC day as the best available historical boundary.
UPDATE habits
SET archive_periods_json = json_array(json_object(
  'startedAt', archived_at,
  'startDate', substr(archived_at, 1, 10),
  'endedAt', NULL,
  'endDate', NULL
))
WHERE archived_at IS NOT NULL;

CREATE TRIGGER habit_entries_no_archived_insert BEFORE INSERT ON habit_entries
WHEN EXISTS (SELECT 1 FROM habits h WHERE h.user_id=NEW.user_id AND h.id=NEW.habit_id
  AND (h.archived_at IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(h.archive_periods_json) p
    WHERE NEW.entry_date >= json_extract(p.value, '$.startDate')
      AND (json_extract(p.value, '$.endDate') IS NULL OR NEW.entry_date < json_extract(p.value, '$.endDate')))))
BEGIN SELECT RAISE(ABORT, 'habit_archived'); END;

CREATE TRIGGER habit_entries_no_archived_update BEFORE UPDATE ON habit_entries
WHEN EXISTS (SELECT 1 FROM habits h WHERE h.user_id=NEW.user_id AND h.id=NEW.habit_id
  AND (h.archived_at IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(h.archive_periods_json) p
    WHERE NEW.entry_date >= json_extract(p.value, '$.startDate')
      AND (json_extract(p.value, '$.endDate') IS NULL OR NEW.entry_date < json_extract(p.value, '$.endDate')))))
BEGIN SELECT RAISE(ABORT, 'habit_archived'); END;
