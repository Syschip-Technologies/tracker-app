# T0030 Part 2 — Complete export reliability and account-erasure integration

Status: Implemented. Repository completion is established by the focused suites below; production enablement remains gated by the human release qualification steps.

## Objective

Finish and verify the saved partial implementation so a real account can export its complete saved history and original media, and permanently delete its owned data through recoverable, private, bounded processes. No mixed/corrupt READY archive, stale-worker corruption, cross-account client cleanup, untracked deletion residue, or falsely completed purge is acceptable.

Read `T0030__data-portability-account-deletion-and-media-lifecycle.md` for the canonical product contract. This continuation resolves implementation gaps; it does not replace that contract or waive its acceptance criteria. Code completion and externally qualified production enablement are separate gates.

## Starting state — reviewed 2026-09-09

The working tree contains useful but interrupted changes on top of `55858666` (`Harden account data lifecycle completion`). Both workers stopped at a usage limit, without completing integration or reporting final verification. Preserve these changes and finish them; do not assume the working tree is deployable.

Confirmed findings:

1. `accountExportJobs.ts` introduces paginated planning and generation state, but archive assembly still references removed `PlannedSource`, `plannedSources`, `renewedPinExpiry`, and the removed `planZipEntries` import. The producer/consumer refactor is unfinished.
2. Additive `0031_export_reliability.sql` introduces `account_export_generations` and `account_export_entries`. Schema/reset definitions were added, but the ownership inventory and deletion owner do not yet include them. They have no cascade that makes this omission safe.
3. Snapshot scratch paths were changed from lease-specific to shared generation paths. Live capture can produce different bytes after an edit; a stale uploader can overwrite a newer fragment, and the losing `stageFragment` path can delete that shared object. SQL fencing alone cannot protect R2 bytes.
4. Planning inserts are not lease/cursor conditional; surrounding checkpoint updates being conditional does not make unconditional inserts safe. Several cleanup/failure paths still release pins/delete records without an effective lease fence, and `processCleanup` finishes with an ID-only job update.
5. `progress_at` and `scratch_expires_at` were introduced, but job selection still uses `updatedAt` for its 24-hour stall test. Lease claims refresh that field. The new absolute expiry is not enforced end-to-end.
6. `accountArchiveStorage.readRange` times obtaining a response but not consuming its body. Remote range reads accept HTTP 200 and buffer the response. Downloads have no cancellation path and check revocation only before storage reads, allowing a slow read to cross the time boundary.
7. Client changes capture Nuxt state before asynchronous work and add identity checks, offline queue ownership, and recorder retry preservation. They remain unqualified: recursive state redaction does not establish valid domain defaults, and native cleanup performs global deletions after asynchronous imports without an internal account fence.
8. Deletion now attempts reachable DB cleanup during auth/storage outages, OTP attempts are reserved atomically, and webhook intake resolves active mapped owners. These are useful corrections, but their integration and adversarial tests are unfinished. The scheduler also moved billing work into parallel execution with its runtime-projection synchronization; the original dependency needs preserving.

No focused suite was run as part of writing this continuation. Previous passing results do not qualify this changed tree.

## Scope / non-scope

In scope: complete the partial exporter, migration and ownership integration; correct storage/download cancellation and runtime support; finish deletion recovery and client identity fencing; preserve safe billing transfers; add focused regression coverage and accurate operations documentation.

Not in scope: new export formats, import, email delivery, native archive download plugins, new job infrastructure, media transformations, settings redesign, subscription cancellation automation, historical PostHog/Sentry erasure, or general Guided Life Setup changes. Do not run `pnpm build`, lint, typecheck, dev servers, or browser/Playwright checks for this ticket. Those end-process checks are handled separately.

## Resolved decisions and owners

