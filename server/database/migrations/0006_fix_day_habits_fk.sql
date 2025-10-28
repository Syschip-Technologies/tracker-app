-- Migration number: 0006
-- Purpose: Align `day_habits` with composite keys and foreign keys to
--          match tables `days(user_id, date)` and `habits(user_id, id)`.
--          Resolves FK mismatches that cause write errors on all users.

PRAGMA foreign_keys=OFF;

-- 1) Create new day_habits table with composite PK + composite FKs
CREATE TABLE IF NOT EXISTS __day_habits_new (
  day_date TEXT NOT NULL,
  habit_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (user_id, day_date, habit_id),
  FOREIGN KEY (user_id, day_date) REFERENCES days(user_id, date) ON DELETE CASCADE,
  FOREIGN KEY (user_id, habit_id) REFERENCES habits(user_id, id) ON DELETE CASCADE
);

-- 2) Copy existing rows. Prefer existing user_id; fall back to joins, then 'legacy'.
DELETE FROM __day_habits_new;
INSERT OR IGNORE INTO __day_habits_new (day_date, habit_id, user_id)
SELECT dh.day_date,
       dh.habit_id,
       COALESCE(dh.user_id, d.user_id, h.user_id, 'legacy') AS user_id
FROM day_habits AS dh
LEFT JOIN days   AS d ON d.date = dh.day_date
LEFT JOIN habits AS h ON h.id   = dh.habit_id;

-- 3) Replace table and indexes
DROP TABLE day_habits;
ALTER TABLE __day_habits_new RENAME TO day_habits;

-- Helpful secondary indexes (kept for lookup perf)
CREATE INDEX IF NOT EXISTS idx_day_habits_day_date ON day_habits(day_date);
CREATE INDEX IF NOT EXISTS idx_day_habits_habit_id ON day_habits(habit_id);

PRAGMA foreign_keys=ON;

