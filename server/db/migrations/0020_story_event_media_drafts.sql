CREATE TABLE IF NOT EXISTS story_event_media_drafts (
  user_id TEXT NOT NULL,
  draft_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, draft_id, media_id),
  FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_story_event_media_drafts_sort
  ON story_event_media_drafts(user_id, draft_id, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_story_event_media_drafts_media
  ON story_event_media_drafts(user_id, media_id);