- Keep canonical JSON v1, chronological `journal.md`, original bytes, STORE/ZIP64, private R2, D1 durable jobs, and the existing scheduled hook. Keep authenticated revocable streaming instead of bearer object URLs.
- Keep the new generation/entry tables and finish their consumers. Do not restore full-account metadata arrays as a shortcut. Plan rows are internal job-owned data, never exported product fields.
- Seal a revision-verified saved-data snapshot before media CRC/ZIP planning. Later account edits must not restart a sealed snapshot. Account deletion still invalidates everything immediately.
- Preserve the 16 MiB default multipart size and streamed larger parts where required. Keep existing explicit archive platform limits; do not introduce smaller arbitrary account limits.
- A snapshot capture object must be immutable once referenced by a committed artifact row. Use lease/attempt-specific staging keys, retain the committed exact key, and discover abandoned objects under the generation prefix. Shared mutable capture keys are not acceptable. Sealed generations must regenerate identical multipart bytes.
- Use explicit state-owner reset contracts where state has semantic defaults. Do not recursively replace arbitrary values with zero/empty strings and assume mounted consumers remain valid.
- Offline captures must have a provable user owner. Legacy ownerless entries cannot be uploaded or silently assigned to the next login. Keep ordinary sign-out behavior otherwise unchanged; explain any legacy pending-capture discard in the implementation notes.
- The root agent owns integration decisions and final review. Delegate substantial implementation in two non-overlapping packages: export/storage/schema, and deletion/client/billing. Coordinate shared migration, ownership inventory and tests explicitly. Workers must return consequential blockers rather than guess.

Authoritative paths:

| Boundary | Owners to preserve |
| --- | --- |
| Product DTOs / ZIP framing | `lib/domain/accountExport.ts`, `lib/archive/zipStore.ts`, `docs/account-export-v1.md` |
| Capture, plan, archive and retries | `server/utils/accountExportJobs.ts`, `server/db/repositories/accountExports.ts` |
| Storage / downloads | `server/utils/accountArchiveStorage.ts`, bounded range paths in `blobMedia.ts`, `server/api/account/exports/[id]/download.get.ts` |
| Schema and ownership | `server/db/schema.ts`, `server/db/migrations/0031_export_reliability.sql`, `lib/database/schemaDefinition.ts`, `docs/account-data-ownership.{json,md}` |
| Deletion and security | `server/utils/accountDeletionJobs.ts`, `accountDeletionSecurity.ts`, `server/db/repositories/accountLifecycle.ts`, `server/api/account/deletion/` |
| Client cleanup | `app/utils/accountDeletionClient.ts`, `useAppApi.ts`, `useAccountData.ts`, `supabase-session.client.ts`, existing state/cache owners |
| Offline/native cleanup | `useMobileNativeContracts.ts`, `useLifeSetupRecorder.ts`, `nativeSecureStorage.ts`, auth/sign-out owners |
| Billing and scheduling | `server/db/repositories/billing.ts`, RevenueCat webhook handler, `billingReconciliation.ts`, `server/plugins/story-ingestion-cleanup.ts` |
| Tests / runbook | `tests/account-data.test.ts`, billing/life-setup focused tests and support adapters, `docs/account-data-operations.md` |

## 1. Finish bounded export production

### Planning and assembly

Complete the transition from full `PlannedSource[]` reconstruction to persisted entry/generation metadata. Range assembly must locate only overlapping entries, document fragments and central-directory records using indexed offset/keyset queries. Document-fragment offset lookup needs an appropriate index as well as entry offset indexes. Do not scan all fragments from zero to serve each later range.

Persist immutable entry order, paths, sizes, CRCs, local offsets and central-directory offsets. Validate contiguous document sequences and complete plan totals before moving to archive. Page insertion and cursor advancement must be atomic and conditional on the expected job, generation, phase, lease and prior planning cursor; duplicate/stale execution must not insert ahead, overwrite a committed plan, or strand unique-key conflicts.

Support replay after a fresh worker restart using only persisted state and immutable sources. Keep multipart completion-response reconciliation, bounded buffers independent of part size, correct ZIP64 totals, and the 10,000-part ceiling. Loading the bounded provider-required part/ETag completion list is distinct from loading every media/artifact row; document that bounded exception.

Record actual completed bytes. Report file counts only when measured from completed entry boundaries, not a byte-ratio estimate.

### Snapshot sealing, throughput and deadlines

Capture saved DTOs, Markdown, manifest and original-media pins under the content-revision fence. Atomically seal only when the revision still matches and the expected cursor/lease is current. Pin acquisition must be bounded, authorize the current account and remain safe against last-reference removal. A missing/unrepresentable original fails safely; never substitute a preview.

