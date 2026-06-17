-- Story: allow media attachments on phase records.

CREATE TABLE IF NOT EXISTS story_phase_media (
  user_id TEXT NOT NULL,
  phase_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, phase_id, media_id),
  CONSTRAINT fk_story_phase_media_phase
    FOREIGN KEY (user_id, phase_id)
    REFERENCES story_phases(user_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_story_phase_media_media
    FOREIGN KEY (user_id, media_id)
    REFERENCES media(user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_story_phase_media_phase_sort
  ON story_phase_media(user_id, phase_id, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_story_phase_media_media
  ON story_phase_media(user_id, media_id);
