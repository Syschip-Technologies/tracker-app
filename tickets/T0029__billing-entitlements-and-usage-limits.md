# T0029 - Billing, entitlements, and usage limits

Status: Open — local implementation complete through [Part 2](T0029_part2__billing-completion-corrections.md); real-provider integration and release qualification remain outstanding. [T0034](T0034__billing-provider-activation-and-release-qualification.md) owns the remaining activation work and closure evidence. Recheck migration/backfill state before executing the historical runbook below.
Type: ui+api
Planning baseline: root after merge 3337b4efb; inspected 2026-09-07.


## Status

_As of 2026-10-11._
- **Outcome so far:** Local billing implementation is complete: RevenueCat identity/entitlement projection, fenced webhooks and reconciliation, atomic habit/Story/storage limits, media reservations, reminder scheduler, native Firebase messaging, and runbook (section 16). Part 2 closed the review gaps. No channel is activated or production-ready.
- **Verified evidence:** 10 of 12 acceptance boxes checked. Commits `agent:w6-T0029 ...` merged to dev via PR #49 and PR #51 (`c842b6847`, an ancestor of dev, not of main). Ticket records `pnpm test:billing` 42/42 and `pnpm test:life-setup` 55/55; Slot w6 is still on agent/T0029 at `01a26ad96`.
- **Remaining:** Unchecked: (1) real purchase/restore/manage per channel with cross-platform Pro, (2) reminders on physical devices (iOS/Android background delivery, deep links). Also: migration/backfill state must be rechecked before using the historical runbook; build/typecheck/lint were deferred in the ticket.
- **Superseded on 2026-10-12:**
  - Web moves from Paddle to Cashfree + RevenueCat External Purchases ([T0041](archive/T0041__cashfree-web-billing-and-revenuecat-bridge.md)).
  - Prices are $7.99/$49.99 USD and ₹299/₹1,999 INR.
  - There are **no trials at launch**.
  - Paddle and trial details below are historical.
- **Decisions needed from the human:** confirm T0029 stays open until T0034 supplies evidence. Provide store and Firebase/APNs access.

## User Summary

Deliver Free and Pro across web, iOS, and Android. Paddle handles web billing; Apple and Google handle native purchases; RevenueCat normalizes all purchases into the same `pro` entitlement for the same All My Days account. Annual is the default paid option. Viewing, editing, deleting, and exporting existing personal history never require an active subscription.

Commercial decisions retained: Free $0; Pro $7.99/month or $49.99/year in the USD base market; Free limits of 3 active habits, 8 combined memories/phases, and 250 MB media; Pro includes 20 GB and removes ordinary personal-use habit/story limits. Text journaling and the existing resurfacing experience remain free. No additional paid tiers, storage add-ons, or lifetime plan.

2026-10-02 scope update: Pro storage increased from 10 GB to 20 GB by explicit user direction; Free and other allowances remain unchanged. See [storage policy and rollout](../docs/billing-storage-policy.md).

Resolved details:

- Web/Android trials are 30 days. iOS uses Apple's supported one-calendar-month introductory trial, which can be 28-31 days. Display the actual platform offer rather than promising exactly 30 days on iOS.
- Trials require a payment method/store purchase confirmation and renew into the selected plan unless cancelled. Returning customers see the actual offer for which they are eligible, not a universal trial promise.
- Downgrade preserves existing habits, including continued logging. Creating/reactivating habits is blocked when the account is at/above its Free allowance. No forced archiving or arbitrary choice of three survivors.
- Initial Guided Life Setup remains free, with all extracted suggestions visible; the user chooses which suggestions fit their remaining Story allowance. No automatic selection of the first eight.
- Native notification registration/test delivery exists, but a production reminder scheduler does not. This ticket includes the bounded scheduler and notification settings required to deliver the promised reminder tiers. Web can manage schedules; launch push delivery targets installed mobile apps, not browser Web Push or email.
- The existing iOS push token path needs correction before it can use the FCM sender. The ticket includes this integration prerequisite.

### Human: External Setup and Minimum Testing

The worker must supply an exact configuration/runbook after implementing, with required values named but no credentials committed. These are external prerequisites, not reasons to substitute fake billing:

1. Create/activate Paddle sandbox and production accounts; complete merchant/site approval for the actual web checkout domain (normally `app.allmydays.co`), configure supported countries/currencies, receipts, tax display, cancellation and trial communications. Approve final legal/support copy. Create monthly/annual prices, including appropriate trial and returning-customer prices. Base USD prices remain $7.99/$49.99; localized checkout/store prices are authoritative.
2. Set up RevenueCat production and staging/test isolation, each with one `pro` entitlement and the mapped Apple/Google/Paddle products. Connect Paddle using its supported integration. Configure the authenticated webhook and reconciliation credentials. Use the account association and restore settings specified below.
3. Configure App Store Connect subscriptions in one subscription group, Play Console subscription/base plans/offers, native signing, Apple server notifications, and Google RTDN through RevenueCat. Apple account/membership, macOS signing/build access, and store approval are needed before iOS release qualification. Continue iOS code development while those prerequisites are pending.
4. Finish Firebase/APNs delivery configuration; install the matching platform configuration files through the existing secret/config workflow. Enable the documented Cloudflare scheduled work and production secrets only after migrations/backfill and sandbox qualification.
5. Run three short human scenarios on qualified builds: purchase/trial on each channel and open the same account on a second platform; cancel/expire/restore and verify history plus quota behavior; enable a reminder, background/terminate the app, receive it and follow it to the correct content. Include one account-switch restore test. Sandbox clock acceleration is expected.

The worker may implement and run offline checks without external credentials. Missing merchant/store access must be reported as an explicit release blocker, with checkout disabled for that channel. Do not claim a channel is production-ready solely because mocked tests pass.

## Worker Instructions

### 1. Objective, Scope, and Execution Contract

Implement the working end-to-end billing/access foundation, actual purchase/restore/manage UX, enforced quotas, retained-history downgrade behavior, relevant reminder capabilities, instrumentation, migration/backfill tools, and operator instructions. Every feature must consume the centralized access contract; provider SDK state must never directly authorize server mutations.

In scope:

- Authenticated Paddle web checkout and Apple/Google subscriptions through RevenueCat.
- Durable billing/customer mapping, normalized entitlement snapshots, verified webhook intake, reconciliation, lifecycle handling and failure recovery.
- Atomic habit/story limits across manual creation, reactivation, existing snapshot import/sync, and Guided Life Setup commits.
- Account-level media accounting, reservations, direct/multipart/phone upload enforcement, cancellation and cleanup.
- Paywall, plan/usage management, contextual upgrade messages, cross-platform state reset, downgrade behavior.
- One reminder scheduler, tier-limited schedules, native FCM delivery, privacy-safe notifications and correct deep links.
- Data export availability, focused tests, safe deployment/backfill and operational runbook.

Out of scope:

- Additional tiers, AI entitlement/products, purchasable storage expansion, lifetime plans, coupons/referrals/affiliate systems, gifts, family sharing or anonymous purchases.
- Alternative processors, app-to-web purchase links, region-specific external-payment steering, custom proration or receipt validation engines.
- New resurfacing algorithms, recommendation models, AI pipelines, general app redesign, new browser push/email channels, offline purchase queues.
- Replacing Supabase authentication, D1/R2, Nuxt UI, or the app's web/mobile shells.
- Running live migrations, enabling production billing, publishing native builds, making paid purchases/model calls, or landing work without the corresponding authorization.

Follow `AGENTS.override.md` and the assigned worker override. This ticket authorizes the focused verification commands in section 13. Use deterministic design-document review for formatting; do not use Playwright/browser screenshots to iterate on visual design. Browser tools may diagnose actual runtime/purchase interaction errors when needed. Do not run landing gates or open a PR until the end process is requested.

Work through section 12 in order. Preserve concurrent changes. Ask only if new evidence invalidates a material decision in this ticket; do not silently reduce acceptance criteria or invent billing behavior.

### 2. Existing Owners and Contracts to Preserve

Read `STRUCTURE.md` once, then inspect these owners when their stage starts. Paths are the inspected baseline; verify before editing.