Process several bounded fragments per tick, respecting realistic D1 query/subrequest, memory and wall budgets. The current six-step/15-second constants are an implementation starting point, not proof of affordability: include queries made by per-row relation mapping. Do not create an unbounded loop to solve long-account throughput.

Use `progress_at` only for durable forward progress, not claims, heartbeat, failed attempts or repeated work. Fail and schedule cleanup after 24 hours without progress. Enforce the seven-day absolute scratch lifetime from the generation's fixed creation time; retries within that generation cannot extend it. Account for queued jobs and legacy jobs without generation rows. Keep pins valid while their live generation legitimately needs them, never beyond its enforced lifetime.

### Stale-worker and cleanup safety

Audit every publication, failure, reset, pin release, child-row deletion and terminal update. A worker that loses its lease is not allowed to mark the current job failed/expired, release a successor's pins, remove committed fragments, or extend progress. Treat lease loss as lost authority, not a normal failure needing destructive recovery.

R2 side effects require immutable exact targets and producer-lifetime reasoning, not only SQL CAS. Distinct generations have distinct archive/multipart identities. On snapshot reset, delete only obsolete work; late uploads remain discoverable for a later sweep. Retain cleanup identities until confirmed storage absence/abort, including lost create/upload/complete responses. Cleanup must be resumable after transient failure and reclaim both new tables when appropriate.

## 2. Storage runtime and download boundary

Extend the existing storage interface with cancellation/deadline support as needed; preserve other media callers. The deadline covers body consumption, not just response headers. Stop reading/cancel the underlying reader on timeout, disconnect or revocation; do not merely reject a race while leaving an unlimited producer running.

For remote R2 ranges, require a valid partial response with a matching range and enforce the requested maximum bytes while consuming. Reject/cancel a server that ignores Range; never buffer an entire object to extract a requested slice. Native R2 reads must have the same bounded contract. Preserve missing-object versus transport/permission failure semantics.

Qualify both deployed native R2 and the existing local-development remote-R2 path. Capability checks currently require a native binding even where adapter fallbacks exist. Make capability checks reflect the operations actually supported. Supply missing bounded multipart/range support through the existing adapter, not a new service or a false success fallback. Inspect installed NuxtHub/Cloudflare types before choosing APIs.

Downloads retain owner/auth checks before HEAD/range handling, no-store headers, seven-day READY expiry and safe filename semantics. Tie cancellation to response/client termination. Recheck account state plus the same job generation/archive identity after a slow read and before enqueueing when the time boundary was crossed; check at most every 8 MiB or five seconds of transfer. No bytes obtained after an expired/revoked boundary should be enqueued because the check happened before a slow await. Previously delivered bytes cannot be recalled; do not promise otherwise.

## 3. Migration and ownership integration

Do not edit deployed migration 0030. Finish additive 0031, including necessary constraints/indexes/guards; keep authoritative schema, reset behavior and migration behavior aligned. If 0031 has been deployed by the time implementation starts, use the next additive migration instead of rewriting it.

Explicitly handle pre-refactor in-flight jobs. Keep valid existing READY archives downloadable under their existing expiry. For active generations lacking a compatible sealed plan, schedule cleanup/reset into a fresh generation; do not invent a seal for an old checksum cursor, resume an old committed archive prefix against new planning semantics, or discard cleanup references. Failed/cleanup jobs must remain recoverable. This compatibility transition must be idempotent and preserve private originals.

Classify both new tables as export-excluded, job-owned temporary data in the checked inventory. Delete them through `job_id` while their owning export jobs still exist; never issue a `user_id` predicate against them. Include reset, retry, expiry, successful scratch cleanup, account deletion and final absence verification. During a storage outage, preserve only the child metadata needed for safe cleanup and remove it after storage succeeds. Ensure no late producer can recreate children after purge.

## 4. Complete deletion recovery and billing privacy

Preserve atomic pre-provider OTP attempt reservation, five attempts including a successful fifth, session/email binding, one-use proof and idempotent acceptance. Test resend/in-flight verification and unchanged verified email at final acceptance. Do not broaden already-absent auth detection to arbitrary messages containing “not found” or “already”.

