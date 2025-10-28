-- Ensure per-user uniqueness (for older databases without composite PKs)
CREATE UNIQUE INDEX IF NOT EXISTS ux_habits_user ON habits(user_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_days_user ON days(user_id, date);
CREATE UNIQUE INDEX IF NOT EXISTS ux_day_habits_user ON day_habits(user_id, day_date, habit_id);

-- Optional (later, after backfill is complete):
-- ALTER TABLE habits ALTER COLUMN user_id SET NOT NULL;
-- ALTER TABLE days ALTER COLUMN user_id SET NOT NULL;
-- ALTER TABLE day_habits ALTER COLUMN user_id SET NOT NULL;
