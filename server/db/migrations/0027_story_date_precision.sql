ALTER TABLE story_phases ADD COLUMN start_date_precision TEXT NOT NULL DEFAULT 'day'
  CHECK (start_date_precision IN ('day', 'month', 'year'));
ALTER TABLE story_phases ADD COLUMN start_date_approximate INTEGER NOT NULL DEFAULT 0
  CHECK (start_date_approximate IN (0, 1));
ALTER TABLE story_phases ADD COLUMN end_date_precision TEXT
  CHECK (end_date_precision IS NULL OR end_date_precision IN ('day', 'month', 'year'));
ALTER TABLE story_phases ADD COLUMN end_date_approximate INTEGER NOT NULL DEFAULT 0
  CHECK (end_date_approximate IN (0, 1));

UPDATE story_phases SET end_date_precision = 'day' WHERE end_date IS NOT NULL;

CREATE TRIGGER story_phases_date_metadata_insert
BEFORE INSERT ON story_phases
WHEN (NEW.end_date IS NULL AND (NEW.end_date_precision IS NOT NULL OR NEW.end_date_approximate != 0))
  OR (NEW.end_date IS NOT NULL AND NEW.end_date_precision IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'story_date_metadata_invalid');
END;

CREATE TRIGGER story_phases_date_metadata_update
BEFORE UPDATE OF end_date, end_date_precision, end_date_approximate ON story_phases
WHEN (NEW.end_date IS NULL AND (NEW.end_date_precision IS NOT NULL OR NEW.end_date_approximate != 0))
  OR (NEW.end_date IS NOT NULL AND NEW.end_date_precision IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'story_date_metadata_invalid');
END;

ALTER TABLE story_events ADD COLUMN event_date_precision TEXT NOT NULL DEFAULT 'day'
  CHECK (event_date_precision IN ('day', 'month', 'year'));
ALTER TABLE story_events ADD COLUMN event_date_approximate INTEGER NOT NULL DEFAULT 0
  CHECK (event_date_approximate IN (0, 1));
