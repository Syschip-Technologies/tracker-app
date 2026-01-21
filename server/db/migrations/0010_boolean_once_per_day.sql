-- Add a once-per-day flag for boolean habits.
--
-- This migration is intentionally written without `ALTER TABLE ... ADD COLUMN`
-- so it remains safe even if the column was introduced earlier in a dev
-- environment. We rebuild the table with the new column, preserving all
-- existing data.

DROP TABLE IF EXISTS habit_config_versions__new;

CREATE TABLE IF NOT EXISTS habit_config_versions__new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  tracking_mode TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'at-least',
  boolean_count INTEGER,
  boolean_once_per_day INTEGER NOT NULL DEFAULT 0,
  boolean_interval INTEGER,
  boolean_unit TEXT,
  measurement_category TEXT,
  measurement_unit TEXT,
  measurement_time_format TEXT,
  measurement_goal_value REAL,
  measurement_goal_unit TEXT,
  measurement_goal_parts TEXT,
  measurement_every_interval INTEGER,
  measurement_every_unit TEXT,
  measurement_every_count INTEGER,
  measurement_count_label_singular TEXT,
  measurement_count_label_plural TEXT,
  custom_count_label INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT fk_habit_config_habit FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
);

INSERT INTO habit_config_versions__new (
  id,
  user_id,
  habit_id,
  effective_from,
  tracking_mode,
  direction,
  boolean_count,
  boolean_once_per_day,
  boolean_interval,
  boolean_unit,
  measurement_category,
  measurement_unit,
  measurement_time_format,
  measurement_goal_value,
  measurement_goal_unit,
  measurement_goal_parts,
  measurement_every_interval,
  measurement_every_unit,
  measurement_every_count,
  measurement_count_label_singular,
  measurement_count_label_plural,
  custom_count_label,
  created_at,
  updated_at
)
SELECT
  id,
  user_id,
  habit_id,
  effective_from,
  tracking_mode,
  direction,
  boolean_count,
  0,
  boolean_interval,
  boolean_unit,
  measurement_category,
  measurement_unit,
  measurement_time_format,
  measurement_goal_value,
  measurement_goal_unit,
  measurement_goal_parts,
  measurement_every_interval,
  measurement_every_unit,
  measurement_every_count,
  measurement_count_label_singular,
  measurement_count_label_plural,
  custom_count_label,
  created_at,
  updated_at
FROM habit_config_versions;

DROP TABLE habit_config_versions;
ALTER TABLE habit_config_versions__new RENAME TO habit_config_versions;

CREATE INDEX IF NOT EXISTS idx_habit_config_habit_date ON habit_config_versions(user_id, habit_id, effective_from);

-- Legacy backfill (for any configs created with tracking_mode='completion')
UPDATE habit_config_versions
SET
  tracking_mode = 'boolean',
  boolean_once_per_day = 1,
  boolean_count = COALESCE(boolean_count, 1),
  boolean_interval = COALESCE(boolean_interval, 1),
  boolean_unit = COALESCE(boolean_unit, 'day')
WHERE tracking_mode = 'completion';