| Boundary | Existing owners / required preservation |
| --- | --- |
| Auth and transport | `server/utils/auth.ts` (`requireUserId`, `disableCache`), `app/composables/useAuthBootstrap.ts`, `useAuthFlow.ts`, `useSignOut.ts`, `useAppApi.ts`. Preserve web cookie auth, native bearer auth, and read-only demo. Billing endpoints use `allowDemo: false`; do not put entitlement logic into `requireUserId`. |
| Runtime/native | `app/utils/capacitorRuntime.ts`, `app/composables/useMobileShellRuntime.ts`, `useNativeCapabilities.ts`, `useMobileNativeContracts.ts`, `app/plugins/capacitor-native.client.ts`, `capacitor.config.ts`, `android/`, `ios/`. Determine purchase channel from actual Capacitor platform, never viewport width. |
| Persistence | `server/db/schema.ts`, `server/db/migrations/`, `lib/database/schemaDefinition.ts`, `server/db/client.ts`, `lib/database/d1Batch.ts`. Maintain migration/reset/schema parity. Use existing `executeD1Batch` for atomic D1 native and remote HTTP batches; no Drizzle transaction emitting unsupported `BEGIN`. |
| Habits | `lib/domain/habits.ts`, `server/db/repositories/habits.ts`, `server/api/habits/**`, `app/composables/useHabitsApi.ts`, web `AddHabitModal.vue`/`HabitsManagerModal.vue`, mobile `MobileHabitCreateFlow.vue`/`MobileHabitsManager.vue`. Preserve cadence, progress, configuration history and existing entry semantics. |
| Story | `server/db/repositories/story.ts`, `server/api/story/**`, `lib/domain/story.ts`, `storyDates.ts`, `storyPhaseRules.ts`, `app/composables/useStoryData.ts`, Story modals and page. Preserve date precision, categories, overlap constraints, media references and canonical IDs. Bucket/planned items are not memories/phases and do not consume this quota until converted. |
| Guided setup | `server/db/repositories/storyIngestion.ts`, `server/utils/storyExtraction.ts`, `storyIngestionConfig.ts`, `lib/domain/storyIngestion*.ts`, `app/composables/useStoryLifeSetup.ts`, `app/components/story/setup/LifeSetupFlow.vue`. Preserve review revisions, consent/confirmation, idempotent receipts, source cleanup, daily extraction limits and disabled rollout where still applicable. |
| Journal and import | `server/db/repositories/appData.ts` (`saveAppData`, `upsertDayEntry`), `server/api/app-data/**`, `server/api/day/**`. `saveAppData` can insert habits: ordinary create endpoints alone are insufficient enforcement. Never gate text updates on subscription. |
| Media | `lib/domain/media.ts`, `server/utils/blobMedia.ts`, `storyMediaAttachment.ts`, `mediaUploadSession.ts`, `server/db/repositories/media.ts` and media functions in `story.ts`; `server/api/media/**`, day/story attachment and draft routes; `app/composables/useAppMultipartUpload.ts`, `app/utils/mediaClient.ts`. Preserve 8 MiB image / 150 MiB video / 2 MiB preview safety limits, 50-item day/batch behavior where already enforced, media conversion, ordering and batch cancellation. |
| Reminders | `server/utils/fcm.ts`, `server/db/repositories/pushDeviceTokens.ts`, `server/api/native/push-token.*`, native capability/plugin owners above, `lib/domain/userPreferences.ts`. Existing `dailyReminderEnabled` / `dailyReminderTime` are preferences, not proof of scheduled delivery. |
| Scheduled work | `server/plugins/story-ingestion-cleanup.ts`, `wrangler.jsonc`, `wrangler.staging.jsonc`. Existing hourly Story cleanup must remain hourly when minute-level billing/reminder work is introduced. |
| Onboarding/examples | `lib/domain/firstLoadExamples.ts`, `useUserPreferences.ts`, current example presentation and create/save flows. Examples are not real account usage and must not trigger acquisition offers or notifications. |
| Settings/UI | `app/components/app/OptionsModal.vue`, `app/pages/app/settings/index.vue`, `[section].vue`; shared Nuxt UI controls in `app/app.config.ts`; `app/assets/css/main.css`. Add Account plan/usage and reminder sections through existing settings patterns. |
| Analytics | `lib/domain/analytics.ts`, `app/composables/useAnalytics.ts`, `server/utils/analytics.ts`, `lib/observability/sentry-scrub.ts`. Reuse PostHog/Sentry integration, consent, identity and scrub policy. Delivery failures never undo saved user data or verified purchases. |

Design authority: `DESIGN.md` and the owning components' `Invariants:` comments. `design/mockups/settings.html` and `settings.md` are context for the accepted settings structure; they are not an approved billing mockup. Implement the composition specified in section 10 using existing controls/tokens. Do not invent a different pricing design system.

Baseline gaps requiring actual implementation: no billing SDK/entitlement service; no account storage ledger/reservations; habit creation currently writes habit and config separately; no production reminder scheduler; iOS APNs token currently passes through an FCM-labelled registration path. An end-to-end account export was not found in the inspected settings/API owners; cover the narrow export requirement in section 6 rather than assuming it exists.

### 3. Product and Quota Policy: Final Decisions

> **Superseded in part (2026-10-27):** the permanent Free plan is replaced by a 7-day free trial and a read-only archive afterwards. See [T0051](T0051__seven-day-free-trial.md). The Pro column and the quota invariants still apply.

One versioned, validated configuration owns plan limits. Persist its enforcement projection in D1 so atomic guards use the same policy as application helpers. No entitlement/limit fields in user-editable preferences. Changes to policy must not require editing components or duplicating constants in SQL migrations.

| Capability | Free | Pro, including active trial |
| --- | --- | --- |
| Text journal/summary, status/tag use | Unlimited under existing request safety limits | Same |
| Active habits | 3 | 200 internal safety cap; market as unlimited for normal personal use |
| Combined Life Story memories/events + phases | 8 persisted items | 5,000 internal safety cap; same marketing qualification |
| Stored media | 250,000,000 bytes (250 MB) | 20,000,000,000 bytes (20 GB) |
| Recurring check-in | One every-day schedule, user-selected time | Up to 5 account schedules total, including check-ins, weekly reflection and custom weekday schedules |
| Per-habit reminder | None | One enabled schedule per unarchived habit; up to 20 enabled per-habit schedules total |
| Automatic meaningful resurfacing notification | Included, opt-in, conservative volume | Same algorithm and volume |
| Guided Life Setup | Same capture/extraction/review; remaining Story quota limits commit | Same flow; Pro Story cap applies |

Quota definitions/invariants:

- Match the current habits page: an active habit means `archivedAt` is null. Dates, today's goal completion and legacy `completedAt` do not free a slot. Explain that archiving frees a slot. A future-start unarchived habit counts immediately, avoiding clock-triggered quota races.
- Downgrade/migration does not auto-archive habits. Existing active habits above 3 remain editable/loggable. No creation or transition archived -> active at/above the current cap. Archiving/deleting is always allowed. Restoring an archived habit is a reactivation, not a metadata edit.
- All persisted canonical events and phases count once regardless of date, category, media or whether a phase ended. Synthetic examples, suggestions, raw extraction input, media drafts, bucket items and planned items do not count. A plan-to-event conversion counts at canonical creation.
- At the boundary, `usage + requestedDelta <= limit` succeeds. Zero/negative quota deltas remain permitted while over quota. Replaying an already completed mutation consumes no additional quota.
- Keep existing content editing, habit logging, media viewing/downloading/reordering, export and deletion available after downgrade. New media bytes are expansion, including media added to an old entry. Linking an already-owned stored object elsewhere must not charge storage twice.
- Existing users start Free unless RevenueCat verifies Pro. No grandfathered Pro or automatic trial. Existing over-quota content receives the same preservation rules as downgraded content.
- Internal Pro safety caps produce a capacity/support explanation, never another upgrade offer. Keep ordinary per-file, per-day, request-body, AI daily/global and other abuse guards regardless of paid tier.
- Use decimal storage labels and exact byte comparisons; preserve existing binary per-file safety values without silently reinterpreting them.

### 4. Billing, Identity, and Entitlement Architecture

Create the following cohesive owners; names may be adjusted only to match a newer existing equivalent, not split into provider checks across features:

- `lib/domain/billing.ts`: public status/usage/error schemas, plan identifiers, typed capability/quota decisions and pure evaluation rules. No secrets, SDK imports or DB access.
- `server/utils/billingConfig.ts`: validated deployment/catalog configuration; approved product IDs, provider/environment enablement and policy version.
- `server/utils/revenueCat.ts`: bounded authenticated server API requests and response normalization only.
- `server/db/repositories/billing.ts`: customer identity, verified snapshot, inbox/work leases, idempotency and projection persistence.
- `server/utils/entitlements.ts` and `server/db/repositories/usage.ts`: centralized server decisions and atomic quota enforcement integrations. Feature repositories supply the operation/delta, not a provider name.
- `app/composables/useBilling.ts`: account-scoped status/usage, purchase/restore/manage state and safe refresh. Platform adapters lazily import `@revenuecat/purchases-js` for browser checkout and `@revenuecat/purchases-capacitor` for native IAP. Choose pinned releases compatible with existing Capacitor 8; update lockfile/native generated dependencies through normal tooling.

Persist logically distinct data:

