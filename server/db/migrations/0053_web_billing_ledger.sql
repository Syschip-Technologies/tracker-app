-- T0041: Cashfree web billing ledger. Subscriptions and payments are the AMD-owned financial record;
-- billing_rc_outbox feeds RevenueCat External Purchases in per-subscription order. Idempotent.
CREATE TABLE IF NOT EXISTS billing_web_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_ref TEXT,
  app_user_id TEXT NOT NULL,
  customer_email TEXT,
  cadence TEXT NOT NULL CHECK (cadence IN ('monthly','annual')),
  currency TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  catalog_version INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('checkout','active','grace','on_hold','expired','abandoned')),
  auto_renew INTEGER NOT NULL DEFAULT 1,
  mandate_status TEXT,
  checkout_expires_at TEXT,
  first_charge_at TEXT,
  paid_through_at TEXT,
  grace_ends_at TEXT,
  retries_in_cycle INTEGER NOT NULL DEFAULT 0,
  last_retry_at TEXT,
  cancel_requested_at TEXT,
  rc_customer_cleanup INTEGER NOT NULL DEFAULT 0,
  rc_status TEXT,
  rc_gives_access INTEGER,
  rc_auto_renew INTEGER,
  rc_period_starts_at TEXT,
  rc_period_ends_at TEXT,
  rc_updated_at TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  next_sync_at TEXT,
  sync_lease_token TEXT,
  sync_lease_expires_at TEXT,
  billing_country TEXT,
  billing_state TEXT,
  ip_country TEXT,
  instrument_country TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS billing_web_payments (
  id TEXT PRIMARY KEY NOT NULL,
  subscription_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  provider_reference TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('auth','charge','refund','chargeback')),
  status TEXT NOT NULL CHECK (status IN ('pending','success','failed','cancelled')),
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  processed_at TEXT,
  schedule_at TEXT,
  covers_from TEXT,
  covers_until TEXT,
  rc_posted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS billing_rc_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  subscription_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','blocked')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  diagnostic_code TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_web_subscriptions_provider_ref ON billing_web_subscriptions(environment, provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_web_subscriptions_one_open ON billing_web_subscriptions(environment, user_id) WHERE state IN ('checkout','active','grace','on_hold');
CREATE INDEX IF NOT EXISTS idx_web_subscriptions_user ON billing_web_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_web_subscriptions_due ON billing_web_subscriptions(environment, next_sync_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_web_payments_provider ON billing_web_payments(environment, provider, provider_payment_id, kind);
CREATE INDEX IF NOT EXISTS idx_web_payments_subscription ON billing_web_payments(subscription_id, processed_at);
CREATE INDEX IF NOT EXISTS idx_web_payments_user ON billing_web_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_web_payments_reference ON billing_web_payments(environment, provider, provider_reference);
CREATE UNIQUE INDEX IF NOT EXISTS idx_rc_outbox_sequence ON billing_rc_outbox(subscription_id, sequence);
CREATE INDEX IF NOT EXISTS idx_rc_outbox_due ON billing_rc_outbox(environment, status, priority, next_attempt_at, created_at);
