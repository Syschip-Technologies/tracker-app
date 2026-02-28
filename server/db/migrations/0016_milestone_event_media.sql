ALTER TABLE milestone_events ADD COLUMN category TEXT NOT NULL DEFAULT 'none';

UPDATE milestone_events
SET category = 'none'
WHERE category IS NULL OR TRIM(category) = '';

CREATE TABLE IF NOT EXISTS milestone_event_media (
  user_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, event_id, media_id),
  FOREIGN KEY (user_id, event_id) REFERENCES milestone_events(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_milestone_event_media_event_sort
  ON milestone_event_media (user_id, event_id, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_milestone_event_media_media
  ON milestone_event_media (user_id, media_id);
