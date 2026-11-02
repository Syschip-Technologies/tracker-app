# Cloudflare resource strategy

Purpose: why the runtime is shaped this way, its reliability rules, and when to change it. Owners: `server/utils/scheduledWork.ts`, `server/plugins/scheduled-work.ts`, `wrangler.jsonc` / `wrangler.staging.jsonc` (`limits.cpu_ms`, crons, bindings). Read before changing crons, CPU limits, bindings, batch sizes or media streaming/upload limits.

## Decision

Run preview and production on Workers Paid with an explicit 30-second CPU ceiling per invocation. Keep D1, R2, KV and the two existing Cron Triggers. The current durable D1 jobs already provide claims, leases, idempotency and retries; adding Cloudflare Queues now would duplicate that machinery without improving the current traffic shape.

Workers Free caps Worker and sub-hour cron CPU at 10 ms; that ceiling, not traffic, caused the September 2026 export stalls. Hard CPU termination skips lease release and error handling, so jobs wait out their leases with no recorded retry. Bigger batches cannot fix a platform ceiling: never shorten leases or discard storage-producer obligations to mask terminations. R2 Paid does not upgrade Workers; verify the plan of each deployed environment. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

## Workload model and budget

The design targets an early-to-growing consumer SaaS workload: roughly 1,000–10,000 daily users, bursty journal and media activity, and multi-year account histories. It should remain simple at lower traffic and provide measurable thresholds before another service is introduced.

- Static Nuxt assets remain at Cloudflare's asset edge. Private application data is loaded only for the feature the user opens.
- The minute trigger costs one indexed D1 admission query when idle. Domain workers are loaded and run only when due work exists.
- The hourly trigger performs bounded retention and tombstone maintenance, plus two daily bounded scans (03:00 UTC media reconcile, 04:00 UTC storage watch). Global cleanup predicates have supporting indexes.
- Each minute handles bounded batches: up to eight export slices within a 20-second work-admission budget, one deletion phase, up to 20 media cleanup records, 20 billing webhooks, 10 entitlement reconciliations, 25 analytics records and the existing bounded reminder batches. Export slices reacquire through the normal due-order/lease checks and move successful work to the back of the due queue. In-flight storage operations retain their own bounded timeout; the admission deadline never interrupts a commit. Remaining work retains its durable state for the next tick.
- QR upload status polling is foreground-only, non-overlapping and backs off from 2.5 to 10 seconds while unchanged. It wakes promptly when connectivity or app visibility returns.
- Private media uses one bounded R2 range read per response and streams it through authorization and exact-length checks. It does not buffer the object or issue one R2 request per megabyte.

Idle, an environment runs about 43,200 minute and 720 hourly invocations a month; CPU and D1 usage follow due work, not stored history. Base capacity decisions on current metrics.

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

## After changing scheduled work, limits or streaming

Verify on preview: idle minute crons complete without `exceededCpu` and D1 writes stay flat; one near-due reminder reaches one terminal outbox state; a QR upload session pauses polling in the background and stops at expiry/close; an image streams and a video seeks (`200`/`206`, exact lengths, cancellation, no public caching); a failed upload's unattached storage survives its grace period and attached items are never selected for cleanup; accepted export/deletion jobs progress even with request gates closed. Then compare the next 24 hours with the prior baseline (invocation outcomes, total and p95 CPU, errors, D1 rows, R2 Class A/B operations). Migrations go through `pnpm db:migrate`; additive columns and indexes stay in place on code rollback.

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