1. Billing identity: unique `(environment, userId)` and random, stable UUID-v4 RevenueCat App User ID; provider customer/subscription references only from verified server/provider evidence. IDs are opaque, non-email and never editable by the client. UUID choice also supports native store account-token correlation. Never expose another user's billing identity.
2. Entitlement snapshot: verified `pro` access validity, trial/end, renewal intent, provider/source(s), current product/cadence, grace/billing issue information, last successful verification, refresh generation/lease and pending-sync state. Store subscription facts separately from the resulting `isPro` decision. More than one valid subscription still yields one entitlement.
3. Durable webhook inbox/reconciliation work: unique provider/project/environment/event identity, relevant timestamps, processing state, attempts, retry time, lease/fencing token and bounded diagnostics. Whitelist/minimize persisted provider payload; no full payment/customer/source-content logs.
4. Usage projection and reservations described in section 7; business usage is not inferred from billing events.
5. Account-level paywall offer state and analytics delivery identifiers, separate from user preferences and subscription authorization.

Identity rules:

- Require a real signed-in All My Days account before starting purchase or restore. No anonymous RevenueCat purchases or email-based account merging. Use exactly the same account-to-RevenueCat mapping on every platform in an environment.
- Choose RevenueCat `Keep with original App User ID` restore behavior for account-bound subscriptions. A purchase already belonging to another account must show an account-recovery/support message; never silently transfer or grant both accounts. Document the Apple receipt limitation: repurchasing using another app account under the same Apple Account can still belong to the original RevenueCat identity. This needs support recovery, not a second charge prompt.
- Configure store server-notification identity detection consistently with the UUID App User ID; do not allow early server notifications to create a mismatched anonymous owner that later blocks the SDK purchase. Verify this in the store sandbox.
- On logout/account switch: invalidate pending promises by account generation, remove customer listeners, clear billing/usage/paywall state, and transition/reset SDK identity before enabling another purchase. Never briefly render A's plan as B's. A late purchase completion for A cannot update B or associate the receipt with B.
- Restore is user-triggered; normal signed-in refresh does not repeatedly present store credential prompts. A browser Refresh purchases action reconciles the account's known RevenueCat record, not an arbitrary user-supplied receipt/subscription ID.
- Sandbox and production must be isolated in config, records, webhook routing and tests. Production must not accept sandbox purchase evidence as a paid grant. Validate qualifying subscription environment when deriving access; a `pro` field containing sandbox evidence alone is insufficient. Separate RevenueCat projects for staging/production reduce accidental cross-contamination.

Purchase flow:

1. Load server billing status and actual RevenueCat offering for the signed-in account/channel. Initial unresolved state is loading, not assumed Free or a paywall flash.
2. Annual/monthly package selection supplies configured IDs. Web uses RevenueCat's supported Paddle-backed Web SDK checkout; Paddle remains Merchant of Record. Use the official integration rather than maintaining independent Paddle entitlement webhooks. Native uses RevenueCat's Apple/Google purchase call and native store sheet, with correct eligible offer/base-plan handling.
3. Disable repeated purchase taps. Pending payment/Ask to Buy, user cancellation, network failure and SDK configuration failure are distinct outcomes; pending/cancelled transactions do not grant Pro.
4. SDK success initiates authenticated server reconciliation of this account. Never accept `isPro`, price, plan, App User ID or entitlement expiry from the client as proof. If propagation is delayed, show Purchase received / syncing access with bounded retry (up to 30 seconds, then explicit Retry). Never invite immediate repurchase after a possibly successful charge.
5. After verified access arrives, refresh usage/capability state and return to the launching action with its draft intact. Revalidate before its mutation; do not auto-submit an irreversible create/upload without the existing confirmation.
6. If already Pro or pending verification, avoid a new cross-provider subscription. Show source-aware management/refresh. If multiple subscriptions nevertheless exist, show each source clearly for management and union valid access; do not cancel automatically or double allowances.

Catalog and trial decisions:

- One entitlement `pro`; canonical app plans `free`/`pro`; cadence `monthly`/`annual`. Environment/channel catalog maps product/base-plan/offer IDs to these values. Future pricing experiments change mapping/offering configuration without changing quota logic.
- Actual SDK localized price, currency, billing period and eligibility drive purchase copy. Base prices are defaults in configuration and human setup, not hard-coded into actionable checkout UI. If the catalog cannot load, disable purchase and offer retry; do not charge behind guessed prices.
- Annual is selected on each fresh offer; preserve an explicit user's selection during refresh/error recovery. Show total annual renewal price prominently; a monthly equivalent is secondary and derived from the actual annual price. Savings claims only compare available prices in the same currency and tax basis.
- Paid-method-required 30-day web/Android trials; one calendar month on iOS. No server-created free-standing 30-day grant. Eligibility is provider-verified; maintain account trial history to avoid advertising another introductory offer after a known prior trial. Provide non-trial Paddle prices for returning users; use store-supported eligibility/offers natively. Do not claim perfect cross-store trial-abuse prevention beyond what providers and the authenticated flow can enforce.
- A successful subscription cancellation only disables renewal: keep access until the provider's actual end/grace time. Plan switches use provider-native management/SDK semantics and confirmed resulting dates; no custom cross-store migration or proration.
- Management must target the verified purchasing source. Web may open official provider management URLs; native uses store management for its source and compliant source-specific instructions for purchases elsewhere. No external web upsell/discount links from native at launch. Never build arbitrary redirect URLs from request input.

### 5. Lifecycle, Webhooks, and Reconciliation

Expose authenticated, no-store `GET /api/billing/status` (plan, access state, usage, limits, source, trial/renewal information and capabilities) and `POST /api/billing/refresh`. Add a source-aware management operation if required by the SDK's server portal flow. Rate-limit refresh/management per account; mutations authenticate through the existing cookie/bearer path. Avoid a RevenueCat network call on every page or content read.

`POST /api/billing/webhooks/revenuecat`:

- Machine-authenticated, independent of user session auth. Enforce configured authorization secret and the documented raw-body HMAC signature when configured; require signing for production configuration. Check delivery timestamp with a five-minute clock tolerance, constant-time signature validation, bounded raw bytes, event schema/project/environment and known event identity. Never parse/reserialize before verifying signature.
- Persist the validated inbox record durably before acknowledging. Duplicate processed events return success; duplicate pending events retain their unfinished work. A crash after receipt must not lose the event. Unsupported event types are recorded/acknowledged safely without arbitrary access changes.
- Events trigger a refresh of RevenueCat's current customer state, not toggling Pro based on event type. Retain event metadata for lifecycle analytics. Do not sort solely by receipt time or conflate event time, billing-period start and expiration.
- Serialize account refreshes with a D1 lease and fencing generation; an expired worker or earlier concurrent fetch must not overwrite a later projection. Apply snapshot plus successful inbox processing/analytics enqueue atomically. A changed generation schedules another refresh rather than silently dropping the work.
- Handle purchase, trial, renewal, cancellation/uncancellation, expiration, billing issue/recovery/grace, refund/revocation, product change, extension and transfer notifications. For unexpected transfer notifications reconcile every locally known affected account; unknown/unmapped identities never create application users or entitlements from a supplied email.
- Refund/revocation ends that subscription's grant according to verified provider state, even if a stored expiry is still in the future. Another valid source can still grant Pro. Billing failure alone is not cancellation; provider grace controls access. Do not invent additional paid grace.
- Retry transient upstream/DB failures with bounded backoff and durable attempts. Use timeouts and distinguish invalid authentication/schema from outages/429. Keep pending jobs inspectable after exhausted rapid retries; support an operator replay command. Return non-success when durable intake itself fails.

Use a shared scheduled-work owner for inbox recovery/reconciliation, reservations/cleanup and reminders; no process-local timers as the production job system. Minute-level Cloudflare scheduled ticks can dispatch bounded indexed due work. Keep existing Story ingestion cleanup at its hourly cadence. D1 durable inbox/outbox is sufficient at launch; do not introduce Redis, a new queue provider or a separate billing service.

Access freshness:

- Read known state from D1. Before a quota-increasing mutation that needs Pro allowance, refresh if last verification is older than five minutes or a newer billing event is pending. Coalesce concurrent refreshes per account. An unexpired, recently verified grant authorizes Pro under this explicit bounded-staleness policy.
- Expiry is evaluated against server/database time, never a stale boolean or device clock. Near-expiry active records and pending events receive scheduled reconciliation; missed webhook delivery is repaired by scheduled/demand refresh.
- If verification is unavailable, existing data operations remain available. Allow expansion that fits confirmed Free limits; otherwise show a retryable billing-unavailable response. Do not tell an unverified paying customer they need to buy again, convert an outage into a permanent downgrade, or extend Pro indefinitely.
- SDK offline cache can preserve the last known UI, but cannot authorize server expansion. No offline purchase/restore promises or new sync engine.
- Public status must distinguish confirmed Free, confirmed Pro, purchase pending and verification unavailable. Keep useful last-known dates/source visible without presenting uncertain data as confirmed.

