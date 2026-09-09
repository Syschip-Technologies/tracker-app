# T0030 — Data portability, account deletion, and media lifecycle

Status: Repository implementation complete, including Part 2 and the final export-race, checksum-budget, and storage-producer corrections. Production enablement requires migrations through 0032 and the release qualification in `docs/account-data-operations.md`. Build/lint/typecheck and browser checks are handled separately.

## Objective

Give every real All My Days account, on Free or Pro, a trustworthy way to download its saved personal history and original stored media as one portable ZIP, and permanently delete its account through a recoverable backend process. Exports must be complete, private, temporary, and usable without All My Days. Deletion must stop access immediately and finish without silently losing track of failed cleanup.

This extends T0029's media accounting and existing Nuxt/D1/R2/Supabase architecture. It is not an import system, media redesign, or general background-job platform.

## Resolved product and architectural decisions

1. **One canonical contract:** `format: "all-my-days-export"`, `schemaVersion: 1`. Explicit product DTOs, not table serialization. The existing JSON endpoint's `version: 2` belongs to a different, legacy format; do not reuse that version sequence.
2. **One archive:** `AllMyDays-Export-YYYY-MM-DD.zip`, containing `manifest.json`, `data.json`, `journal.md`, and `media/`. JSON is authoritative. Markdown is generated from the same snapshot. No PDF, CSV, encryption/password UI, or email notification in v1.
3. **Consistent saved-data snapshot:** stage bounded pages with an account content revision fence; publish only a snapshot captured without intervening relevant mutations. No hours-long write lock and no claim that live pagination is a frozen backup. Media selected by a successful snapshot stays pinned until archive generation ends.
4. **Existing infrastructure:** durable D1 job state and the existing Cloudflare scheduled hook drive bounded, resumable work. Use private R2 and resumable multipart ZIP assembly. Do not add Queues, Workflows, Durable Objects, a second service, or process-local job state in v1.
5. **Revocable downloads:** an authenticated streaming download endpoint checks ownership, account state, and expiry on every request, including ranges. Do not issue R2 presigned bearer URLs. This deliberately favors a clear authorization boundary over bypassing the app server.
6. **Native delivery:** creation/status/retry/deletion work inside iOS/Android. Downloading a large archive opens the canonical authenticated web account-data page in the system browser; explain that browser sign-in may be required. Do not load a ZIP into WebView memory/base64 or add a native download plugin in this pass.
7. **Seven-day availability:** READY expires seven days after completion, enforced by the API independently of physical cleanup. Temporary snapshots, abandoned multipart work, and failed archives have explicit cleanup too. Export storage does not consume the user's media allowance.
8. **Originals going forward:** retain the exact file bytes supplied to the app by its picker/upload API. HEIC/HEIF needs an original plus a display JPEG and thumbnail; conversion no longer replaces its original. Existing converted originals cannot be recovered. Do not claim camera sensor RAW or files the OS never supplied.
9. **Deletion is permanent after final confirmation:** offer export first, but do not require it or require subscription cancellation. No grace-period/undo feature. Before confirmation nothing is deleted; afterwards access is disabled immediately and cleanup continues in the background.
10. **Strong confirmation for all current auth providers:** verified-email OTP through Supabase plus explicit permanent-delete confirmation. Do not invent a password requirement for Google users or trust a fresh JWT issuance time as fresh authentication.
11. **Minimal retention:** delete app content and app-side billing projections. Retain only the identifiers/checkpoints needed to finish deletion and suppress unsafe late work; remove these once that purpose is satisfied. No speculative permanent fraud/payment archive in D1. Payment-provider retention and backup expiry are human release-policy prerequisites below.
12. **Observability scope:** prevent new sensitive content/tokens from entering logs, Sentry, or PostHog; discard pending user analytics during deletion. Erasure of historical PostHog/Sentry records is a documented follow-up because those integrations are partial. Do not claim that historical processor data has already been erased.

## Scope and non-scope

In scope: canonical export schema/mapping, snapshot consistency, resumable ZIP creation, private streaming download, expiry/cleanup, settings UX, verified permanent deletion, all app data/storage/auth ownership boundaries, RevenueCat customer cleanup, targeted original/derivative and media-recovery corrections, additive migration, focused tests, operator runbook, and accurate privacy/product copy.

Not in scope: re-import implementation; competitor importers; CSV/PDF; incremental/scheduled backups; user-selectable export domains; archival compression optimization; export-ready emails; cloud-drive sync; recovery after confirmed deletion; new media-product features/formats beyond preserving already accepted HEIC/HEIF; general malware scanning infrastructure; billing cancellation/refund automation; rewriting Guided Life Setup; comprehensive analytics implementation or historical Sentry/PostHog erasure automation.

Export covers **saved product history**, including archived/completed habits and plans. It excludes unsubmitted browser drafts, pending upload batches, ephemeral Guided Life Setup input/proposals/receipts, and generated examples. Explain this before requesting export: save the content you want first. Preserve existing draft TTL/privacy promises. Deletion, unlike export, includes all of those server-side temporary records and current-device private drafts/caches.

## Existing owners and dependencies to preserve

Paths inspected for this ticket; verify a path before editing if the branch has moved.

