# Cloudflare resource strategy

## Decision

Run preview and production on Workers Paid with an explicit 30-second CPU ceiling per invocation. Keep D1, R2, KV and the two existing Cron Triggers. The current durable D1 jobs already provide claims, leases, idempotency and retries; adding Cloudflare Queues now would duplicate that machinery without improving the current traffic shape.

This is a cost-conscious production design, not a Free-plan design. Cloudflare documents a 10 ms CPU ceiling for Free Worker and sub-hour Cron invocations, while Paid defaults to 30 seconds. The September preview sample repeatedly ended minute-cron invocations at exactly 10 ms, so the observed failures were the Free CPU ceiling rather than excess request volume. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).

## Workload model and budget

The design targets an early-to-growing consumer SaaS workload: roughly 1,000–10,000 daily users, bursty journal and media activity, and multi-year account histories. It should remain simple at lower traffic and provide measurable thresholds before another service is introduced.

- Static Nuxt assets remain at Cloudflare's asset edge. Private application data is loaded only for the feature the user opens.
- The minute trigger costs one indexed D1 admission query when idle. Domain workers are loaded and run only when due work exists.
- The hourly trigger performs bounded retention and tombstone maintenance. Global cleanup predicates have supporting indexes.
- Each minute handles bounded batches: up to eight export slices within a 20-second work-admission budget, one deletion phase, up to 20 media cleanup records, 20 billing webhooks, 10 entitlement reconciliations, 25 analytics records and the existing bounded reminder batches. Export slices reacquire through the normal due-order/lease checks and move successful work to the back of the due queue. In-flight storage operations retain their own bounded timeout; the admission deadline never interrupts a commit. Remaining work retains its durable state for the next tick.
- QR upload status polling is foreground-only, non-overlapping and backs off from 2.5 to 10 seconds while unchanged. It wakes promptly when connectivity or app visibility returns.
- Private media uses one bounded R2 range read per response and streams it through authorization and exact-length checks. It does not buffer the object or issue one R2 request per megabyte.

As an order-of-magnitude baseline, an idle environment produces about 43,200 minute invocations and 720 hourly invocations in a 30-day month. The admission query and bounded maintenance make CPU and D1 usage follow due work rather than total historical data. The Paid plan's included usage provides substantial headroom over the measured September preview traffic, but capacity decisions must use current metrics rather than this historical baseline.

## Reliability invariants

- Admission results are hints only. Every domain worker remains responsible for atomic claims, leases, retry timing, idempotency and lifecycle authorization.
- Export and deletion recovery continue even when their new-request feature gates are disabled.
- A failed subsystem does not block deletion, exports or unrelated work in the same cron tick.
- Billing policy projection is written only when configuration changes. Webhook and analytics admission is restricted to the deployed environment/provider identity.
- Local remote-D1 transport retries read-only `SELECT` statements only. A mutation whose response is lost is not blindly replayed; its domain operation decides whether replay is safe.
- Unattached media receives a durable expiry when storage completion is recorded. Attaching it clears the expiry; removing its last product row starts a new grace period. Cleanup rechecks product references and export pins before changing state.
- Media downloads remain private and `no-store`, enforce exact byte ranges, propagate cancellation to R2 and periodically recheck account lifecycle while streaming.
- Originals allow 25 MiB images and 500 MiB videos (shown as MB in upload messages); HEIC display copies remain capped at 8 MiB and previews at 2 MiB. Web, native and QR clients send each object in parts of at most 10 MiB. Keep the 30 MB request ceilings: increasing file limits must not cause whole-video buffering. Storage reservations count originals plus all derivative bytes against the existing account quota. QR capabilities still expire after 15 minutes; very slow large-video uploads must fail safely rather than extending capability authority. Reservations renew on activity with the existing one-hour lease/24-hour absolute bound. Deploy matching backend limits before releasing the updated native client; no DB migration is needed.
- Background mobile polling stops when its modal closes or component unmounts and pauses while the app is hidden, native-backgrounded or offline.