### 6. Atomic Habit/Story Enforcement and Retained History

Enforce limits at the database mutation boundary, not a `COUNT` followed later by an unguarded insert. Use conditional writes/SQLite triggers and atomic `executeD1Batch`, backed by the central policy/access projection and server-time expiry. Route/composable preflight improves UX but cannot be the only guard. Raw import/bulk SQL must pass the same guard.

- Habit creation must commit the habit and initial config together or neither. Reactivation checks resulting active count; metadata/config/history edits do not consume another slot. Count all unarchived records in the account, not just currently fetched/visible cards.
- Story creation shares one aggregate count across both tables. Event/phase conversion and bulk setup must not exploit separate counts. Preserve stronger domain limits such as phase overlap; Pro does not bypass them.
- Guided setup quota is checked for selected canonical inserts within its existing guarded atomic commit. If another tab uses the remaining capacity, fail the entire commit with structured remaining capacity and keep the review draft. Never partially insert selected proposals or discard unselected proposals just because an attempted commit failed.
- Keep existing confirmation replay semantics: a commit that already succeeded returns its original receipt even if the user subsequently downgraded or used more quota. A stale revision/changed selection still conflicts normally.
- Review shows all proposals, current usage, selected count and remaining allowance. Selection is explicit. Once selected count exceeds capacity, disable the ordinary save, explain the exact overage and offer Pro; deselection/editing/closing safely remain possible. At zero capacity users can still review, reduce usage elsewhere, upgrade or discard. Preserve the existing source/draft TTL and cleanup promises; explain that successfully saving a chosen subset completes that setup draft. Do not silently promise permanent retention of unsaved proposals.
- `saveAppData` imports/upserts must compute quota deltas for genuinely new/reactivated rows, not charge existing IDs again. Wrap each logical submitted import in the existing/new bounded atomic path so a rejection cannot leave half the payload saved. Reject oversized imports before writes. Never accept imported billing identities, entitlement state, limits, usage counters or reminder privilege as trusted data.
- Synthetic/demo examples do not consume quotas, create paid identities or generate purchase CTAs in the read-only demo. Normal example hide/first-real-entry behavior stays unchanged.

Stable error contract: HTTP 409 with `data.code = 'quota_exceeded'`, resource (`active_habits`, `story_items`, `storage_bytes`, `reminder_schedules`), used, limit, requested delta and remaining capacity. Separate retryable `billing_unavailable` (503), normal ownership/auth failures, validation failures, AI rate limits and Pro safety caps. Normalize real H3/ofetch nested errors centrally for web/native callers; do not string-match messages as the primary quota signal.

Export: preserve every existing download/export path. Add a minimal Account -> Export data flow if no complete owner now exists: versioned structured export of journal text/metadata, habits/config versions/entries, Story items/categories/precision, relevant preferences and owned-media manifest. Use bounded pagination/streaming rather than loading unlimited data into one server response. Include stable media IDs and a documented authenticated original-download path; original media remains downloadable on Free. A giant ZIP bundling all videos, backup restore redesign, payment data export and new archive format tooling are outside scope. Clearly distinguish structured-data export from downloading original media. Exclude secrets, receipts, push tokens and extraction raw sources. Never require Pro for export or deletion.

### 7. Media Storage: Accounting and Upload Lifecycle

Own quota accounting centrally for all media entry points. Counting attached day media alone is wrong: events, phases, unsaved media drafts and multipart/phone uploads also consume capacity.

Storage policy:

- Account for physically stored user original media plus preview/thumbnail objects, once per unique owned object pathname. Media references do not multiply storage. UI says that previews are included; do not expose internal poster terminology in upload labels.
- Temporary Guided Life Setup recordings are excluded from personal media allowance because they belong to its existing bounded transient extraction lifecycle. Keep its byte/time/global limits and cleanup. Examples are excluded.
- `usedBytes` is stored-object bytes; `reservedBytes` is capacity held for in-progress uploads and shown separately when relevant. Used/reserved counts must never be negative. An object must never be simultaneously charged as fully used and still fully reserved.
- Media IDs/pathnames are immutable allocation identities; do not allow upload routes to overwrite a committed object to evade accounting or damage another reference.

Required lifecycle:

1. Before receiving original/preview bytes, create an authenticated server reservation tied to user, batch, media ID, allowed pathnames and expected object sizes. Atomically check `used + reserved + requested <= allowance`. Phone-link reservations derive the owner from the verified session, never from an unauthenticated user ID. Reserve all client-prepared sizes for the selected batch when known, otherwise reserve each item safely before transfer; communicate which files can proceed without claiming all-or-nothing success.
2. All normal and phone multipart start/part/complete routes require the bound reservation. Validate supported action, owner, expiry, path, upload ID, content type, part order/count/ranges and actual body bytes. Client file size/Content-Length is not proof. Cumulative accepted bytes cannot exceed reservation; repeated parts/retries must not charge twice. Never trust a fresh attach route to retroactively legitimize an unreserved object.
3. Use the existing NuxtHub multipart transport where it can enforce these contracts. If it hides a required stage, extend the narrow upload wrapper/part manifest at that boundary; do not replace storage wholesale. Reserve worst-case validated overhead where necessary; request-body limits must work on Cloudflare and local Node transports.
4. On complete, verify object existence/content type/actual size from storage metadata. Convert reservation to actual stored usage atomically/idempotently. Unexpected extra bytes require an atomic capacity top-up before final acceptance; on failure, reject and queue safe cleanup. Failure between blob completion and D1 commit must be recoverable from the reservation/object identity.
5. Canonical day/event/phase attachment consumes no additional bytes for already-accounted objects. Keep ownership/link checks, draft behavior and per-container limits. Lost-response retries return the prior successful attachment.
6. Cancellation aborts pending multipart work and reverts objects/attachments created by that batch according to the existing cancel-batch UX. Remove only allocations/references owned by that batch; never delete pre-existing/reused media. Accounting releases exactly once. Keep cancel available and show cleanup pending when remote deletion has not completed.
7. Expiration of a reservation stops further uploads and schedules abort/object cleanup. Use a 60-minute inactivity lease, renewable while authenticated upload progresses, with a 24-hour absolute cap. Do not release capacity while bytes remain stored/cleanup is unverified. A background sweep repairs abandoned reservations, detached temporary objects and failed deletions without touching preserved user history.
8. A downgrade invalidates further expansion that no longer fits the new cap; recheck at upload completion. Already committed media is retained. Unfinished uploads may be rejected/cleaned up with clear feedback; do not treat an old Pro reservation as permanent additional allowance.
9. Deleting the last reference schedules physical object deletion. Keep bytes charged as pending deletion until storage deletion succeeds or absence is verified. Shared/reference-counted objects remain charged until their last reference is removed. Cleanup retries must be idempotent and must not refund twice.

Migration/backfill:

- Add resumable dry-run/backfill tooling that scans existing owned media and known drafts; recover missing original/preview sizes using bounded storage metadata requests. Deduplicate by pathname, compare reference totals with storage ownership and produce aggregate discrepancies without filenames/private content in ordinary logs.
- Do not treat missing/null legacy byte counts as zero. During incomplete accounting, allow existing reads/deletes but block new uploads with a temporary setup/retry state for that account. Never present it as an upgrade requirement.
- Backfill may run with active users only if online mutations and backfill use an account version/fence and reconcile deltas. Simpler launch path: account-scoped upload lock during its short final reconciliation, not global read downtime. No automatic deletion of unexplained legacy orphans; report for operator review.
- Enforcement activates after policy/schema initialization and verified accounting. Migrations add tables/guards safely without retroactively rejecting or deleting over-quota rows. Document how older clients without reservations receive an actionable reload/update-required response.

### 8. One Reminder System with Tier-Limited Configuration

Implement server-owned schedules/preferences and a durable delivery outbox. Share policy, scheduler, delivery and suppression logic across tiers. Only creation/enabling/configuration allowances differ. Don't equate push permission, account opt-in and schedule enablement.

Launch product behavior:

