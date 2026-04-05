CREATE TABLE home_resurfacing_seen (
  user_id TEXT NOT NULL,
  resurfacing_key TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  first_seen_date TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_date TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id, resurfacing_key)
);

CREATE INDEX idx_home_resurfacing_seen_source
  ON home_resurfacing_seen (user_id, source_kind, source_id);