| Concern | Existing owner / required integration |
| --- | --- |
| Navigation map and ownership rules | `STRUCTURE.md`, repository `AGENTS.override.md` |
| Legacy export | `server/api/account/export.get.ts`, `server/db/repositories/accountExport.ts`; currently keyset-paginated table-shaped JSON with authenticated media URLs and live consistency |
| Existing export UI | `app/components/billing/PlanUsageCard.vue`; remove its duplicate export implementation and link to the new account-data owner |
| Web settings | `app/components/app/OptionsModal.vue`, existing `account` section |
| Mobile settings | `app/pages/app/settings/index.vue`, `app/pages/app/settings/[section].vue`; section union, route validation, title mapping, and navigation all need the new account-data destination |
| D1 ownership and batching | `server/db/schema.ts`, migrations, `server/db/client.ts`, `lib/database/d1Batch.ts`; use `executeD1Batch` for actual atomic D1 statements, not an unsupported interactive Drizzle transaction |
| Content repositories | `server/db/repositories/appData.ts`, `habits.ts`, `story.ts`, `userPreferences.ts`, `storyIngestion.ts` |
| Product semantics | `lib/domain/appData.ts`, `habits.ts`, `habitConfigHistory.ts`, `journal.ts`, `story.ts`, `storyDates.ts`, `userPreferences.ts` |
| Media persistence/accounting | `server/db/repositories/media.ts`, `usage.ts`; `mediaStorageObjects`, `mediaUploadReservations`, migration `0029_billing_entitlements_usage_limits.sql` |
| Media storage/lifecycle | `server/utils/blobMedia.ts`, `reservedMultipartUpload.ts`, `mediaCleanup.ts`, `storyMediaAttachment.ts`, `mediaUploadSession.ts` |
| Upload and attachment paths | `server/api/media/` including signed phone-upload sessions; `server/api/day/[date]/media*`; Story event/phase/draft media handlers |
| Original transformation and callers | `app/utils/mediaClient.ts`, `app/composables/useAppMultipartUpload.ts`, `useStoryData.ts`, `useNativeCapabilities.ts`, `app/pages/u/[token].vue`, `app/pages/app/story.vue`, both journal modal owners |
| Existing downloads | `server/api/media/[id].get.ts`, `[id]/thumb.get.ts`, `app/utils/fileDownload.ts`; existing `downloadBlob` buffers and base64-encodes on native and is unsuitable for archives |
| Auth/native requests | `server/utils/auth.ts`, `server/middleware/01.native-cors.ts`, `app/composables/useAppApi.ts`, `useAuthFlow.ts`, `useSignOut.ts`, login/confirm routes and existing return-destination validation |
| Client private state | `useDiaryData.ts`, `useHomeComposerDrafts.ts`, `useStoryLifeSetup.ts`, preference/habit/Story caches, `app/utils/nativeSecureStorage.ts`, `lib/utils/browserStorage.ts`; ordinary sign-out currently preserves some preferences and is not sufficient deletion cleanup |
| Scheduler | `server/plugins/story-ingestion-cleanup.ts`; existing minute/hour hooks also own billing/reminders. Preserve their work and budgets |
| Environment/config | `nuxt.config.ts`, `wrangler.jsonc`, `wrangler.staging.jsonc`, `setup/` examples and `tools/check-wrangler-alignment.mjs`; preserve staging/production separation and deployed-D1 local development |
| Subscription sources | `app/composables/useBilling.ts`, `server/utils/revenueCat.ts`, `billingReconciliation.ts`, `billingAnalyticsDelivery.ts`, billing repositories and webhook handler |
| Reminders/push | `server/utils/reminderScheduler.ts`, reminders repositories, `pushDeviceTokens`, native registration and logout owners |
| Privacy/security | `app/pages/privacy.vue`, `lib/observability/sentry-scrub.ts`, `app/plugins/observability-user.client.ts` and existing analytics boundaries |
| Focused test pattern | `tests/billing.test.ts`, `tests/story-life-setup.test.ts`, `tests/support/`, `scripts/test-billing`, `scripts/test-life-setup`; real SQLite/SQL behavior with controlled storage/provider adapters |

Add cohesive account-domain owners: `lib/domain/accountExport.ts` for public DTOs; `server/db/repositories/accountLifecycle.ts` and `accountExports.ts`; `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts`, and a private archive-storage adapter. Keep format/ZIP code framework-independent. Add `app/composables/useAccountData.ts` and shared account-data components used by the existing settings compositions. A small shared ownership inventory is appropriate; a generic reflective database exporter/deleter is not.

## 1. Ownership inventory and canonical format

### Inventory is a checked contract

Create a checked-in ownership matrix adjacent to the account-domain documentation. For each actual table/user-scoped object namespace, identify: authoritative owner, export representation or explicit exclusion, deletion action, dependency/order, and any temporary retention. Include actual migrated names and search-index behavior, not just Drizzle exports. `storyBucketItems` is an alias of `storyPlans`, not a second domain/table. Earlier milestone tables were renamed; do not export both names.

Classify every user-scoped table in `schema.ts`, plus `days_fts`/its triggers, R2 objects/multipart uploads, auth metadata/sessions, signed upload capabilities, and client caches. Tests must detect a newly introduced user-owned table without an inventory decision. This inventory is reused by export/deletion tests but must not turn raw columns into the public schema.

### Archive contents and contract

`manifest.json` fields:

- `format`, `schemaVersion`, `exportId` (opaque archive identifier), `generatedAt` (UTC archive-generation timestamp fixed for this attempt), `snapshotAt` (successful snapshot timestamp). Actual completion is the job's separate `readyAt`; do not regenerate archive timestamps when replaying a part.
- `dataFile: "data.json"`, `journalFile: "journal.md"`, `mediaDirectory: "media/"`.
- Counts per public collection and media file/byte totals; state explicitly that only saved history is included.
- `consistency: "revision-verified-snapshot"` and format-level notes on legacy originals. Never expose the internal revision counter, database user ID, object keys, auth/provider identifiers, or job diagnostics.

`data.json` carries the same format/version and `snapshotAt`. Its stable top-level members are `profile`, `settings`, `metadata`, `journalEntries`, `habits`, `story`, and `media`. Define strict versioned Zod DTOs and explicit mapping functions; do not use `select *` row spreading, `getTableColumns`, or the entire current preferences object as the contract.

