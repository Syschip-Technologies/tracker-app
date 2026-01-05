-- Milestones: phases + events (user-scoped).
--
-- Weeks are Mon–Sun (ISO-style). This migration only adds persistence for
-- milestones; week layout logic lives in the UI/domain layer.

CREATE TABLE IF NOT EXISTS milestone_phases (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL, -- YYYY-MM-DD
  end_date TEXT, -- YYYY-MM-DD (nullable)
  color_key TEXT NOT NULL DEFAULT 'violet',
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_milestone_phases_user_start_date
  ON milestone_phases(user_id, start_date);

CREATE INDEX IF NOT EXISTS idx_milestone_phases_user_sort_order
  ON milestone_phases(user_id, sort_order);

CREATE TABLE IF NOT EXISTS milestone_events (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  event_date TEXT NOT NULL, -- YYYY-MM-DD
  description TEXT,
  phase_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_milestone_events_phase
    FOREIGN KEY (user_id, phase_id)
    REFERENCES milestone_phases(user_id, id)
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_milestone_events_user_event_date
  ON milestone_events(user_id, event_date);

CREATE INDEX IF NOT EXISTS idx_milestone_events_user_phase_id
  ON milestone_events(user_id, phase_id);
