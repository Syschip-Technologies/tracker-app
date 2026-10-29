-- T0039: Apple refresh tokens kept only so account deletion can revoke Sign in with Apple (Apple TN3194).
-- One row per Apple client (native bundle ID or web Services ID). Rows outlive the content purge and are
-- deleted by the deletion job's provider phase once Apple confirms revocation.
CREATE TABLE IF NOT EXISTS apple_sign_in_credentials (
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  apple_sub TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, client_id)
);
CREATE TRIGGER IF NOT EXISTS apple_sign_in_credentials_account_active_insert BEFORE INSERT ON apple_sign_in_credentials
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
CREATE TRIGGER IF NOT EXISTS apple_sign_in_credentials_account_active_update BEFORE UPDATE ON apple_sign_in_credentials
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
