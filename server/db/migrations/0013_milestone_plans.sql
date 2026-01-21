-- Milestones: rename bucket items to plans (user-scoped).
--
-- This is a pure rename to preserve existing data.

ALTER TABLE milestone_bucket_items RENAME TO milestone_plans;

DROP INDEX IF EXISTS idx_milestone_bucket_items_user_target_date;
DROP INDEX IF EXISTS idx_milestone_bucket_items_user_status;

CREATE INDEX IF NOT EXISTS idx_milestone_plans_user_target_date
  ON milestone_plans(user_id, target_date);

CREATE INDEX IF NOT EXISTS idx_milestone_plans_user_status
  ON milestone_plans(user_id, status);