- Free: one recurring every-day check-in time, default suggestion 20:00, only enabled by user action. Suppress if the local day already has a genuine journal summary/body, persisted nonempty status selection, or attached media. Example content doesn't qualify.
- Pro: up to 5 account schedules with local time and weekday selection. Supported kinds are check-in, weekly reflection (one weekday; default Sunday 18:00), and custom reminder (short user label, approved app destination). Up to 20 separate per-habit schedules, one per unarchived habit, may remind only when that habit is due and its current period still needs action. Reuse habit cadence/direction rules; don't call an at-most goal a failure because its value is zero.
- Both tiers: optional meaningful memory/resurfacing notification, default suggestion 18:00, at most once per local day and three times in a rolling seven-day window. Reuse the existing real daily resurfacing selection/cache. No synthetic examples, no empty reminders, no new phase-ended logic or algorithm. Deduplicate by source/lookback occurrence so a carried-forward card doesn't notify repeatedly; suppress if that occurrence was already viewed.
- Notification schedules are editable from web and mobile settings; only installed mobile devices receive push at launch. Web must not imply browser delivery exists. Leave OS permission requests to the installed app after an explicit enable action. No subscription or notification prompt immediately on first paint.
- Account-wide delivery budget: at most 3 nontransactional notification messages per local day with 60 minutes between messages. User-defined reminders take precedence over automatic resurfacing; combine simultaneous due habits into one neutral reminder. Show this conservative delivery policy briefly in settings. No sales push campaigns in this ticket; provider receipts/trial billing emails remain provider-owned.
- Quiet hours: 22:00-08:00 in account schedule timezone. Prevent new explicit schedule times inside that range with an inline explanation. Skip automatic notifications during quiet hours. Do not deliver a burst of catch-up reminders after downtime.
- Store IANA timezone and next due UTC time. Default from existing `storyTimeZone` if valid, otherwise detect once and save after client mount; UTC only as explicit safe fallback. Changing timezone recalculates future work and invalidates obsolete deliveries. Daylight-saving skipped times move to the first valid local instant; repeated times deliver once. Use a maintained timezone/date library already suitable for the repo, not handmade DST arithmetic.
- Use the installed `@internationalized/date` timezone primitives for that calculation. Persist the schedule's timezone explicitly; do not silently move existing schedules whenever someone signs in from a travelling device. Offer the new detected timezone as a user-confirmed settings update.
- Dispatch within the minute-level scheduler cadence; OS/network delivery is best effort, never advertise exact alarms. Skip jobs more than 15 minutes stale. Re-evaluate entitlement, opt-in, current content/habit eligibility and schedule revision immediately before sending.
- On downgrade keep configuration readable/editable/deletable, but pause Pro-only delivery without deleting settings. Preserve one existing basic every-day check-in if present; never silently convert a custom schedule into a daily one. On resubscription offer explicit re-enable of paused schedules; no surprise burst. Turning a disabled advanced schedule on is an entitlement-controlled mutation.
- Migrate legacy daily reminder time into the canonical schedule model once. Previously unused/test-only notification preferences do not authorize new recurring sends: require explicit enablement in the new settings. Retire their independent write path or make it a validated compatibility adapter to the schedule service; importing preferences cannot bypass entitlement checks or turn on delivery.

Delivery integration and failure handling:

- Use FCM for both native platforms. Replace the push-only registration/listener implementation with the Capacitor-8-compatible `@capacitor-firebase/messaging` integration so iOS obtains a genuine FCM registration token. Preserve the public native capability contract. Remove competing `@capacitor/push-notifications` registration/listeners/dependency when no longer used; the plugins must not coexist as duplicate notification owners. Retain local-notifications only if other existing flows still use it, never schedule the same reminder through both local and push channels.
- Follow the plugin's native Firebase/APNs setup, token refresh and permission semantics. Do not add Firebase Analytics or replace Supabase auth. Keep browser Firebase code out of the ordinary web/SSR bundle; install peer dependencies as required without initializing Web Push.
- Fix device/token ownership: a token/device must have one current signed-in account owner. Re-registration after account switch atomically revokes the old association. Logout attempts server revocation, removes local token state/listeners and unregisters/deletes the native token; late registration work from the old account must be ignored.
- Send each occurrence to every enabled device of the account, one copy per token; the occurrence is delivered when any device accepts, and other devices' transient failures are not retried (no second ring). A device belongs to one account: registering it under another account revokes its earlier rows. Refresh device last-seen on authenticated native resume at a bounded rate. (Settled 2026-10-16 by the developer, replacing most-recent-device targeting.)
- Outbox identity includes account, logical occurrence and delivery target. Claim with a lease and atomic unique occurrence key; concurrent scheduler invocations cannot send independent copies. Retry transient failures with backoff and bounded request deadlines; remove definitively invalid tokens. Keep permanent config failures visible to operators.
- Do not claim exactly-once delivery across FCM and D1. On ambiguous timeout/crash after submission, use the same notification identifier/collapse or replacement tag and short TTL; avoid immediate duplicate retries. Record unknown outcome and let that occurrence expire if safe retry cannot be established.
- Notification title/body is generic by default: no journal text, habit names, custom labels, partner names or thumbnails on the lock screen. Payload contains only a validated destination kind/date/opaque record ID plus occurrence ID; the app authenticates and verifies ownership when opening it. Handle deleted content, logged-out launch and account switches without leaking the original account's content or losing navigation state.
- Extend `fcm.ts` for required platform TTL/collapse fields, transient/permanent error classification and HTTP deadlines. Remove or dev-gate unlimited push-test controls from normal production settings; a production self-test, if retained, has a strict per-account rate limit and fixed privacy-safe copy.

### 9. Rollout, Migration, and Configuration

- Add validated enablement for billing purchase channels, quota enforcement, and scheduled notification delivery. Default new live purchase/delivery switches off until configured; disabling checkout never erases existing verified entitlements. Do not use a client preference or URL parameter to grant access or skip quotas.
- Normal deployments must distinguish enabled, deliberately disabled and misconfigured states. Missing critical production configuration disables purchase with useful operator diagnostics, not a fallback to fake products or unlimited access. Don't block ordinary content reads on a merchant configuration error.
- Staging/test data, products, webhook secrets and schedules must never send to production users or mutate production D1/R2. Existing env/runtime configuration conventions remain authoritative. Update `.env.example` without real secrets.
- Add additive migrations and expected-schema/trigger definitions together. Preserve the existing guided-setup commit/version guards. Allocate migration numbers from the actual branch state, not blindly from this baseline.
- Ordered rollout: deploy additive schema and reconciliation in disabled/shadow mode; backfill identities/usage; verify account aggregate parity; qualify all enabled channels in sandbox; enable enforcement with clear over-quota state for existing users; enable checkout; finally enable opted-in reminder dispatch. Provide an operator checklist and exact commands, not a vague deployment recommendation.
- Rollback turns off new checkout/dispatch first while retaining webhook reconciliation, data access, accounting and persisted purchases. Don't revert data migrations destructively. A deliberate quota-enforcement emergency switch is server/operator-only and must be documented/auditable; it must not accidentally turn Free into a durable Pro grant.
- Account deletion is separate from subscription cancellation. Preserve any existing deletion flow, explain ongoing external subscriptions and provide source management before confirmation. Late provider events for deleted/unmapped accounts cannot recreate personal data or users. Where account deletion is not implemented, document that as an independent store-release prerequisite; do not invent a full deletion/legal retention framework in this ticket.

### 10. UI Composition and Access Feedback

Use one shared offer/usage model with web/mobile composition around existing primitives. No separate pricing logic per page.

Paywall content/order:

1. Compact title `All My Days Pro`, followed by one sentence about keeping a fuller personal history.
2. Annual and monthly options; annual preselected, monthly equally legible and clearly selectable. Show localized total price and renewal period; trial duration/eligibility and what happens afterward remain visible with the purchase action.
3. Short benefit list: more habits and Story items, 20 GB media, flexible reminders. Don't advertise journaling, reading/exporting history or basic resurfacing as Pro exclusives. State Free's actual fallback allowances through an accessible secondary details section.
4. Primary action names the actual offer (`Start free trial` only when eligible; otherwise `Subscribe`). Easy-to-find secondary `Continue with Free` on acquisition offers; contextual limit offers use `Not now`/close and return to the preserved editor. Include Restore on native, source-aware management for existing subscribers, Terms and Privacy links. No fake countdown, prechecked unrelated consent or obscured cancellation.

Placement/activation:

- Add `Plan and usage` to web OptionsModal/account settings and the mobile Settings list. It shows current plan/status, actual renewal/end/trial date, source management, and three usage rows: active habits, Story items, storage (including reserved/pending cleanup where applicable). Exceeding quota uses an explanatory state, not a capped progress percentage pretending usage is below the limit.
- Trigger one acquisition offer per account after the first meaningful persisted journal entry/media attachment, first real habit log, or successful Story/Guided Setup save. A bare login, empty record, habit definition alone, DOB change or example interaction is not sufficient. Wait until the current save/editor/setup flow has closed and success is visible; show on the next stable app surface, never over unsaved input.
- Store eligible/shown/dismissed timestamps server-side and claim the one-time offer atomically across devices. Do not replay the offer when a newer app installs. Existing users at rollout get contextual/settings offers, not an unsolicited first-load acquisition offer. Current/pending Pro users are excluded.
- Distinguish new from existing users using verified account creation time against a configured rollout cutoff, not the creation time of a lazily inserted billing row. If age cannot be verified, default to contextual/settings offers. A persisted first qualifying action may arm the acquisition offer, but it must not change the saved content's success response into a billing dependency.
- On reaching approximately 80% of a quota, show a quiet inline/settings warning; open an offer only after an explicit blocked create/activate/upload action or explicit upgrade tap. Deduplicate impressions/warnings; no toast or modal on every read.
- Contextual offer includes the relevant remaining usage and returns to the exact launching view/selection/draft. Upgrading must not clear a long journal text, prepared media batch or Guided Setup review. On a race-driven server rejection, keep input and refresh usage.

