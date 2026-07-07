CREATE TABLE IF NOT EXISTS push_device_tokens (
  user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  fcm_token TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'unknown',
  provider TEXT NOT NULL DEFAULT 'fcm',
  app_version TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT,
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_push_device_tokens_user_enabled
  ON push_device_tokens (user_id, enabled);

CREATE INDEX IF NOT EXISTS idx_push_device_tokens_token
  ON push_device_tokens (fcm_token);