Auth or R2 outage must not retain reachable journal/habit/Story/profile/temp content indefinitely. Keep the deletion gate closed, purge safe reachable DB content, preserve storage ledger/reservation/export identities, and separately retry auth/storage/provider tasks. No false success when either provider remains unresolved. Do not silently swallow a DB-purge failure without a retry/diagnostic path. Preserve FK/FTS behavior and other users/global config.

Explicit shared-RevenueCat resolution may preserve the surviving account's shared identity, but must not skip outstanding auth cleanup or unshared customer deletions. Final verification checks all required subtasks and the new export child records before completion.

Finish atomic webhook admission through an actually mapped active owner. Completely unmapped callbacks must be ignored without storing personal payloads, including after tombstone retirement. Preserve transfer/alias processing for surviving live accounts and scrub deleted non-shared associations in nested metadata. Do not bootstrap lifecycle/customer rows from a webhook. Verify the new CTE/INSERT statement against the real SQLite test adapter, including its upsert syntax, and exercise deletion racing admission. Preserve existing billing idempotency and provider/environment boundaries.

Isolate deletion/export/media cleanup from billing failure, but restore ordering where billing consumers depend on `syncBillingRuntimeProjection`. Run that synchronization followed by its dependent billing/reminder work as an isolated chain, alongside independent account cleanup; do not silently turn a prior required dependency into parallel execution. Keep bounded scheduler work and sanitized errors.

## 5. Client identity and cleanup completion

Trace accepted deletion, authoritative remote deletion, ordinary sign-out, refresh-token invalidation and account A → B transitions end-to-end. Capture Nuxt composables/state synchronously in their owning setup context. No context-dependent composable calls after an arbitrary import/await.

Replace unsafe generic state redaction with valid resets through existing domain owners or explicit reset definitions. Mounted journal/Story/habit/preference consumers must remain safe until navigation, including nested structures and async-data caches. Cancel/invalidate late requests, listeners and deferred draft persistence so purged state cannot be repopulated.

Account ownership must be checked immediately at each mutating boundary, including inside asynchronous native helpers after imports and before removing secure keys, recording files, share files or signing out. A check only after a helper has erased B's data is too late. Capture the exact A-owned cleanup targets before asynchronous work; do not recursively delete a shared cache directory that B can populate meanwhile. Scope app-private deletion; never touch user-saved Files/Documents exports.

Preserve failed recording deletions in the registry for retry and concurrent new recording registrations. Guided Life Setup changes are limited to this lifecycle ownership/recovery behavior, not setup UX or extraction semantics.

Finish offline queue ownership for both persisted and live state. A stale A composable must neither enqueue into nor consume B's queue. Account changes must clear/switch the visible queue safely, including a composable surviving login transitions. Ownerless legacy entries cannot replay as B. New queue schema parsing must reject malformed actionable items safely.

Remote hard deletion can remove the refresh session before an app request observes `account_deleting`. Handle this without interpreting network failures, ordinary sign-out or an expired JWT as authoritative deletion. If no verifiable identity remains, quarantine owned stale data from all new-account replay rather than pretending deletion was confirmed. Maintain explicit account epoch checks through API response and cleanup paths, including A → B → A transitions.

Keep the small AccountDataCard timer/listener disposal fixes. No visual redesign; use `DESIGN.md` and relevant platform settings patterns only if composition must change. Existing `/app/settings/data` is the visual reference; no new mockup is required.

## 6. Minimal critical verification

Use existing focused esbuild/Node suites and real migrated SQLite/D1-compatible batches. Add narrowly scoped test files/helpers if necessary. Do not accept source-string assertions or fake successful repository calls as proof of races or ownership.

