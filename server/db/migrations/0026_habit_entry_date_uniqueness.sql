-- Habit entries are day aggregates. Retain the newest historical row for any
-- duplicate logical day before enforcing that invariant at the database layer.
DELETE FROM habit_entries
WHERE EXISTS (
  SELECT 1
  FROM habit_entries AS newer
  WHERE newer.user_id = habit_entries.user_id
    AND newer.habit_id = habit_entries.habit_id
    AND newer.entry_date = habit_entries.entry_date
    AND (
      newer.updated_at > habit_entries.updated_at
      OR (newer.updated_at = habit_entries.updated_at AND newer.created_at > habit_entries.created_at)
      OR (
        newer.updated_at = habit_entries.updated_at
        AND newer.created_at = habit_entries.created_at
        AND newer.id > habit_entries.id
      )
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_habit_entries_user_habit_date_unique
ON habit_entries(user_id, habit_id, entry_date);
