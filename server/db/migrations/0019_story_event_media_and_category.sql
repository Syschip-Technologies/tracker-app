-- Story: add explicit event category + event media attachments.

ALTER TABLE story_events ADD COLUMN category TEXT NOT NULL DEFAULT 'none';

CREATE TABLE IF NOT EXISTS story_event_media (
  user_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, event_id, media_id),
  CONSTRAINT fk_story_event_media_event
    FOREIGN KEY (user_id, event_id)
    REFERENCES story_events(user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_story_event_media_media
    FOREIGN KEY (user_id, media_id)
    REFERENCES media(user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_story_event_media_event_sort
  ON story_event_media(user_id, event_id, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_story_event_media_media
  ON story_event_media(user_id, media_id);