1. **Export integration:** produce a complete archive through the real job state machine, then read it with an independent ZIP reader and verify original bytes, CRC, canonical relationships and Markdown. Cover pagination across plan/artifact/media/central-directory boundaries, empty accounts, restart/replay and lost multipart completion responses. Assert query page/read bounds; retain >4 GiB ZIP64 and entry-count coverage without allocating a huge buffer.
2. **Export adversarial cases:** capture-time mutation restarts; post-seal mutation does not; stale lease during fragment upload/plan insert/reset/failure/cleanup cannot affect the winner; stalled work fails despite heartbeat claims; absolute scratch expiry; missing original; deletion during active capture/archive; legacy in-flight migration and new-table cleanup.
3. **Storage/download:** use the installed Miniflare/workerd runtime for a small real R2 multipart/FixedLengthStream smoke, not only a stand-in TransformStream. Exercise strict remote ranges, slow/stalled bodies, body overrun, cancellation, cross-user/expired HEAD/ranges, and revocation during an awaited read. No live customer data or external destructive tests.
4. **Deletion/billing:** two-user fixture including both new export tables; auth + R2 outages remove reachable text while retaining cleanup work, then recover; OTP concurrency/fifth success/session-email changes; shared/unshared provider resolution; completely unmapped and late callbacks are not persisted; live transfer events survive; admission/deletion race; failed jobs never become falsely complete.
5. **Client:** behavioral tests for mounted-safe resets, A/B and A/B/A late responses, switching during native cleanup imports/deletes/sign-out, failed recording retry, owned offline queue and stale instances, bootstrap losing a deleted session, ordinary sign-out/network failures, and polling/listener disposal. Prefer injected state/storage/native adapters over a broad UI suite.
6. Run `pnpm test:account-data`, `pnpm test:billing`, and `pnpm test:life-setup` once integrated. Resolve in-scope failures. Report exact results and any environmental limitation honestly. Build/lint/typecheck and browser verification remain excluded.

## Acceptance — repository complete

- All removed-helper consumers are replaced; production export paths execute through the persisted bounded plan. No unresolved partial-refactor branch remains.
- Sealed snapshot data and media produce one complete valid archive, reproducibly across worker restarts, within bounded resource use and explicit platform limits.
- Lease/generation/cursor fences cover writes and destructive cleanup; storage identity prevents stale bytes or deletes from corrupting the winning attempt.
- Real progress and absolute lifetime rules work; all scratch, multipart, pin and plan records have a tested cleanup path.
- Authenticated downloads enforce expiry, revocation and cancellation on both supported storage runtimes.
- Account erasure removes all owned data, including new job children, without waiting indefinitely to erase reachable text or losing failed cleanup identities.
- Client cleanup neither crashes mounted consumers nor erases/replays another account's private data. Deferred recording cleanup remains recoverable.
- Billing transfers retain legitimate live ownership; unmapped/deleted callbacks cannot accumulate new personal records or recreate accounts.
- Focused tests pass against the integrated tree. Ownership/runbook/schema documentation matches the implementation. No unspecified required repo work is deferred.
- Feature switches remain off until human qualification below; completion report distinguishes code-complete from production-enabled.

## Human integration / release qualification

Update `docs/account-data-operations.md` with the additive migration sequence, compatibility behavior, safe diagnostics/retry steps, and exact storage lifecycle rules. The current “abort multipart after 1 day” contradicts a legitimate seven-day generation lifetime. Configure abort after at least eight days from initiation. Scratch fallback deletion may be eight days from object creation. For final archives, use a margin that protects a seven-day generation plus seven-day READY retention (15 days from object creation is a conservative fallback); app cleanup remains primary. Confirm provider lifecycle age semantics before applying these rules.

No production migration, bucket policy, provider deletion or feature enablement is part of worker execution. The human must qualify private R2 bindings/remote development configuration and cron; Supabase admin hard deletion and OTP mail templates for password/Google users; RevenueCat project/deletion permissions; backup restoration of deletion intents; and actual payment/backup retention policy. Historical PostHog/Sentry erasure remains explicitly deferred, while new export/auth/private content must not be logged.

Minimal staging checks with disposable accounts: export mixed saved history plus HEIC/video, unzip/read it and resume a large download; confirm generation continues with the app closed; verify web and iOS/Android authenticated browser handoff; delete the account and verify old export/phone-token/second-device access fails; inject one provider/storage failure and recover to verified completion while another account stays intact. Never destructively qualify against a real personal or paid account.