Web: use a focused Nuxt UI modal and existing form/card/segmented-button conventions. Mobile: use `MobileFullscreenSurface` with shared header, one scroll owner and safe-area footer; a long price/terms list does not belong in a cramped bottom sheet. Respect parent-preserving return and Android Back. Billing/store sheets can background the app; resume refresh must not spawn duplicate modals or repeat purchases.

Deterministic design review: follow theme/palette tokens, actual localized price/long text wrapping, keyboard focus/labels, loading/error geometry, touch targets, narrow/short windows, source-aware text and exact close/back behavior from the platform design docs. No invented mockup image or browser visual pass is required.

### 11. Analytics and Operational Visibility

Extend existing typed analytics events, not a second SDK. Persist lifecycle event identity so retries/out-of-order delivery do not inflate metrics. Use a durable small outbox or the billing inbox's transactional delivery state, with stable PostHog dedupe IDs. Never rely on frontend checkout-success events to count revenue.

Capture:

- `paywall_viewed`, `paywall_dismissed`, `billing_plan_selected`, `purchase_started`, `purchase_pending`, `purchase_failed` with safe reason category, `purchase_restored`.
- Verified `trial_started`, first paid conversion after trial, renewal, renewal failure/recovery, cancellation requested, cancellation reversed, actual entitlement expired, refund/revocation, upgrade/downgrade. Cancellation intent is distinct from lost access. Interval changes are distinct from tier changes.
- `quota_approaching`, `quota_hit`, `quota_upgrade_converted`, plus aggregate usage snapshots. Properties: platform, provider/source, resource, usage/limit, cadence/product ID, eligible trial flag, configured experiment/offering ID and acquisition/contextual trigger.
- Attribute a later upgrade to the last relevant quota/paywall touch for that account within 7 days; don't claim a causal result from attribution. Track first verified purchase against that touch once.
- Daily aggregate storage/active-habit/story counts support distribution reporting. No media names, raw text, email, device token, purchase receipt or full webhook bodies in events. Follow existing consent policy; operational authorization records are not optional analytics.

Document the handful of operational signals: webhook signature failures, pending/failed reconciliation age, unknown product mapping, entitlement verification failures, account usage drift, stuck reservation/cleanup bytes, reminder queue age and invalid tokens. Alerts/logs have stable safe codes. Slow analytics never extend request time or roll back primary work.

### 12. Ordered Implementation Stages

1. **Contracts/configuration and migration design.** Establish the shared policy, product mapping, access/error schemas, ownership and required DB projections/guards. Inventory every create/reactivate/import/upload mutation and record where each guard will run. Confirm installed SDK compatibility and provider configuration examples. Add additive schema plus reset parity. No UI gating before the backend contract exists.
2. **Identity and entitlement lifecycle.** Implement mapped account identity, lazy platform SDK adapters, verified backend refresh, durable webhook intake/reconciliation, expiry/grace/outage policy and account switching. Prove lifecycle/idempotency tests with real production service code and mocked external responses.
3. **Habit/Story enforcement.** Install atomic quota guards and usage maintenance. Make habit+initial-config atomic. Integrate normal create/update/import and Guided Setup guarded commit/replay. Add boundary/concurrency tests before attaching paywall flows.
4. **Storage lifecycle and backfill.** Implement reservation/object ledger, integrate every upload path and deletion/cancel path, add resumable dry-run/backfill/reconciliation. Exercise lost responses, partial failures and concurrency. No live backfill until explicitly authorized.
5. **Purchase, management, usage and offer UX.** Build the shared offer model and platform compositions, localized pricing/eligibility, status/restore/manage, acquisition timing, preserved drafts and contextual errors. Add structured export or connect a newly verified equivalent. Review through deterministic design contracts.
6. **Reminder configuration and delivery.** Implement centralized schedules/policy, minute scheduler/outbox and suppression. Correct iOS FCM token integration and cross-account device ownership. Add source-aware push deep links, conservative volume, downgrade pausing and settings controls. Prove logic offline before enabling external sends.
7. **Instrumentation and rollout handoff.** Wire verified lifecycle/funnel/quota metrics, safe diagnostics, configuration/backfill/replay commands and external setup runbook. Complete focused regression verification; report exact remaining external qualification. Do not turn on production features to make a screenshot/test pass.

Each stage must leave a coherent implementation and update this ticket's progress/evidence briefly. The single assigned worker owns implementation, testing, debugging and correction. Do not delegate architecture back to the human because a function/table name was left flexible; do ask if the chosen provider cannot actually satisfy a specified invariant.

### 13. Minimum Critical Verification

Use the existing `node:test` + esbuild + disposable SQLite pattern from `scripts/test-life-setup` and `tests/story-life-setup.test.ts`; add one `pnpm test:billing` entry point covering real production rules/repositories/adapters. Mock provider HTTP/storage/native SDK/clock boundaries, not replacement business logic. Never run these tests against the user's D1 or R2.

Required automated groups:

1. **Lifecycle and ownership:** Free/trial/paid/grace/cancelled-but-active/expired/refunded; multiple source union; environment mismatch; invalid webhook auth/signature; duplicate/out-of-order webhooks; failure after durable intake; expired refresh lease/stale writer; renewal without webhook; unknown user/product; provider outage; account switch while purchase/refresh/listener callback is pending; restore mismatch; pending/cancelled purchase never grants.
2. **Real atomic quota paths:** exactly-at-limit success; next insert rejected; concurrent last-slot habit creates/reactivations; event+phase race for the same final allowance; failed initial habit config rolls back habit; import/upsert IDs and concurrent imports; Guided Setup manual-create race, late statement rollback and successful receipt replay after downgrade. Assert actual rows/counters, not just thrown errors. Include reads/edits/logging/deletes when grandfathered over quota.
3. **Real media lifecycle:** simultaneous uploads for last bytes; original+preview counting; shared references; direct/multipart/phone path enforcement; false sizes/duplicate parts; reservation expiration; lost complete/attach response; DB failure after storage success; downgrade mid-upload; batch cancel preserving reused objects; failed delete/retry; legacy null sizes/backfill replay. Counters equal authoritative stored objects and held reservations after recovery, never negative.
4. **Reminders:** both tier limits; downgrade and re-enable; timezone/DST repeated/skipped times; quiet hours; already logged/completed/existing at-most semantics; no examples; real resurfacing dedupe; per-day/weekly budget and habit coalescing; concurrent scheduler lease; invalid token fallback; ambiguous send outcome; account/token reassignment; expired/deleted destinations and opt-out immediately before send.
5. **Client state contracts:** annual default and stable explicit selection; noneligible trial copy; localized catalog failure; one acquisition claim across sessions; unknown status vs confirmed Free; unsaved draft retained across upgrade; actual H3 error nesting; native/browser adapter selection; logout invalidation. Use deterministic controller/component tests where practical, not source-text assertions that a class/string exists.
6. **Migration/schema parity:** new/reset databases have equivalent guards; seeded existing over-quota accounts remain intact; backfill rerun is safe; native D1 batch and remote HTTP transport preserve atomic rollback through existing test injection. Extend existing Life Setup suite for quota integration rather than replacing its coverage.

Ticket-local verification is `pnpm test:billing` and `pnpm test:life-setup`, using frozen-lockfile installation validation after dependency changes. Repository end-process checks (`pnpm build`, `pnpm typecheck`, lint, and mobile bundle generation) were explicitly deferred on 2026-09-08 and will be handled separately; they are not completion criteria for this ticket. Do not run a broad existing gate until that later process is requested.

Native build/SDK sandbox qualification is essential release evidence, but external prerequisites may be absent in WSL. Document exact Android bundled build/internal-test and macOS iOS build/TestFlight commands using existing `scripts/agent mobile` / `mobile-gate-android` workflows; run when explicitly authorized and configured. A web build cannot prove native IAP/FCM linkage. Keep iOS implementation progressing and mark the unrun device tests precisely.

### 14. Acceptance Criteria and Completion Report