| Public domain | Fields/semantics to preserve |
| --- | --- |
| `profile` | User-controlled display name; Story birth date and configured life-expectancy years. Exclude login email/provider profile blob and auth IDs; the archive does not need account credentials/identity plumbing |
| `settings` | Explicitly selected user choices: theme, fonts, neutral palette, week start, Story timezone; journal layout/list/calendar/mobile sort and display choices; habit display choices; Story description/stats choices. Preserve configured values rather than generating fresh current-month defaults. Exclude browsing month/year, per-session disclosure, onboarding/dismissal flags, demo version, caches, permission/device state, and redundant legacy aliases |
| `metadata` | Journal status groups/options, journal tags, Story categories: stable IDs, names/labels, semantic colors, ordering and enabled/disabled state. Preserve definitions referenced by historical content even when disabled |
| `journalEntries` | Stable ID derived from date within this archive (e.g. `day:YYYY-MM-DD`), literal local `date`, `summary`, `journalText`, color, structured status selections, tag IDs, legacy completed habit IDs where stored, ordered media IDs, content creation/update timestamps |
| `habits` | ID, title, description, start/end/completed/archived dates, missed-entry behavior, order, current configuration reference, full configuration history, and all recorded entries. Map config semantics explicitly: effective date, tracking mode/direction, boolean count/once-per-day/interval/unit, measurement category/unit/time format/goals/parts/cadence/count labels. Entries preserve date, numeric/count/parts values, note, ID, timestamps. Missing log, explicit zero and unsuccessful completion are distinct. Do not recompute historical outcomes using only today's config |
| `story` | `phases`, `events`, `plans`. Preserve IDs, titles/descriptions, colors/categories, event-phase relations, ordering where meaningful, dates with exact precision and approximation flags, open-ended/null dates, and plan status/target date. Preserve legacy category fallback where needed to interpret old content. Do not turn year-only dates into claims of exact dates |
| `settings.reminders` | User-configured reminder account settings and schedules, timezone/quiet hours, schedule type/time/weekdays and referenced habit IDs, enabled/requested state. Exclude push tokens, delivery outbox/history, derived next-due/lease/provider fields. Explain entitlement-paused configuration without losing the saved intention |
| `media` | Media ID, `path`, original filename when known, MIME type, exact bytes, kind, available dimensions/duration, stored creation timestamp, and ordered links `{kind, id, order}` to journal entries/events/phases. Include captured timestamp only if actually known; never invent it from upload time. Add `originalFidelity: "source-preserved" | "legacy-stored"`; historical rows default to the latter, not an unsupported claim that source bytes survived |

Use product entity IDs as opaque references, not access credentials. Export paths are ASCII-safe `media/<opaque-safe-export-media-id>.<mime-derived-extension>`; map unsafe historical IDs deterministically, never interpolate them as paths. Store user filenames only as JSON values. One physical original per distinct media entity even if referenced more than once; every reference resolves inside the archive. No thumbnail URLs, API URLs, SQL JSON strings, paths under `users/`, billing IDs, analytics IDs, extraction source/digest, receipts, or secrets.

JSON preserves exact saved Unicode/text values. Decode persisted JSON into structured DTO fields; do not silently replace corrupt saved metadata with empty defaults. Report a safe export failure for unrepresentable corruption and preserve the underlying data. Unknown *unreferenced* internal fields are simply not exported. Historical metadata references whose labels no longer exist retain their IDs with a documented unresolved-reference marker, rather than dropping content.

Document version rules: v1 meaning is frozen; optional additive fields may be ignored by future readers; breaking meaning/shape requires a new schema version and mapper. Do not make the existing bounded `appDataSchema` (1,000 days/200 habits) the export schema. No re-import feature is required, but fixtures must be sufficient for a future importer to reconstruct relationships/history without consulting live APIs.

### Markdown

Generate `journal.md` from the staged DTOs in ascending local-date order. Use ISO date headings; include summary and full journal text, readable status/tag labels, and relative links to that day's exported originals. Include media-only and metadata-only saved days. Do not collapse empty text and absent fields in JSON. Preserve line breaks and Unicode; escape generated labels/links and inertly render raw HTML so opening Markdown does not create active content. Do not fetch remote URLs embedded in prose. My Story/habits remain fully available in JSON; no second human-readable report is required.

## 2. Snapshot and resumable export execution

### State and API

Add durable export jobs and bounded child/checkpoint records with indexed ownership, due time, state, generation/lease, attempts, and expiry. Public states: `queued`, `preparing`, `ready`, `failed`, `expired`. Internal phases distinguish snapshot, archive assembly, finalization, cleanup. Persist staging object keys only server-side.

- `POST /api/account/exports`: authenticated, demo rejected, no entitlement dependency. Require a request idempotency key. Atomically return the existing active job on duplicate/concurrent requests; at most one queued/preparing export per account.
- `GET /api/account/exports`: latest status/available archive, safe progress (completed files/bytes when known), timestamps and retryability. No content, object paths, or provider errors.
- `GET /api/account/exports/[id]/download`: owner-only streaming download; details below.
- `POST /api/account/exports/[id]/retry`: only eligible failed jobs; safely create a new generation after scheduling old scratch cleanup. Never splice attempts together.
- Retain at most one READY archive. A new export can prepare while the previous archive remains downloadable; expire the previous one only after replacement is successfully READY. Normal fresh requests limited to one per account per 24 hours; operational retries after failure are allowed with backoff. Return `Retry-After`/a useful next-allowed time, not a paywall.
- Preserve the old `/api/account/export` JSON contract for already shipped clients, label it legacy in documentation, and put it behind the new account-status guard. No new UI calls it. Preserve `/api/app-data` import/export semantics and its existing consumers separately.

### Snapshot consistency without a long write lock

Use an account-level monotonic **export content revision**, separate from `storyMutationVersions`. SQL triggers increment it for inserts/updates/deletes of export-owned source data, including preference metadata and reminder configuration. Ignore operational reminder due/lease changes, billing refreshes and other non-export fields, so scheduled work does not invalidate snapshots continuously. Cover imports, legacy endpoints, Guided Setup commit, media links and direct repository writes; API-only version increments are insufficient.

