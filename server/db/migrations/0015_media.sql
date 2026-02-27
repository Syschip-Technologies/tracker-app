-- Journal media: private per-user image metadata and day attachments.
--
-- Blobs are stored in NuxtHub Blob (R2) as private objects; this schema stores
-- ownership + pathnames and links media items to journal days.

CREATE TABLE IF NOT EXISTS media (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  original_pathname TEXT NOT NULL,
  thumb_pathname TEXT NOT NULL,
  original_content_type TEXT NOT NULL,
  thumb_content_type TEXT NOT NULL,
  original_bytes INTEGER,
  thumb_bytes INTEGER,
  source TEXT NOT NULL,
  original_filename TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS day_media (
  user_id TEXT NOT NULL,
  day_date TEXT NOT NULL,
  media_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day_date, media_id),
  FOREIGN KEY (user_id, day_date) REFERENCES days(user_id, date) ON DELETE CASCADE,
  FOREIGN KEY (user_id, media_id) REFERENCES media(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_day_media_day_sort ON day_media (user_id, day_date, sort_order, created_at);

