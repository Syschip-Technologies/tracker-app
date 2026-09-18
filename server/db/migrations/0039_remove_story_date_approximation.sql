DROP TRIGGER IF EXISTS story_phases_date_metadata_insert;
DROP TRIGGER IF EXISTS story_phases_date_metadata_update;
DROP TRIGGER IF EXISTS story_phases_dense_boundaries_insert;
DROP TRIGGER IF EXISTS story_phases_dense_boundaries_update;

ALTER TABLE story_phases DROP COLUMN start_date_approximate;
ALTER TABLE story_phases DROP COLUMN end_date_approximate;
ALTER TABLE story_events DROP COLUMN event_date_approximate;

CREATE TRIGGER story_phases_date_metadata_insert
BEFORE INSERT ON story_phases
WHEN (NEW.end_date IS NULL AND NEW.end_date_precision IS NOT NULL)
  OR (NEW.end_date IS NOT NULL AND NEW.end_date_precision IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'story_date_metadata_invalid');
END;

CREATE TRIGGER story_phases_date_metadata_update
BEFORE UPDATE OF end_date, end_date_precision ON story_phases
WHEN (NEW.end_date IS NULL AND NEW.end_date_precision IS NOT NULL)
  OR (NEW.end_date IS NOT NULL AND NEW.end_date_precision IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'story_date_metadata_invalid');
END;

CREATE TRIGGER story_phases_dense_boundaries_insert BEFORE INSERT ON story_phases
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day'
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
  ) candidates
  WHERE (SELECT COUNT(*) FROM (
    SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND start_date_precision = 'day'
    UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND end_date IS NOT NULL AND end_date_precision = 'day'
    UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day'
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
  ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
)
BEGIN
  SELECT RAISE(ABORT, 'story_phase_dense_boundary');
END;

CREATE TRIGGER story_phases_dense_boundaries_update
BEFORE UPDATE OF start_date, start_date_precision, end_date, end_date_precision ON story_phases
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT NEW.start_date AS candidate WHERE NEW.start_date_precision = 'day'
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
  ) candidates
  WHERE (SELECT COUNT(*) FROM (
    SELECT start_date AS boundary FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND start_date_precision = 'day'
    UNION ALL SELECT end_date FROM story_phases WHERE user_id = NEW.user_id AND id != NEW.id AND end_date IS NOT NULL AND end_date_precision = 'day'
    UNION ALL SELECT NEW.start_date WHERE NEW.start_date_precision = 'day'
    UNION ALL SELECT NEW.end_date WHERE NEW.end_date IS NOT NULL AND NEW.end_date_precision = 'day'
  ) boundaries WHERE abs(julianday(boundary) - julianday(candidates.candidate)) <= 45) > 4
)
BEGIN
  SELECT RAISE(ABORT, 'story_phase_dense_boundary');
END;