1. Claim job with a unique lease token and generation. Read starting revision and active-account status.
2. Stage deterministic, bounded DTO pages into private scratch objects. Use stable keyset pagination (including composite keys), byte bounds as well as row bounds, and explicit mapped fields. Do not hold full history/config/entry arrays in memory.
3. Persist original-object metadata and acquire export pins with the same ownership/lifecycle checks used by media cleanup. Pins prevent physical deletion of those originals, not user edits or logical unlinking.
4. Re-read revision and account state and atomically accept the snapshot only if unchanged and the lease/generation is current. Revision change means discard this generation's staged snapshot/pins and retry. Three capture attempts per user request; then fail with `account_changed` and “Your data changed while the export was being prepared. Try again when you have finished editing.” Never publish a mixed snapshot.
5. Once accepted, generation reads only staged DTOs and the pinned immutable originals. Later edits do not modify the archive. Show snapshot time in the UI.

Pin acquisition and physical-delete claiming must exclude one another atomically. A read-then-delete check in `removeOwnedMediaBlob` is not sufficient. A media object already claimed for deletion cannot be newly pinned/linked. Expired pins from failed jobs are released by durable cleanup. After ZIP completion or definitive failure, pins release; pending-deletion bytes remain charged until their actual objects disappear. Account deletion supersedes every export pin and cancels export work.

If a snapshotted original is absent or its known size/identity changes, fail with a safe `media_unavailable` code. Do not mark an incomplete ZIP READY, silently omit a file, substitute a preview, or delete the inconsistent record. Provide retry plus a support reference (opaque job ID).

### ZIP and bounded work

Use ZIP **STORE** entries (no recompression), UTF-8 names, CRC-32 validation and ZIP64 offsets/counts. Images/video are already compressed; reliability/resumption matters more than compressing journal JSON. No optional SHA-256 in v1. A CRC is archive integrity checking, not a cryptographic authenticity promise.

The ZIP emitter must resume from durable checkpoints, including entry index, source offset, running CRC, output offset, multipart number/ETags, and central-directory metadata. Keep central-directory records paginated too. Use a proven library for supported CRC/ZIP operations where practical; do not assume a library's live stream can be restored after a Worker restart. If a small STORE/ZIP64 framing adapter is necessary for checkpointing, isolate it with independent ZIP-reader tests; no custom compression or broad archive library.

Use R2 multipart upload with fixed-sized parts (16 MiB default; final part may be shorter), filling across ZIP entry boundaries. Save pre-part and post-part checkpoints. A crash after part upload but before checkpoint can safely regenerate and overwrite the same part number from the last committed checkpoint; never advance merely because an upload was attempted. A lost completion response is reconciled by HEAD against the attempt-specific final key/metadata/expected size before repeating completion. Lease/generation CAS fences all commits. Stale workers must never write different bytes into a successor attempt: use distinct multipart uploads/keys per generation, and regenerate identical bytes when replaying a checkpoint within one generation.

Keep database checkpoints small: stage DTO page bytes in R2, and store entry/part records as bounded rows rather than one growing JSON column. Use deterministic attempt/page object keys so a crash between object creation and checkpoint persistence remains discoverable. Source-object identity, selected file order, timestamps and ZIP framing must be fixed for the attempt; retry cannot accidentally produce different bytes for a committed prefix.

Calculate expected archive length/part count from the accepted snapshot, including headers and central directory, before assembly. Respect R2's 10,000-part ceiling. Select a larger **streamed** fixed part size when necessary; keep read/working buffers bounded independently of part size. Do not cap exports at the Free/Pro quota or at 4 GiB. A platform-limit failure must be explicit before assembly, never truncate an export.

All storage reads use streaming or bounded ranges. `readMediaBlob()` currently materializes the full object and cannot be used for multi-file archive generation. Extend the storage adapter with bounded streaming/range/multipart/HEAD/list/abort/delete operations for deployed native R2 and local-development remote R2. Request-path exports must not fall back to whole-object reads. Keep credentials server-only; never derive bucket/environment from client input.

Each scheduled run processes a bounded page/part batch, checkpoints and yields before its CPU/wall/subrequest budget; resume on later ticks. Rotate due work fairly across accounts, prioritize deletion/cleanup, and do not starve existing reminders/billing. Preserve independent failure isolation in the scheduler. No browser polling is required to advance jobs. Read runtime limits from the cited docs; do not assume an ordinary request's `waitUntil` is a durable queue.

Transient storage/provider failures retry with exponential backoff and jitter (base one minute, cap one hour), with persisted attempt count and sanitized codes. Export attempts that make no progress for 24 hours fail and release/schedule scratch cleanup. Repeated terminal failures must be visible, not remain “preparing” forever. Cleanup continues even after a user-visible failure.

### Download and expiry

Authenticate using existing cookie/Bearer semantics plus the account guard; confirm READY, owner, generation, and `now < expiresAt`. Return indistinguishable 404 for another user's job, 410 for the owner's expired archive, and a useful not-ready response for their active job. Do not expose existence via HEAD/range handling before authorization.

