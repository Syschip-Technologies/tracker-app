-- Consent-free public funnel counts (owner, 2026-11-13; docs/landing-strategy.md, Measurement).
-- Daily totals of external-entry document requests to public pages and of first observed signup
-- completions, by bounded dimensions only (lib/domain/publicFunnel.ts). Holds no account, IP or user agent.
CREATE TABLE IF NOT EXISTS public_funnel_counts (
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('entry', 'signup')),
  entry_page TEXT NOT NULL,
  entry_version TEXT NOT NULL,
  source TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign TEXT NOT NULL,
  cta_page TEXT NOT NULL,
  cta_placement TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day, kind, entry_page, entry_version, source, medium, campaign, cta_page, cta_placement)
);
-- One marker per account so a signup is counted once. It holds no attribution; deleted with the account.
CREATE TABLE IF NOT EXISTS public_signup_receipts (
  user_id TEXT PRIMARY KEY NOT NULL,
  counted_on TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS public_signup_receipts_account_active_insert BEFORE INSERT ON public_signup_receipts
  WHEN EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=NEW.user_id AND state!='active')
  BEGIN SELECT RAISE(ABORT, 'account_inactive'); END;
