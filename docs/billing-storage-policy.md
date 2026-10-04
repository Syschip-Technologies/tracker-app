# Cloud storage policy

Pro includes **20 GB (20,000,000,000 bytes)**; Free remains **250 MB (250,000,000 bytes)**. These are decimal units. Originals, display copies, previews, active upload reservations and objects awaiting cleanup count toward capacity. Per-file safety limits and other plan allowances are unchanged.

`lib/domain/billing.ts` owns the limits. Billing status and shared web/mobile upgrade copy consume that policy. The schema-reset endpoint also seeds from it. D1 quota triggers enforce `billing_plan_limits` atomically, including concurrent reservations.

## Rollout

No schema migration, payment-provider configuration change, subscription repurchase, data backfill or entitlement refresh is required. Keep the billing policy version unchanged: this increase does not change entitlement validity or guard semantics. Historical migration `0029` retains its original seed; fresh installations converge through the deployment-owned policy synchronization.

Deploy the updated server and web bundle together. The minute cron detects the changed Pro limit and calls `syncBillingRuntimeProjection()`. Verify convergence before declaring the increase live:

```sql
SELECT plan, policy_version, max_storage_bytes FROM billing_plan_limits ORDER BY plan;
```

Expected: Free `250000000`, Pro `20000000000`, both policy version `1`. Verify a confirmed-Pro billing status reports `usage.storageBytes.limitBytes = 20000000000`. Publish updated native bundles for the new upgrade copy; upload admission remains server-authoritative.

Do not patch live D1 independently of deployment: an old minute worker would restore 10 GB. Avoid overlapping old/new cron ownership during rollout. Existing media and reservations are preserved. Rolling back code restores 10 GB on the next policy sync; accounts above that limit retain their data but cannot expand storage until capacity is available again.
