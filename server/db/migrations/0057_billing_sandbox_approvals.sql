-- T0034: operator-approved accounts whose verified RevenueCat SANDBOX purchases unlock Pro on
-- production (App Review demo account, owner, accepted beta testers). Keyed by the canonical AMD
-- user id per billing environment; approval never follows RevenueCat aliases or transfers.
-- Written only by the billing operator endpoint; deleted with the account.
CREATE TABLE IF NOT EXISTS billing_sandbox_approvals (
  environment TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('review', 'owner', 'beta')),
  note TEXT,
  approved_at TEXT NOT NULL,
  PRIMARY KEY (environment, user_id)
);
CREATE TRIGGER IF NOT EXISTS billing_sandbox_approvals_account_active_insert BEFORE INSERT ON billing_sandbox_approvals
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