- [x] Only Free/Pro and monthly/annual are offered, with requested base prices, annual default, honest platform trial duration/eligibility, renewal terms, fallback and cancellation access.
- [ ] Each configured channel completes its real purchase/restore/manage integration and gives the same authenticated account Pro across platforms. SDK-only/mock grants cannot authorize expansion.
- [x] Server entitlement state handles all section 5 lifecycle events and account/environment separation; delayed or duplicate events, retries and old writers cannot corrupt the newer projection.
- [x] Every user-controlled habit/story creation/reactivation/import/Guided Setup path obeys atomic aggregate limits. Existing history/editing/logging/export/deletion remains accessible after downgrade or billing outage.
- [x] Storage usage/reservations cover every original/preview object across all paths; repeated links aren't double charged; failed/cancelled/abandoned work eventually reconciles; unknown legacy usage cannot become free capacity.
- [x] Existing over-quota accounts retain data. No migration or downgrade deletes/replaces history. Clear messages identify the actual quota, usage and available remedy without losing draft input.
- [ ] Free and Pro reminder options work through one scheduler. Native iOS uses an FCM token, device ownership survives login changes, delivery honors opt-in/eligibility/volume/privacy and deep links open safely.
- [x] All relevant UI follows existing web/mobile design primitives, localized text fits deterministically, native modules never break SSR, and the first app paint doesn't flash an incorrect plan/paywall.
- [x] Analytics distinguishes trial/conversion/cancel intent/expiry/refund and records quota attribution without private content or duplicate lifecycle counts.
- [x] Focused production-path tests pass; required ticket regressions are not waived. Repository end-process checks are deferred as stated in section 13.
- [x] An operator runbook covers product setup, secrets, provider webhooks, cron, migrations/backfill, quota activation, restore recovery, unknown events, replay and rollback. No live configuration/secrets were committed.
- [x] The completion report distinguishes code implementation, offline verification, sandbox qualification per provider and production activation. Unconfigured/unqualified channels remain disabled; no blanket production-ready claim while external checks are pending.

Return a concise report with changed owners, important decisions, commands/results, configuration names, outstanding external prerequisites and any unresolved risks. Do not paste command history or test logs into the ticket.

### 15. Current implementation review and completion status — 2026-09-08

Independent review found missing Life Setup quota UX, native iOS integration, durable trial history, lifecycle classification under reordered refreshes, and incomplete quota feedback at mutation callers. [Part 2](T0029_part2__billing-completion-corrections.md) records the corrections and completion evidence. Those local gaps are now closed; build/typecheck/lint remain deferred by scope.

Review baseline: model A commit `356e6fb7c7dafba9995f96e9407381545a7a9bca`; model B continued from that snapshot and completed the local implementation.

**Implemented locally:** the repository now owns environment-separated RevenueCat identity and entitlement projection, durable/fenced webhook and reconciliation processing, monotonic trial/transition history, server-authoritative feature switches, and deterministic client billing state. Atomic database guards cover every habit and combined Story expansion path, including imports, Guided Setup selection/recovery/replay, and downgrade behavior. Media uses reservations, deduplicated object accounting, bounded direct/multipart input, structured completion recovery, recoverable cleanup, and resumable account-locked legacy reconciliation. Purchase, returning-customer offer selection, paywall, plan usage, contextual upgrade, acquisition attribution, export, order-independent lifecycle analytics, delivery diagnostics, and operator recovery paths are wired through their production owners.

The reminder implementation has explicit delivery opt-in, Free/Pro schedule policy, transactional enqueue/advancement and account budgets, leases with ambiguous-outcome handling, timezone/quiet-hour/spacing/content suppression, and ownership checks immediately before delivery. Native registration uses the Capacitor Firebase Messaging plugin on Android and iOS with token refresh, account-generation guards, logout revocation, required iOS callback forwarding, pre-sync Firebase configuration validation, and validated notification navigation. Generated native dependencies have been moved from Capacitor Push Notifications to Firebase Messaging; no production or development push-test API remains.

**Offline evidence:** `pnpm test:billing` passes 42/42 and `pnpm test:life-setup` passes 55/55. These suites include lifecycle fencing and arrival-order regressions, atomic quota paths, Life Setup recovery, media completion recovery, real scheduler delivery/suppression outcomes, habit reactivation transport/rollback, returning-offer normalization, client contracts, and migration/reset parity. The UI pattern detector reported no findings and the Firebase validator passes its syntax check. Frozen-lockfile installation remains prior evidence. Per the explicit 2026-09-08 scope decision, build, typecheck, lint, and mobile bundle generation are deferred to the repository end process and are not asserted here.

**External release prerequisites:** real Paddle, App Store, Play Store, RevenueCat, Firebase, and APNs values are not present in this worktree. Purchase/trial/renewal/cancel/refund/restore and cross-platform identity still require sandbox qualification per channel. iOS and Android background/terminated delivery, deep links, deleted destinations, logout/account switching, and token reassignment require signed builds and physical-device qualification. Live migration/backfill, channel and quota switches, reminder dispatch, and production credentials remain intentionally unactivated. The separate account-deletion release prerequisite remains outside this ticket. Accordingly, the two unchecked acceptance criteria above are release gates, not missing local substitute implementations.

**Review scores (engineering judgment, 0–10; not measured completion percentages):** A at handoff: production readiness 2, backend correctness/recovery 3, product integration 2, verification coverage 2, maintainability 5; overall output quality 3. B at local completion: production readiness 6 (external qualification is outstanding), backend correctness/recovery 8.5, product integration 8, verification coverage 8, maintainability 8; overall output quality 8.

**Workflow recommendation:** prefer model B implementing the ticket directly in bounded stages, followed by an independent review. A supplied useful contracts and scaffolding, but B replaced or materially reworked the central billing, quota, storage, reminder, UI, and test paths; the observed handoff does not show significant net time, token, or implementation savings from the A-first pass.

#### Primary Integration References

Verified during planning on 2026-09-07. Use current installed SDK types for exact methods; recheck these specific pages if implementation behavior differs. Do not reopen the whole product strategy.

- RevenueCat Paddle integration and merchant configuration: https://www.revenuecat.com/docs/web/integrations/paddle
- RevenueCat browser SDK: https://www.revenuecat.com/docs/web/web-billing/web-sdk
- RevenueCat Capacitor SDK: https://www.revenuecat.com/docs/getting-started/installation/capacitor
- RevenueCat identity: https://www.revenuecat.com/docs/customers/identifying-customers
- RevenueCat restore settings and store account-token caveats: https://www.revenuecat.com/docs/projects/restore-behavior
- RevenueCat webhook verification, retries and current-state refresh: https://www.revenuecat.com/docs/integrations/webhooks
- RevenueCat lifecycle payloads: https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields
- Apple supported trial durations: https://developer.apple.com/help/app-store-connect/reference/pricing-and-availability/in-app-purchase-and-subscriptions-pricing-and-availability
- Apple subscription presentation: https://developer.apple.com/app-store/subscriptions/
- Google subscription offers: https://support.google.com/googleplay/android-developer/answer/140504
- Paddle payment-required trials: https://developer.paddle.com/concepts/subscriptions/trials/
- Capacitor push platform/token behavior: https://capacitorjs.com/docs/apis/push-notifications
- Capacitor Firebase Messaging compatibility/native setup: https://github.com/capawesome-team/capacitor-firebase/tree/main/packages/messaging

---

### 16. Operator Setup & Production Runbook

This is an ordered activation procedure. Staging and production use separate RevenueCat projects, secrets, D1 databases, R2 buckets, Firebase apps, and products. Never point a staging webhook or Worker at production resources.

#### A. Provider and native setup

1. In each RevenueCat project, create entitlement `pro`, a current offering, and monthly/annual packages containing exactly the configured products:
   - Paddle introductory: `allmydays_pro_monthly`, `allmydays_pro_annual`; configure distinct no-trial monthly/annual returning-customer products and map their identifiers with the variables below.
   - Apple: `co.allmydays.pro.monthly`, `co.allmydays.pro.annual`.
   - Google: subscription `pro_subscription` with base plans `monthly` and `annual`; configure this app as `pro_subscription:monthly` and `pro_subscription:annual`.
2. Set Project → General → Restore behavior to **Keep with original App User ID**. All My Days requires sign-in before checkout and intentionally prevents a store receipt from moving between archive accounts. Support must direct a restore/account-mismatch user back to the original account.
3. Create one environment-filtered webhook per project at `https://<environment-domain>/api/billing/webhooks/revenuecat`. Set its authorization header to `Bearer <REVENUECAT_WEBHOOK_AUTH_SECRET>`, enable HMAC signing, save the one-time signing secret as `REVENUECAT_WEBHOOK_SECRET`, and forward all lifecycle events. The handler validates raw-body HMAC, project, and sandbox/production environment before durable intake.
4. Connect Paddle as Merchant of Record and finish each store's tax, agreements, subscription, trial, and review setup. Prices and eligible trials shown in-app come from the channel SDK, not this document.
5. Follow `docs/mobile-capacitor.md`: provision Firebase apps for `co.allmydays.app`, inject Android `google-services.json` and the iOS Firebase plist through CI, enable the iOS Push Notifications capability, and upload the APNs key to Firebase. Create a least-privilege FCM service account for backend delivery.

