CREATE TABLE home_resurfacing_daily_cache (
  user_id TEXT NOT NULL,
  for_date TEXT NOT NULL,
  source_kind TEXT,
  source_id TEXT,
  candidate_key TEXT,
  lookback_kind TEXT,
  score REAL,
  payload_json TEXT,
  source_hash TEXT,
  empty INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, for_date)
);

CREATE INDEX idx_home_resurfacing_daily_cache_candidate
  ON home_resurfacing_daily_cache (user_id, candidate_key);

CREATE TABLE home_resurfacing_history (
  user_id TEXT NOT NULL,
  shown_date TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  candidate_key TEXT NOT NULL,
  lookback_kind TEXT NOT NULL,
  score REAL NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, shown_date)
);

CREATE INDEX idx_home_resurfacing_history_candidate
  ON home_resurfacing_history (user_id, candidate_key, created_at);
