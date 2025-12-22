ALTER TABLE habit_config_versions
ADD COLUMN boolean_once_per_day INTEGER NOT NULL DEFAULT 0;

-- Legacy backfill (for any configs created with tracking_mode='completion')
UPDATE habit_config_versions
SET
  tracking_mode = 'boolean',
  boolean_once_per_day = 1,
  boolean_count = COALESCE(boolean_count, 1),
  boolean_interval = COALESCE(boolean_interval, 1),
  boolean_unit = COALESCE(boolean_unit, 'day')
WHERE tracking_mode = 'completion';