#### B. Exact configuration

All switches default off. Set the following independently in each deployment:

| Variable | Purpose |
| :--- | :--- |
| `NUXT_BILLING_ENVIRONMENT` | `staging` or `production`; scopes identities, inboxes, analytics and projections |
| `NUXT_BILLING_ENABLED` | Enables billing status and checkout globally |
| `NUXT_BILLING_QUOTA_ENFORCEMENT` | Server/operator enforcement switch |
| `NUXT_BILLING_PADDLE_ENABLED` / `NUXT_BILLING_APPLE_ENABLED` / `NUXT_BILLING_GOOGLE_ENABLED` | Enables a qualified purchase channel |
| `NUXT_PUBLIC_BILLING_REVENUECAT_WEB_KEY` / `..._IOS_KEY` / `..._ANDROID_KEY` | Channel-specific public SDK keys |
| `REVENUECAT_SECRET_KEY` / `REVENUECAT_PROJECT_ID` | Backend verification credentials |
| `REVENUECAT_WEBHOOK_AUTH_SECRET` / `REVENUECAT_WEBHOOK_SECRET` | Webhook bearer and HMAC secrets |
| `BILLING_PRODUCT_<CHANNEL>_PRO_MONTHLY` / `..._ANNUAL` | Exact configured product/base-plan identifiers |
| `BILLING_PRODUCT_PADDLE_PRO_MONTHLY_RETURNING` / `..._ANNUAL_RETURNING` | Distinct no-trial Paddle product identifiers required before web checkout is enabled for known prior-trial accounts |
| `BILLING_ACQUISITION_ROLLOUT_AT` | ISO timestamp separating new-account acquisition offers |
| `BILLING_OPERATIONS_SECRET` | High-entropy bearer for internal backfill/replay/diagnostics |
| `NUXT_REMINDERS_ENABLED` | Enables server dispatch after device qualification |
| `FCM_PROJECT_ID` / `FCM_CLIENT_EMAIL` / `FCM_PRIVATE_KEY` | FCM HTTP v1 credentials |

Use `pnpm exec wrangler secret put <NAME> --config wrangler.staging.jsonc` (or `wrangler.jsonc`) for every secret. Keep public keys and non-secret switches in the environment-specific Worker vars. Never commit provider values.

#### C. Disabled schema deployment and backfill

1. Deploy code with billing channels, quota enforcement, and reminder dispatch still false. Apply the additive migration:

   ```bash
   pnpm exec wrangler d1 execute tracker-app-preview --config wrangler.staging.jsonc --remote --file server/db/migrations/0029_billing_entitlements_usage_limits.sql
   pnpm exec wrangler d1 execute tracker-app --config wrangler.jsonc --remote --file server/db/migrations/0029_billing_entitlements_usage_limits.sql
   ```

   Run only the line for the intended environment. Verify parity without mutating rows:

   ```bash
   pnpm exec wrangler d1 execute tracker-app-preview --config wrangler.staging.jsonc --remote --command "SELECT type,name FROM sqlite_schema WHERE name LIKE 'billing_%' OR name LIKE 'media_%' OR name LIKE 'reminder_%' OR name LIKE 'push_device_%' ORDER BY type,name"
   ```

2. List account IDs requiring media reconciliation using an operator-controlled D1 query; do not put IDs in ordinary logs. Dry-run every account first. Then page the authenticated endpoint until `nextCursor` is null; the first real page creates the environment-scoped RevenueCat identity and locks that account against new uploads until final parity succeeds.

   ```bash
   export BILLING_BASE_URL=https://staging.example.invalid
   export BILLING_USER_ID=<uuid>
   export BILLING_OP_TOKEN=<BILLING_OPERATIONS_SECRET>
   curl --fail-with-body -sS "$BILLING_BASE_URL/api/internal/billing/media-backfill" \
     -H "authorization: Bearer $BILLING_OP_TOKEN" -H "content-type: application/json" \
     --data "$(jq -nc --arg userId "$BILLING_USER_ID" '{userId:$userId,dryRun:true,limit:25}')"
   export BILLING_CURSOR=
   while :; do
     response="$(curl --fail-with-body -sS "$BILLING_BASE_URL/api/internal/billing/media-backfill" \
       -H "authorization: Bearer $BILLING_OP_TOKEN" -H "content-type: application/json" \
       --data "$(jq -nc --arg userId "$BILLING_USER_ID" --arg cursor "$BILLING_CURSOR" \
         '{userId:$userId,limit:25,finalize:true} + (if $cursor=="" then {} else {cursor:$cursor} end)')")" || exit 1
     printf '%s\n' "$response" | jq '{scanned,knownObjects,unknownObjects,missingObjects,nextCursor,discrepancy}'
     BILLING_CURSOR="$(printf '%s' "$response" | jq -r '.nextCursor // empty')"
     [ -z "$BILLING_CURSOR" ] && break
   done
   ```

   Do not enable uploads/enforcement for accounts with unknown objects, discrepancy, or a non-`ready` media state. Missing legacy objects are review items, never automatic deletion candidates.

3. Query operator diagnostics and require zero unexplained drift/backlog before activation:

   ```bash
   curl --fail-with-body -sS "$BILLING_BASE_URL/api/internal/billing/diagnostics" \
     -H "authorization: Bearer $BILLING_OP_TOKEN" | jq
   ```

#### D. Qualification and activation

1. In RevenueCat sandbox/test stores, qualify monthly and annual purchase/trial, pending/cancel, renewal, billing issue/grace, expiration, refund, restore on the original account, restore mismatch on a second account, and one account opened on another platform. Confirm D1 projection and history after webhook plus scheduled reconciliation.
2. Build native projects with `pnpm mobile:sync`. On both iOS and Android, explicitly enable notifications, background and terminate the app, receive an FCM reminder from the real scheduler, follow check-in/habit/story/resurfacing links, delete the destination and retry, switch accounts, and verify logout/token reassignment.
3. The checked-in Cloudflare configs own `* * * * *` minute work (webhook reconciliation, entitlement recovery, media cleanup, reminders, analytics) and `0 * * * *` bounded hourly work (daily usage batches and ingestion cleanup). There is no public reminder-dispatch endpoint.
4. Activate in this order, observing diagnostics between steps: `NUXT_BILLING_ENABLED=true` with every channel false; verify reconciliation; set `NUXT_BILLING_QUOTA_ENFORCEMENT=true`; enable one qualified purchase channel at a time; finally set `NUXT_REMINDERS_ENABLED=true`. Never use a client flag or URL to bypass server access.

#### E. Replay, alerts, and rollback

- Replay one failed/ignored inbox item without losing attempt history:

  ```bash
  export BILLING_INBOX_ID=<provider:project:environment:event-id>
  curl --fail-with-body -sS "$BILLING_BASE_URL/api/internal/billing/webhook-replay" \
    -H "authorization: Bearer $BILLING_OP_TOKEN" -H "content-type: application/json" \
    --data "$(jq -nc --arg id "$BILLING_INBOX_ID" '{id:$id,processNow:true}')"
  ```

  RevenueCat dashboard Retry is also safe: durable event identity deduplicates redelivery. A signed-in user can request bounded current-state reconciliation with `POST /api/billing/refresh`.
- Alert on stable codes from Worker logs and diagnostics: `webhook_signature_invalid`, `billing_webhook_backlog`, `billing_product_mapping_unknown`, `billing_reconciliation_pending`, `media_accounting_not_ready`, `media_accounting_drift`, `media_cleanup_pending`, `reminder_queue_pending`, `reminder_invalid_token_outcomes`, and `billing_analytics_backlog`. Set age/count thresholds from observed staging baselines; never include archive text, filenames, email, tokens, receipts, or webhook bodies.
- For an incident, first set `NUXT_REMINDERS_ENABLED=false` and all three channel switches false. Keep `NUXT_BILLING_ENABLED=true` so verified entitlements and webhook reconciliation continue. If valid Free-limit expansion is being blocked, temporarily set the auditable server-only `NUXT_BILLING_QUOTA_ENFORCEMENT=false`; restore it after diagnosis. Keep all migration, identity, entitlement, media-accounting, inbox and outbox tables. Never roll back by dropping data or granting durable Pro access.
- Account deletion and external subscription cancellation remain separate. This repository does not currently contain an account-deletion flow; implementing one, including source-aware subscription-management guidance before confirmation, is an independent store-release prerequisite. Store qualification must verify that future flow and must not treat deletion as subscription cancellation.
