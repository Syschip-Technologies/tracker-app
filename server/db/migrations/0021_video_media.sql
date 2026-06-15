-- Add first-class video metadata to shared private media records.

ALTER TABLE media ADD COLUMN media_kind TEXT NOT NULL DEFAULT 'image';
ALTER TABLE media ADD COLUMN duration_ms INTEGER;
ALTER TABLE media ADD COLUMN poster_time_ms INTEGER;
