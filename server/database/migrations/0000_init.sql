-- Initial schema for preview/empty databases
-- Creates tables with composite primary keys matching server/database/schema.ts

PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS habits (
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,
  completed_at TEXT,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS days (
  date TEXT NOT NULL,
  text TEXT NOT NULL,
  diary_entry TEXT,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);

CREATE TABLE IF NOT EXISTS day_habits (
  day_date TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (user_id, day_date, habit_id),
  -- Scope foreign keys to composite keys to enforce user scoping
  FOREIGN KEY (user_id, day_date) REFERENCES days(user_id, date) ON DELETE CASCADE,
  FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY,
  prefs TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Helpful secondary indexes
CREATE INDEX IF NOT EXISTS idx_days_date ON days(date);
CREATE INDEX IF NOT EXISTS idx_day_habits_day_date ON day_habits(day_date);
CREATE INDEX IF NOT EXISTS idx_day_habits_habit_id ON day_habits(habit_id);
CREATE INDEX IF NOT EXISTS idx_habits_user_sort_order ON habits(user_id, sort_order);