## Release order

Migration `0042_scheduled_work_indexes.sql` is an expand-only migration, but application code reads its new `unattached_expires_at` column. Apply it before deploying this code.

Preview:

```sh
pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0042_scheduled_work_indexes.sql
```

Production, after preview qualification:

```sh
pnpm exec wrangler d1 execute tracker-app --remote --config wrangler.jsonc --file server/db/migrations/0042_scheduled_work_indexes.sql
```

Before either deployment, enable Workers Paid for the account/environment. Both Wrangler files set `limits.cpu_ms` to 30,000 and retain minute/hour triggers. Record a D1 Time Travel bookmark immediately before each migration. Deploy preview first; rollback application code if qualification fails, but keep the additive column, indexes and triggers in place.

## Release qualification

After preview deploy, verify only these critical paths:

1. Observe several idle minute cron events. They must complete successfully rather than `exceededCpu`; D1 writes should remain flat when no work is due.
2. Create one reminder due in the next few minutes and confirm one delivery/outbox terminal state, without duplicates.
3. Create and close a QR upload session. Confirm polling pauses in the background, uploaded media appears on return, and the session stops at expiry/close.
4. Stream one image and seek one video. Confirm `200`/`206`, correct byte lengths, cancellation on navigation and no public caching.
5. Exercise one temporary upload failure and confirm unattached storage is not deleted before its grace period. Confirm an attached item is never selected by cleanup.
6. If export/deletion gates are enabled for qualification, complete one export and one deletion/recovery path. Disabled gates must not prevent already accepted jobs from progressing.

Compare the 24 hours after deploy with the prior baseline: invocation outcomes, total and p95 CPU, Worker errors, D1 rows read/written, R2 Class A/B operations, and endpoint request counts. Keep payload logging disabled; aggregate metrics and fixed task names are sufficient.

## Scaling thresholds

Keep the current architecture until measurements justify another service. Introduce Cloudflare Queues (or Workflows for export orchestration) when any of these persist after query/index tuning:

- oldest due-job age exceeds five minutes during ordinary traffic;
- a minute tick repeatedly consumes more than 50% of its 30-second CPU budget;
- backlog growth continues for 15 minutes despite healthy dependencies;
- workload spikes need independent concurrency controls or per-job dead-letter handling;
- exports regularly require more progress granularity than the current phased, resumable worker provides.

At that point, move the affected domain worker behind a queue while retaining its D1 idempotency keys and lifecycle checks. Do not move normal request/response data fetching or simple retention cleanup to a queue.

## Operational alerts

Alert on user-visible symptoms and backlog age rather than raw invocation count:

- any `exceededCpu` or `exceededMemory` after preview qualification;
- five-minute HTTP error rate above 1%, or p95 dynamic API latency above two seconds;
- oldest due export, deletion, reminder, webhook or cleanup record above five minutes;
- sustained D1/R2 growth that is not explained by active-user or stored-media growth;
- media range failures, incomplete streams or cleanup failures above a small non-zero baseline.

Review the budget monthly at first, then after meaningful traffic changes. Increase the 30-second CPU ceiling only from evidence; it is also the guard against runaway code and denial-of-wallet failures.

### September 30 export incident

The preview deployment was still the September 22 version on Workers Free (R2 Paid does not upgrade Workers). A 53.8 MB export remained in progress for hours. During the investigation window, aggregate metrics showed 215 `exceededResources` invocations clustered at 10 ms CPU; a live minute-cron trace confirmed `exceededCpu` at 10 ms. Hard termination skipped lease release and error handling, leaving ten-minute recovery waits with zero recorded application retries. Increasing batch sizes cannot resolve this platform ceiling. Enable Workers Paid and deploy the current 30,000 ms configuration before re-enabling the export UI. Do not shorten leases or discard storage-producer obligations to mask these terminations.
