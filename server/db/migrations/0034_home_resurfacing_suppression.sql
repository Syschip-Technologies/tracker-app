CREATE TABLE home_resurfacing_suppressions (
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  suppression_key TEXT NOT NULL,
  source_kind TEXT,
  source_id TEXT,
  for_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, scope, suppression_key)
);

CREATE INDEX idx_home_resurfacing_suppressions_date
  ON home_resurfacing_suppressions (user_id, for_date);

CREATE INDEX idx_home_resurfacing_suppressions_source
  ON home_resurfacing_suppressions (user_id, source_kind, source_id);
