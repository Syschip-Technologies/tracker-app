-- Migration number: 0001 	 2025-10-03T17:00:18.847Z

-- Add indexes to frequently queried columns for faster lookups
-- These indexes will significantly speed up:
-- 1. Date-based queries in days table
-- 2. Join operations on day_habits.day_date (foreign key to days.date)
-- 3. Habit-specific queries on day_habits.habit_id

CREATE INDEX IF NOT EXISTS idx_days_date ON days(date);
CREATE INDEX IF NOT EXISTS idx_day_habits_day_date ON day_habits(day_date);
CREATE INDEX IF NOT EXISTS idx_day_habits_habit_id ON day_habits(habit_id);
