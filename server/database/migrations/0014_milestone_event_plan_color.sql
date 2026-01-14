-- Milestones: add optional color/category key to events and plans.
--
-- Nullable to avoid breaking existing rows and to keep migration minimal.

ALTER TABLE milestone_events ADD COLUMN color_key TEXT;
ALTER TABLE milestone_plans ADD COLUMN color_key TEXT;