Return `Content-Disposition: attachment`, correct ZIP MIME/length, `Cache-Control: private, no-store`, `Vary: Cookie, Authorization`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`. Support single HTTP byte ranges and authenticated HEAD for browser retry/resume; reject invalid/multiple ranges consistently. Bound range response memory. Never serve archives through public `hub:blob` routes or cache them at the CDN.

An already-running transfer cannot recall bytes delivered before deletion. To bound continuing access, recheck account/job state and expiry between streamed chunks (at most 8 MiB or five seconds of transfer between checks), cancel storage reads when unauthorized or disconnected, and reject all subsequent requests immediately. The UI/privacy copy must not promise remote erasure of files the user already downloaded.

Use dedicated private prefixes for exports/scratch, separate from `users/<id>/media/`. Scratch expiration is based on job progress with an absolute seven-day ceiling; failed/canceled scratch cleanup is due immediately. READY expiration is seven days after `readyAt`. Background deletion is the primary cleanup; R2 lifecycle rules are a safety net with documented prefix/timing so they cannot remove a valid new READY archive early. Include orphaned export objects and multipart attempts in cleanup, not just jobs with successful database commits.

## 3. Permanent account deletion

### Account gate and mutation fence

Add durable account lifecycle state: `active` or `deleting` while work is pending. Existing legitimate users are initialized lazily after a server-verified Supabase `getUser`, not from arbitrary JWT claims or a billing webhook. A missing row is **not** unconditional permission to recreate an account; verify the auth user before initializing. Once auth deletion is confirmed, removing the final lifecycle tombstone is safe only when all other deletion work/in-flight fences are settled; stale sessions cannot bootstrap without a real auth user.

Check lifecycle on every protected API authorization path, including existing exports/media reads, phone-upload signed capabilities, internal jobs acting for a user, push registration, preference upserts, import, and billing refresh/customer creation. Do not cache active status across requests in a way that delays deletion revocation. Fail closed for these operations when lifecycle cannot be checked.

Use DB mutation guards for user-content/attachment/settings writes after deletion acceptance. Checking only at the start of a request races an already-running writer. Reject late extraction results, reminder enqueue/dispatch, export publication, billing projections and upload finalization for inactive accounts at their commit boundary. Deletion's own child-first DELETE/cleanup operations must remain possible; do not create guards that prevent the purge itself. Ensure triggers do not recreate deleted revision/state rows during purge.

For storage requests already in flight, retain sufficient durable upload/operation identity to drain/abort them and sweep their exact owned namespace after they settle. Do not declare deletion complete after one empty listing while an earlier authorized multipart completion can still create an object. Bound producer lifetimes, fence completions, and perform a final repeat sweep after the latest possible accepted producer has quiesced. A stale worker cannot recreate content after final verification.

### Verification and confirmation

Add start/verify endpoints under `/api/account/deletion/` and a final `POST /api/account/deletion`.

- Start requires a real active authenticated user. Resolve their current confirmed email with Supabase server verification; do not accept an email or user ID to delete from the request body.
- Send a Supabase email OTP with `shouldCreateUser: false` through an isolated server auth client. Use the existing mail/auth provider; do not add another email vendor or invent a homegrown OTP sender. Start records an opaque challenge bound to user, current verified email, and current session. Provider sending failure leaves no usable verified challenge.
- Rate-limit start/resend to one per minute and five per hour per user; enforce a ten-minute challenge lifetime and at most five verify attempts. Persist limits atomically; retain provider rate limits too. Resend invalidates the prior challenge. No OTPs, raw tokens, or email addresses in logs.
- Verify OTP server-side using `verifyOtp`; returned Supabase user must match the authenticated challenge user and unchanged confirmed email. Keep this isolated from the app client session; do not return/store newly issued OTP session credentials. Revoke the verification-only session where supported.
- Verification creates a cryptographically random one-use, five-minute deletion proof, bound to the initiating user/session/challenge. Store only its hash; never persist raw session tokens to bind a challenge. Final POST requires it, an idempotency key, and `confirmation: "DELETE"`. Consume proof and durably mark the account deleting/enqueue work in one atomic batch. Text confirmation alone is never sufficient.
- Repeated final POST/lost response returns the same accepted result without creating a second purge; use a narrow authenticated receipt lookup for this case, not an exception that reopens normal account APIs. No GET performs deletion. Apply existing native CORS plus CSRF/origin defenses to cookie-authenticated mutations; challenge/proof is not a substitute for ownership.
- Unverified/missing email or unavailable Supabase mail gives an actionable blocked verification state. Do not fall back to an unchecked checkbox. This must be covered by the human release qualification for password and Google accounts.

Before verification, explain exactly what is deleted, that it cannot be undone, and that existing exports also disappear. Offer “Export my data” and “Continue to delete”. If an export is preparing, recommend waiting; still allow explicit deletion, which cancels it. If READY, say “Download and check your export before deleting”; do not claim a download is safely saved based solely on a click.

Show every known subscription source using `useBilling` management behavior and explicit acknowledgement that deleting the account does not automatically cancel subscriptions or issue refunds. If billing is unavailable, show general Apple/Google/Paddle guidance and the uncertainty; do not block deletion behind a billing outage or require purchase/Pro. No automatic cross-store cancellation. Provide management paths before identity deletion removes access to the app's billing screen.

After durable acceptance, clear current-device private account state and sign out. Show “Account access removed. Your data deletion is processing.” Never say storage deletion is complete while R2/provider cleanup is pending. UI may offer the opaque deletion reference for support. No unauthenticated endpoint exposes status/content by guessable user ID; a generic accepted confirmation needs no long-lived bearer receipt.

### Purge sequence and completeness

The deletion job stores explicit phase/checkpoint state and independent subtask results. Retry safe work until verified; external outages do not stop deletion of reachable app content. Mark failures `retrying` or `needs_attention`, with a safe code and operator retry path. Never restore active access on a cleanup failure.

1. **At acceptance:** persist the deletion job/account gate, revoke export availability and upload-session authorization, fence jobs, disable reminder/push delivery and discard queued billing analytics. Capture minimal external customer IDs and storage work references before removing their owner rows.
2. **Auth revocation:** use server-only Supabase admin hard deletion (not soft delete). Run promptly; success/already-absent are idempotent. If provider is down, the D1 gate still denies access. Do not wait for media purge before trying to remove identity. Track provider errors without leaking credentials.
3. **Storage:** cancel exports and all multipart uploads/reservations, release their pins, delete archive/scratch keys and **all** media roles. Use both ledger references and paginated exact-user-prefix reconciliation for legacy/untracked objects. Never scan-delete another account or the whole bucket. Preserve work records until R2 success/verified absence. Do not rely solely on DB cascade to remove blobs. Account deletion may remove the consenting user's legacy orphans; ordinary background media cleanup must still preserve unexplained legacy objects for operator review.
4. **Product database:** delete media links/drafts, habit entries/configs/legacy day-habit links, Story events/phases/plans in FK-safe order, journal days, preference/profile state, ingestion sources/proposals/attempts/receipts/digests, mutation revisions, resurfacing caches/history/seen rows, reminders/settings/outbox, and push tokens. Include search-index cleanup via the existing FTS deletion triggers; verify no user text remains searchable. Preserve other users, global plan/runtime settings, migration state, and shared operational config.
5. **Billing:** remove the user's customer mapping, entitlements/access projection, acquisition offers and analytics outbox. Scrub/delete webhook inbox associations and nested related-user metadata for this user without losing other live accounts' events. Unknown/deleted identities in future callbacks never bootstrap customers, entitlements or personal data; do not retain new personal webhook payloads for an unmapped account just to diagnose deletion. Discard stale already-leased callbacks at commit.
6. **RevenueCat:** queue deletion of the exact verified mapped customer using the existing server credentials/environment. Already absent is success; retry failures separately. Do not delete a profile aliased to another active account: flag that rare conflict for restricted operator resolution while continuing local purge. Never imply this cancels Apple/Google/Paddle subscriptions. Payment-system financial records remain at their responsible providers under the approved external policy, not copied into a new local archive.
7. **Verification:** confirm no remaining user content/index references, R2 objects or active multipart/producer work, available exports, tokens, app billing associations, auth identity, or unresolved required provider-deletion task. Only then mark the job complete. Remove sensitive checkpoints and user linkage after the required late-work/auth checks; do not retain journal/media/provider payloads as an audit trail. Unresolved jobs keep only what retries need and trigger operator attention; they cannot be age-expired into false success.

Deletion should remain possible for over-quota users, corrupt preferences, billing outages and legacy unknown media sizes. Do not load/validate the entire user export schema to delete them. Providers/storage missing or down are explicit pending tasks, not excuses to leave all product data intact.

### Client and capabilities

Extend cleanup through the existing account-state owners: clear the deleted user's local/session journal snapshots, editor drafts, cached Story/habit/preference data, Guided Setup local material, native secure auth state, pending uploads, cached private share files owned by the app, and push registration state. Scope removal to that user/app-owned files. Do not erase another account's cache or exports the user intentionally saved to Documents/Files.

Invalidate current-process requests/listeners so late responses cannot repopulate caches or write drafts after deletion. On another device, the next authenticated failure for a deleting/deleted account clears its private session state; an offline device cannot be remotely erased until it reconnects, and must never later upload its stale data into a new account. Ordinary sign-out behavior need not change beyond reusable cleanup extraction.

Signed phone-upload tokens currently bypass the normal auth session. Their validation must consult account lifecycle on **every** read/reservation/upload/complete/attach/delete capability endpoint. Remove the production fallback signing secret in `mediaUploadSession.ts`; missing secret must disable capability issuance/validation safely. Preserve normal demo read-only behavior, but demo cannot request exports, verify deletion, or initialize lifecycle records.

## 4. Focused media lifecycle corrections

1. **Source/display ownership:** add nullable display-object metadata for media needing a browser-compatible full display file. Existing records continue using their current original as display; no bulk re-encode. New JPEG/PNG/WebP/video retain current originals unchanged. New HEIC/HEIF stores picker bytes as original, a JPEG for full display, and a thumbnail. Accept source HEIC/HEIF only in original-role validation, not indiscriminately as previews. Preserve the current 8 MiB image-source, 150 MiB video and 2 MiB thumbnail limits; full display JPEG must respect the existing 8 MiB image bound. Fail with a useful message before allocation if a prepared role exceeds its bound.
2. **Avoid display regressions:** separate authenticated original download from display URL resolution. Audit journal, Story, resurfacing, slideshow and phone-upload views; browsers that cannot decode HEIC must receive the display JPEG, while downloads/export receive HEIC. Keep original/display/thumbnail dimensions and MIME types accurate. OS-side source conversion outside the app is not reversible and must not be mislabeled.
3. **Account for every role:** extend T0029's reservation allowed paths, ledger role constraints, attachment validation, cleanup and migration/backfill mapping for the optional display role. Charge actual source + display + thumbnail bytes once, including pending cleanup; exports/scratch remain a separate system expense. A new role cannot bypass quotas, become free bytes, or make unchanged legacy two-role rows invalid. Do not deploy an accounting change that double-charges an original also used as its display.
4. **Validation:** enforce ownership and media-ID/role paths server-side; reject traversal, encoded separators, double-decoding ambiguity, forged MIME/size, role swaps and attachment to another user's entities. Validate declared formats against bounded file-header/container evidence for the already supported formats (including HEIF brands), not merely client extensions or R2's supplied content type. Reject inconsistent files and queue cleanup. Do not decode/transcode full images/videos on the Worker. Existing browser decoding remains a usability check, not authorization. Serve untrusted originals with safe MIME/disposition/nosniff behavior.
5. **Immutability and shared references:** an attached role cannot be overwritten with new bytes under the same identity. A replacement gets a new media allocation. Enforce no physical deletion while live journal/event/phase/draft references or valid export pins exist. Make the shared `removeOwnedMediaBlob` boundary authoritative for every path; its current ownership-prefix check followed by unconditional `blob.delete` is insufficient for export pin races.
6. **Partial failure:** storage success + attachment failure, lost completion response, canceled batches, expired phone tokens, stale draft cleanup and last-reference deletion use durable, idempotent accounting/cleanup. Do not free charged bytes on a failed delete. Missing-object HEAD/DELETE is confirmed absence; network/permission errors are not. Keep metadata needed to diagnose a missing original; don't silently manufacture a thumbnail substitute.
7. **Privacy:** retain new original bytes privately even if they contain EXIF/GPS; do not extract new GPS fields or publish metadata to telemetry. Continue sanitized display derivatives and never synthesize missing EXIF for legacy media. Product copy says original downloads can contain metadata present in the uploaded file. No promise that historical uploads retain metadata the old pipeline already removed.

No unrelated Guided Setup changes: only its deletion fencing, temporary-data purge and existing media ownership integration are in scope.

## 5. UI, routing and security presentation

Use `DESIGN.md`, `DESIGN_WEB.md` (settings/form/auth patterns) and `DESIGN_MOBILE.md` (settings rows, confirmation, fullscreen flow, responsive resilience). There is no new mockup/HTML directive; existing settings are the visual reference. Do not perform a restyle.

Provide one durable `/app/settings/data` page for “Your data and account”, usable on web and mobile. Web Options → Account links there; mobile Settings includes the same destination. Reuse shared account-data components rather than a second implementation inside Plan & Usage. Preserve the existing shell/runtime selection; this route must render on web as well as inside the mobile settings shell. Add route validation/title/navigation entries and update `STRUCTURE.md` for the new account boundary.

Place export above a visually separated “Delete account” section. Explain ZIP contents, saved-history scope, original fidelity limits, snapshot time and seven-day expiry. Use honest queued/preparing/ready/failed/expired states; show file/byte progress only when actually measured. Closing settings or backgrounding native does not cancel generation. Poll only while needed/visible, stop timers on unmount, refresh on resume and use bounded backoff. Preserve SSR-safe initial loading through `useFetch`/`useAsyncData`; actions use `useAppApi`.

Web Download navigates to the authenticated attachment endpoint instead of `$fetch(..., responseType: 'blob')`. Native “Download on web” opens only the configured canonical web origin and `/app/settings/data`, without session tokens, email, object keys, or deletion proofs in the URL. Reuse safe login return routing. Returning from browser refreshes native status; a canceled browser launch is recoverable. Do not silently call an in-app WebView's base64 download helper.

Deletion explanation/OTP/confirmation is a focused flow with accessible labels, input errors, pending states, keyboard focus, safe-area/Back handling, and explicit final “Permanently delete account” action. Long emails/statuses/warnings wrap; no fixed-height clipping or tiny explanatory text. Prevent duplicate final submission while pending; network ambiguity reconciles by idempotency key. Cancel before acceptance leaves everything intact. Do not use a cosmetic timer as a security control.

Keep export data, filenames, journal text, metadata, OTP/proofs, signed phone tokens and raw provider errors out of all telemetry. Scrub URLs for token-bearing existing phone routes and new account endpoints where needed; no sensitive request/response bodies or tracing attachments. Return sanitized error codes and opaque operation references. No caching of account-data API responses. Logging historical provider erasure is deferred; preventing new leakage is not.

## 6. Migration, rollout and operator recovery

- Add migration(s) after current history, without editing already-deployed migrations. Add job/lifecycle/revision/pin/challenge state, necessary indexes/guards, and optional media-display fields/ledger role support. Preserve legacy media rows with `legacy-stored` fidelity; do not infer the original source MIME from a misleading old filename.
- Initialize revisions/lifecycle safely for active existing accounts, including an account with only preferences or only historical data. Never create app accounts from an unauthenticated ID or webhook. Rolling deployment must not briefly admit unfenced writes from an older Worker after deletion is enabled; document the deploy order and enable deletion only after all production entry points run the guard-aware version.
- Add explicit server feature switches for enabling new export requests and deletion acceptance, default off until integration qualification. Status, existing downloads within policy and already-accepted cleanup must keep working when new acceptance is disabled. Missing admin/mail/storage capabilities fail before promising acceptance; transient loss after acceptance is handled by retries.
- Extend existing scheduler registration cleanly (rename the misleading ingestion-only plugin if appropriate), with fair budgets and no duplicate registration. No live production deletion, migration/backfill, or provider modification as part of implementing this ticket.
- Add `docs/account-data-operations.md`: configure switches/secrets, apply migrations, storage lifecycle, manually invoke bounded processors against staging, inspect safe job progress/counts, retry a specific failed job, reconcile abandoned multipart work, identify storage/provider errors, and verify completion without printing personal content.
- Restricted operator diagnostics expose only opaque job IDs, phase, counts, sanitized codes and due/attempt timing. No public admin page. Use the existing internal-auth pattern; retries are scoped to a validated exact job, never an arbitrary user prefix from request input.
- Document backup restore behavior: restore procedures must preserve/reapply accepted deletion intents before serving restored data. A backup must not resurrect an erased account or make expired exports available. No new backup platform is required here.

## 7. Minimal critical verification

Add one focused account-data test entry point using the existing esbuild/Node test style. Use real migrated SQLite/D1-compatible batches/triggers for ownership/fencing, controlled time, and fault-injectable R2/Supabase/RevenueCat adapters. Do not rely exclusively on mocked repository success. No broad UI test suite is required.

1. **Canonical completeness fixture:** two users; multiple pages; Unicode/Markdown/HTML-like text; zero/null/unlogged habits and config history; partial/approximate/open Story dates; plans/categories/disabled metadata; reminders; shared media and legacy media. Assert exact public schema/relations/counts, forbidden field absence, chronological Markdown, bytes of originals, and that changing an internal column does not silently alter v1. Include empty account and media-only day. Inventory test catches an unclassified user-owned table.
2. **Actual ZIP reader:** open a produced ZIP with an independent reader, check CRC and byte equality, nested JSON integrity and all relative paths. Exercise boundaries between parts/entries/central-directory records and ZIP64 offsets over 4 GiB using generated streaming data or a sparse file; include ZIP64 entry-count encoding. Measure/assert bounded reads and resumable cursors rather than allocating a huge test buffer.
3. **Snapshot and worker races:** edits during pagination, metadata/reminder config changes, capture retries exhausted, duplicate request/claim, stale lease, crash before/after part checkpoint, lost R2 completion response, missing original, delete vs pin, and account deletion during each export phase. Prove no mixed snapshot, corrupt READY result, conflicting part overwrite, permanent pin, or orphan without cleanup tracking. Restart from persisted state in a fresh worker instance.
4. **Download security:** other user, unauthenticated/demo, expired/not-ready, cookie and Bearer, valid/invalid ranges/HEAD, storage failure and disconnect. Delete while streaming; no subsequent range/download access and the stream closes at the defined check bound. Verify no archive/object key/token appears in telemetry/headers other than intended safe attachment metadata.
5. **Deletion end-to-end:** fill every inventory owner for two users, including FTS, temporary drafts, media roles, orphan objects, reservations, exports and provider mappings. Confirm only the selected user is purged. Exercise OTP wrong/expired/replayed/user-swapped/session-swapped, unverified email, concurrent final POST, lost acceptance response, auth/R2/RevenueCat outage, already-absent objects/providers, stale JWT, signed phone token, in-flight import/upload/extraction/export/reminder/webhook, and re-signup with a new auth ID. Prove no recreation, false completion, cross-user purge, or stuck job hidden as success.
6. **Media regression:** new HEIC source bytes preserved and display still JPEG; existing two-role images/videos unchanged; malicious MIME/path/role rejected; optional display bytes reserved/charged once; failed upload/delete retry; shared reference and export pin safety; account purge aborts/drains producer work. Run existing billing and Guided Setup focused tests because their guards/cleanup contracts are affected.
7. **Small client checks:** API-state/composable tests for duplicate actions, network ambiguity, account switch/late response, private-cache purge, native browser handoff, export failure recovery and disabled-demo behavior. Human checks below cover actual browsers/devices instead of adding a broad end-to-end automation project.

## 8. Acceptance criteria — code complete

- [ ] Public v1 schema, mapping documentation, fixtures and checked ownership inventory cover every saved product domain without table-shaped leakage or missing relationships.
- [ ] Saved history plus exact available original bytes exports as a valid self-contained ZIP with `manifest.json`, `data.json`, `journal.md` and media; no preview substitution or false “source-preserved” claim for legacy files.
- [ ] Export is asynchronous, consistent, bounded in memory, restartable from durable checkpoints and functional beyond 4 GiB; archive/part/entry limits are handled honestly.
- [ ] Duplicate jobs, stale workers, concurrent edits and missing objects cannot produce incomplete/mixed READY results. Expired/failed generation work and pins are reclaimed.
- [ ] Private authenticated download supports resume and expiry, rejects cross-account access, and revokes access on deletion; no public/permanent archive URLs.
- [ ] Both native platforms offer in-app status and an explicit authenticated browser download path without buffering ZIPs. Web and mobile account-data settings use existing design owners.
- [ ] Verified explicit deletion immediately disables access and durably tracks all purge work. Free/over-quota/billing-outage users retain this ability.
- [ ] Successful purge removes the selected user's app content, index access, temporary state, all owned object roles/exports/multipart work, app billing associations, auth identity and required RevenueCat profile, with no damage to another user or global config.
- [ ] Failures remain retryable/visible, including external provider failures. Already-issued tokens and late producers/callbacks cannot repopulate data. No unbounded permanent personal deletion audit record is added.
- [ ] New HEIC/HEIF originals survive ingestion and export without breaking viewing, quotas, existing media, deletion or metadata privacy.
- [ ] Current-device private state is cleared on deletion; other devices are denied on reconnect. User-saved external downloads are not claimed to be erasable.
- [ ] Focused tests above pass. Format/operations docs, privacy summary, rollout gates, external-policy limitations and deferred follow-ups are accurate.

Code completion does not mean production deletion was exercised or external retention policy approved. Report the remaining human release prerequisites explicitly; do not leave required repository implementation as an unspecified future task.

## 9. Human user — integrations and minimal release testing

Before enabling export/deletion in production:

1. Supply server-only Supabase admin credentials and verify hard deletion; configure the existing Supabase mail sender/template to include an email OTP (`{{ .Token }}`) without breaking existing login/confirmation links. Qualify password and Google accounts, delivery rate limits, and unchanged-email verification. No secret in public Nuxt runtime config.
2. Confirm private R2 access for every media/export prefix: no public bucket domain or unguarded blob route. Configure a safety-net lifecycle for export scratch/final objects with a margin beyond the app's seven-day READY expiry and abort abandoned multipart uploads. Verify deployed cron triggers and realistic Worker limits; apply staging/production configuration separately.
3. Supply/verify RevenueCat customer-deletion permissions and project/environment mapping. Approve and publish actual payment/provider record retention and backup expiration periods. Confirm procedures for pending subscriptions, aliased customer exceptions and restoring backups without resurrecting deletions. These are release prerequisites, not invented legal periods in source code.
4. Acknowledge the observability follow-up: historical PostHog/Sentry subject erasure and retention automation are deferred. The privacy page must state the actual scope; do not market universal third-party erasure until implemented/qualified. Existing pending local analytics are removed now.
5. In staging with disposable accounts: make one mixed export, save/unzip it, read the Markdown and open an original photo/video/HEIC; resume a sufficiently large download; confirm web and iOS/Android browser handoff. Start export, leave the app, and confirm completion without the app running.
6. Delete one disposable account after saving its export; check second-device access, an old phone-upload URL and old export access fail. Inspect safe job diagnostics for verified completion and test one injected storage/provider failure plus retry. Verify an unrelated account is intact and the subscription warning/management paths are correct. Never use a real paid/personal account for destructive qualification.

Deferred follow-ons: v1 re-import, dedicated habit CSV, native background download integration if demand warrants it, export-ready notifications, historical observability erasure, and compression/incremental archives only after measured need. No promise to recover originals already transformed by the legacy pipeline.

## Reference constraints checked during planning

- Workers have finite memory and scheduled invocation limits; resumable jobs must yield within the deployed plan's limits: [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
- R2 multipart minimum part sizing, equal non-final parts and part-count limits constrain assembly: [R2 object uploads](https://developers.cloudflare.com/r2/objects/upload-objects/) and [R2 multipart API](https://developers.cloudflare.com/r2/api/workers/workers-multipart-usage/).
- Supabase deletion does not immediately invalidate every issued JWT, which is why the application gate/bootstrap rule is required: [Supabase user management](https://supabase.com/docs/guides/auth/managing-user-data).
- OTP behavior depends on the email template and provider verification: [Supabase signInWithOtp](https://supabase.com/docs/reference/javascript/auth-signinwithotp) and [email templates](https://supabase.com/docs/guides/auth/auth-email-templates).
- Customer deletion and subscription cancellation are separate: [RevenueCat customer deletion API](https://www.revenuecat.com/docs/api-v1/customers) and [subscription management](https://www.revenuecat.com/docs/subscription-guidance/managing-subscriptions).
