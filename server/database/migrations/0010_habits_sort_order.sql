-- Add persisted sort order for habits (stable custom ordering across refreshes)
ALTER TABLE habits ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

-- Backfill a deterministic order for existing data per user.
-- Uses (created_at, id) as a stable tiebreaker.
UPDATE habits
SET sort_order = (
  SELECT COUNT(*)
  FROM habits h2
  WHERE h2.user_id = habits.user_id
    AND (
      h2.created_at < habits.created_at
      OR (h2.created_at = habits.created_at AND h2.id <= habits.id)
    )
) - 1;

CREATE INDEX IF NOT EXISTS idx_habits_user_sort_order ON habits(user_id, sort_order);

