# Plan limits (storage and quotas)

Purpose: how plan limits are owned and safely changed. Owners: `lib/domain/billing.ts` (limits; currently Free 250 MB, Pro 20 GB, decimal bytes), D1 quota triggers on `billing_plan_limits`, `syncBillingRuntimeProjection()` (minute cron). Read before changing any plan allowance.

- Originals, display copies, previews, active upload reservations and objects awaiting cleanup all count toward storage. Upload admission is server-authoritative; D1 triggers enforce limits atomically, including concurrent reservations.
- Changing a limit: change `lib/domain/billing.ts`, deploy server and web together, and let the minute cron sync `billing_plan_limits`. Keep the billing policy version unless entitlement validity or guard semantics change. No migration or backfill is needed; old migration seeds are historical, and fresh databases converge through the sync.
- Never patch live D1 limits by hand and avoid overlapping old/new cron ownership: an old worker re-syncs its own values.
- Verify before declaring it live: `SELECT plan, policy_version, max_storage_bytes FROM billing_plan_limits ORDER BY plan;` matches the code, and a Pro account's billing status reports the new `usage.storageBytes.limitBytes`. Publish native bundles for changed upgrade copy.
- Rollback: deploying older code restores its limits on the next sync. Accounts above a lowered limit keep their data but cannot add more.
