-- Milestones: bucket list items (user-scoped).
--
-- Optional `target_date` allows anchoring an item to a specific week on the
-- serpentine canvas. Items without a target date live only in the list.

CREATE TABLE IF NOT EXISTS milestone_bucket_items (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  target_date TEXT, -- YYYY-MM-DD (nullable)
  status TEXT NOT NULL DEFAULT 'planned', -- planned | done | dropped
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_milestone_bucket_items_user_target_date
  ON milestone_bucket_items(user_id, target_date);

CREATE INDEX IF NOT EXISTS idx_milestone_bucket_items_user_status
  ON milestone_bucket_items(user_id, status);
