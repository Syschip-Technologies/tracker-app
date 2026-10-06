-- Preserve existing decisions while allowing account-bound, capped deferrals.
CREATE TABLE analytics_consent_next (
  user_id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('unknown','allowed','denied')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  decided_at TEXT,
  deferral_count INTEGER NOT NULL DEFAULT 0
    CHECK (deferral_count BETWEEN 0 AND 3 AND (state != 'unknown' OR deferral_count < 3)),
  source TEXT NOT NULL CHECK (source IN ('account','anonymous')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO analytics_consent_next (user_id,state,revision,decided_at,source,created_at,updated_at)
SELECT user_id,state,revision,decided_at,source,created_at,updated_at FROM analytics_consent;
DROP TABLE analytics_consent;
ALTER TABLE analytics_consent_next RENAME TO analytics_consent;
CREATE TRIGGER analytics_consent_account_active_insert BEFORE INSERT ON analytics_consent
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER analytics_consent_account_active_update BEFORE UPDATE ON analytics_consent
WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
