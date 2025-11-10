-- Add extended habit metadata for missed entry handling and archival
ALTER TABLE habits ADD COLUMN end_date TEXT;
ALTER TABLE habits ADD COLUMN missed_entry_mode TEXT NOT NULL DEFAULT 'neutral';
ALTER TABLE habits ADD COLUMN archived_at TEXT;
ALTER TABLE habits ADD COLUMN current_config_id TEXT;

-- Habit configuration versions enable applying edits from today or entire history
CREATE TABLE IF NOT EXISTS habit_config_versions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  tracking_mode TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'at-least',
  boolean_count INTEGER,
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

CREATE INDEX IF NOT EXISTS idx_habit_config_habit_date ON habit_config_versions(user_id, habit_id, effective_from);

-- Habit entries capture per-day measurements / completion logs
CREATE TABLE IF NOT EXISTS habit_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  value_number REAL,
  value_count INTEGER,
  value_parts TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT fk_habit_entries_habit FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_habit_entries_habit_date ON habit_entries(user_id, habit_id, entry_date);
