# T0034 — Billing activation, account deletion and release qualification

Status: Open — pending payment-provider integration, deletion completion and release qualification.
Type: ui+api+operations
Created: 2026-10-01
Parent: [T0029](T0029__billing-entitlements-and-usage-limits.md), including [Part 2](T0029_part2__billing-completion-corrections.md).
Related implementation: [T0030](archive/T0030__data-portability-account-deletion-and-media-lifecycle.md), including [Part 2](archive/T0030_PART2__production-completion.md).
Review baseline: `e8a0bd3a`; repository review, not a new sandbox or live billing qualification.
Scope extension (2026-10-05): complete account deletion, provider cancellation and recovery of remaining paid access end to end. The behavior below supersedes the existing blanket "deletion does not cancel subscriptions" copy and the original-account-only restore rule specifically for permanently deleted accounts. This is planned work, not evidence that deletion has been enabled or qualified.


## Status

_As of 2026-10-17._
- **Outcome so far:** code is complete for everything decided. Deletion scope now follows the owner's 2026-10-13 decision (§5): web deletion cancels the Razorpay subscription and ends Pro time with no refund (T0053; Cashfree, T0041, before 2026-12-01); App Store and Google Play subscriptions are cancelled by the user in the store, which the Delete view says and links to; recovering paid time after deletion is deferred (K14). The sandbox-on-production policy (migration 0057) is implemented, not applied anywhere.
- **Verified evidence:** none; 0 of 9 boxes. Every remaining box needs real providers, signed builds or devices.
- **Decided (owner):** all channels at launch; USD $7.99/$49.99, INR ₹299/₹1,999; no trials at launch; sandbox purchases count only for operator-approved accounts (`POST /api/internal/billing/sandbox-approvals`), kept out of revenue metrics.
- **Findings:** RevenueCat promotional grants do not unlock Pro; qualify the same product id in sandbox and production.
- **Next (owner):** store products and RevenueCat offerings, signed sandbox builds, disposable test accounts, then the qualification table below. Preview deletion works end to end (2026-10-17). Live test (owner, 2026-10-22): the owner buys Pro on production with a real web payment after the account move.

## Objective

Once the providers are connected, complete the real purchase-to-access journey, correct integration issues found with actual provider responses, and qualify release on web, iOS and Android. Close T0029 only when its remaining purchase and reminder acceptance criteria have evidence, or an explicit owner-approved scope change records a deferred platform/feature.

Also deliver a complete deletion journey per the owner's 2026-10-13 decision: erase the account and its content, stop web renewal (Razorpay, T0053), and send App Store / Google Play subscribers to their store to cancel. Extend T0030's existing workers and lifecycle guards; do not build a second deletion system.

## Current state

- Implemented: account/environment-scoped billing identity; server-verified entitlement snapshots; durable authenticated webhook intake and reconciliation; atomic habit/Story/storage limits; downgrade preservation; purchase/restore/manage adapters; contextual paywalls and draft continuation; reminder scheduling and native messaging integration.
- `tests/billing.test.ts` contains focused coverage for quota races, stale entitlement writers, lifecycle ordering, trial history, account switches, media accounting and scheduler behavior. These are implementation checks, not proof that configured providers or signed builds work. No tests were rerun for this planning review.
- `billingSdk.ts` has real RevenueCat web and Capacitor adapters, not a mock checkout. Configuration still contains default product identifiers, and channel availability requires enabled switches plus provider credentials. Checked-in preview configuration enables quota enforcement but does not enable purchase channels.
- T0029 still explicitly leaves real purchase/restore/manage and native reminder delivery unchecked. Its September completion report describes historical configuration, not today's deployed state. Do not assume its migration, backfill or Firebase tasks are all still outstanding.
- T0030 now owns full export/deletion behavior. Workers Paid and export UI restoration do not establish billing readiness. The dev-only Free/Pro override also does not establish payment readiness.
- Deletion review (2026-10-05, w5 implementation): OTP/session binding, atomic lifecycle admission, durable storage/database/auth cleanup and RevenueCat customer deletion exist. No underlying subscription cancellation is performed. Billing rows are erased before the provider phase; the saved provider references contain customer identity but no durable per-subscription cancellation outcome. New signup creates a new Supabase identity and random billing identity, so matching email alone does not restore Pro. Web's SDK restore method is a no-op. Reinspect these owners in the implementation checkout before changing them.
- Preview audit (2026-10-05): both deletion gates remain off. The deployed bindings and embedded defaults lack the Supabase service-role key, deletion signing secret, account-data operations secret and RevenueCat cleanup credentials. One uncertain media producer remains unresolved. Recheck current state; none of these findings authorizes discarding a producer record or treating a flag change as release qualification.

## Scope and decisions to preserve

Web billing is Razorpay Subscriptions (a payment aggregator, not a merchant of record) bridged into RevenueCat by T0053 (it replaced Cashfree, T0041, whose code was deleted 2026-12-01); Apple/Google native purchases; RevenueCat is the single access authority. Keep the backend's verified entitlement and database quota projection authoritative; a checkout return, SDK entitlement or dev override must never substitute for server verification.

Preserve Free/Pro, annual default, USD base prices $7.99/month and $49.99/year, current limits (3 active habits, 8 Story items, 250 MB Free; 20 GB Pro), reminders on every plan (not a limit), unlimited text journaling and existing internal safety caps. Show actual localized provider prices and eligible trial terms. Retain the planned 30-day web/Android and one-calendar-month iOS trial, with the provider's actual eligibility authoritative and durable account trial history respected. Preserve T0031's latest reminder scope: reminders for every eligible habit on either plan survive downgrade; custom schedules remain Pro-only and Weekly Review remains retired.

Require sign-in before purchase/restore, stable opaque account mapping across platforms, isolated staging/production identities and products, and the original-account restore policy for existing accounts. Recovery of paid time after permanent deletion is deferred (K14); do not enable unrestricted transfers between live accounts. Preserve historical data, editing, logging, export and deletion after downgrade. Free limits block expansion, not access to existing history.

In scope: provider configuration alignment, integration corrections, focused purchase/deletion UX fixes, entitlement lifecycle qualification, deletion and subscription cancellation, verified recovery after deletion, remaining reminder evidence, operator documentation and controlled activation. Out of scope: pricing/limit redesign, new tiers, alternate processors, native-to-web purchase steering, custom receipt/proration engines, automatic refunds, account deactivation or scheduled deletion, broad analytics work, export redesign, or general UI polish. Build/lint/typecheck belong to the later end process.

## Relevant owners

| Area | Preserve/extend these owners |
| --- | --- |
| Policy and server access | `lib/domain/billing.ts`, `server/utils/billingConfig.ts`, `server/utils/entitlements.ts`, `server/db/repositories/billing.ts`, `usage.ts` |
| Provider and recovery | `server/utils/revenueCat.ts`, `billingReconciliation.ts`, `server/api/billing/**`, `server/api/internal/billing/**`, `server/utils/scheduledWork.ts` |
| Purchase UX and identity | `app/utils/billingSdk.ts`, `lib/domain/billingClient.ts`, `app/composables/useBilling.ts`, `useBillingPaywall.ts`, `app/components/billing/**` |
| Deletion admission and cleanup | `server/api/account/deletion/**`, `server/db/repositories/accountLifecycle.ts`, `server/utils/accountDeletionSecurity.ts`, `accountDeletionJobs.ts`, `accountStorageProducers.ts`, `server/api/internal/account-data/**` |
| Deletion UX and ownership | `app/components/account/AccountDataModal.vue`, `app/composables/useAccountData.ts`, `docs/account-data-ownership.json`, `docs/account-data-ownership.md`, `docs/account-data-operations.md`, `tests/account-data.test.ts` |
| Deployment | `nuxt.config.ts`, `wrangler.staging.jsonc`, `wrangler.jsonc`, native projects, T0029 section 16 |
| Native delivery | `server/utils/reminderScheduler.ts`, `fcm.ts`, reminder repositories, `app/composables/useNativeCapabilities.ts`, `ios/App/App/AppDelegate.swift`, `docs/mobile-capacitor.md` |
| Existing evidence | `tests/billing.test.ts`, `tests/story-life-setup.test.ts`, `docs/notification-retention-runbook.md`, `docs/account-data-operations.md` |

Use existing web/mobile modal and control patterns. Read the relevant design documents only when correcting UI. Follow current notification scope if another landed ticket retires Weekly Review or other reminder types; reconcile T0029's acceptance wording explicitly rather than restoring removed features.

## Upgrade screen and refunds (added 2026-10-16)

Owner-approved direction (2026-10-16); ask the owner the open choices below, and the browser verification mode, before UI work.

- **One upgrade component, two placements.** On Plans & usage, a Free account sees the upgrade content inline (benefits, Annual/Monthly choice with Annual default, price per period, "Renews at … unless cancelled", Terms and Privacy links, Restore) with one Subscribe button that opens the store purchase sheet directly. Contextual (limit reached) and acquisition triggers keep the modal with the same content. `PaywallModal.vue` already splits its content (`createReusableTemplate`); extract it rather than duplicating it. Apple 3.1.2 requires that title, length, price, contents, renewal and the links sit on the screen that starts the purchase, so no bare button may skip them; the inline section is also the App Review screenshot.
- **Conversion content, in order of expected impact:** show the annual saving ("save 48%": $49.99 vs 12 × $7.99); lead with benefits rather than limits ("Keep every memory, with 20 GB for photos and video"); show the refund promise (T0040 D5) next to the button.
- **Web:** Razorpay needs currency and a phone number, and for INR the State, so web cannot be one tap. Open choice: inline on web too, or keep the modal on web.
- **Measure, don't assume:** `paywall_viewed` must fire with `trigger: 'settings'` when the inline section is shown (once per visit), so settings-started and limit-started upgrades can be compared after launch (KIM K13).
- **Open choices for the owner:** web placement (above); the exact benefit lines.
- **Refund mechanics (T0040 D5):** Google Play refunds within the 14-day promise through RevenueCat/Play's refund API (operator action, like the web reversal endpoint); App Store refunds stay with Apple: set RevenueCat's *Refund request handling* to recommend granting within 14 days of the first purchase, and link Apple's refund request from the policy and the Apple manage flow. Qualify one sandbox refund per store with the existing refund/revocation checks.

## Work to complete

### 1. Reconcile the real configuration and catalog

Produce a compact per-environment/per-channel configuration and qualification table. Verify real product/price/base-plan IDs, offerings, `pro` entitlement mappings, trial eligibility, returning-customer prices, public SDK keys and server credentials against the installed SDKs and actual provider data. Replace default identifiers through the existing configuration owner where necessary. Every package the adapter selects, including returning web packages, must be present in the selected offering.

Web billing is Razorpay bridged into RevenueCat's External Purchases ([T0053](T0053__razorpay-web-billing.md) and `docs/web-billing-operations.md` own its configuration). Configure RevenueCat-to-app webhooks separately from the Razorpay bridge. Do not assume the repository's friendly default names are provider IDs.

Configure the current raw-body webhook bearer/HMAC contract and environment filtering, using project-specific credentials. Prove the actual emitted header/payload matches the handler and the configured API key belongs to the intended project; the stored project label alone is not proof. Preserve signature verification, bounded payloads and duplicate handling. Reference [RevenueCat webhooks](https://www.revenuecat.com/docs/integrations/webhooks).

Separate Worker runtime vars/secrets from build inputs and bundled mobile public configuration. Record the exact existing variable names from T0029 section 16, the target environment, and where each value is installed. Never include secret values in the ticket, logs or commits.

### 2. Complete the real checkout, restore and management journey

Qualify each channel through the existing adapter. Correct any mismatch in package selection, price/trial display, SDK error codes, checkout return, restore behavior or subscription-management navigation using actual SDK/provider evidence.

After payment, show success only when server verification grants Pro. While verification is delayed or the payment outcome is ambiguous, preserve the pending state, prevent another charge attempt and provide refresh/recovery. Confirm recovery after reopening the app, not only within the original checkout session. User cancellation must leave a normal retryable state; pending store approval and account mismatch need their existing distinct guidance.

Once Pro is verified, clear stale Free blockers and update usage/capabilities across settings and contextual flows, including a second device. Preserve habit/Story/media drafts and Guided Life Setup selections. Continue the intended action safely; do not automatically submit a previously unconfirmed destructive or multi-item operation. Existing Pro subscribers manage their subscription through its original provider rather than being prompted to buy again.

Confirm that logout/account switching during a store sheet cannot grant access or apply a late response to the new account. A restore on the wrong app account must guide recovery without transferring an existing account's entitlement or encouraging another charge; separately record the deleted-subscriber restore behavior (qualification item 6). Handle multiple valid provider subscriptions without removing access when only one ends.

### 3. Qualify entitlement lifecycle and recovery

Use real sandbox transactions and provider events to verify trial conversion, renewal, cancel-at-period-end, reactivation, expiry, refund/revocation, billing issue/grace and recovery. Confirm historical content survives and only expansion is blocked after effective downgrade. Cancellation intent alone must not remove already-paid access.

Verify duplicate/delayed events and temporary provider failures converge through the existing inbox, leases, retries and scheduled reconciliation. Do not add another polling loop or reconciliation service. A provider outage must not appear as a confirmed Free quota or invite repurchase. Unknown products/events must be diagnosable without exposing private data or granting unverified access.

Use fresh qualification accounts without dev plan overrides, and verify the override endpoint is unavailable in deployed production. Provider-confirmed state must drive both displayed plan and actual mutation admission.

### 4. Finish release operations and the remaining T0029 evidence

Inspect current schema/history, quota projection and media-accounting readiness before applying anything. Do not blindly rerun migration 0029, reinitialize account mappings, disable existing quotas or repeat completed backfills from the historical runbook. Apply only genuinely pending changes through the normal authorized release workflow.

Verify the deployed minute/hourly scheduled work includes billing reconciliation and necessary cleanup. Retain existing bounded processing, retry/backoff and due-work probes. Set up actionable diagnostics for rejected webhooks, unmapped products, old pending purchases and reconciliation backlog; optional PostHog delivery must not gate subscription correctness.

Close the remaining reminder criterion with signed-device evidence on iOS and Android: real background/terminated delivery, correct destination, opt-out/account-switch behavior. Reminders are no longer a plan limit (2026-10-13, migration `0055`), so a Pro-to-Free change must leave every schedule running. Reuse prior recorded evidence where it remains applicable; connecting payments does not itself prove FCM/APNs delivery.

Activate qualified channels independently through the existing switches. Preserve verified subscriber access and reconciliation if new checkout admission is rolled back. Record the rollback procedure and runbook corrections. A web-only release is permissible while native channels remain disabled, but it does not close all-platform T0029 without an explicit scope decision.

### 5. Deletion and subscriptions (decided 2026-10-13)

Owner decision (T0041): cancelling a subscription (Settings → Plan) and deleting the account stay separate; there is no scheduled "delete at period end". This supersedes the earlier plan for server-side Google cancellation and returning-purchaser recovery.

| Purchase provider | Deletion behavior (implemented) |
| --- | --- |
| Razorpay (web) | Deletion records a durable cancellation; web sync cancels the Razorpay subscription and posts `will_not_renew` to RevenueCat. Remaining Pro time ends with the account; no automatic refund (support may refund through `/api/internal/billing/web-reversal`). The Delete view offers "Stop renewal instead". |
| App Store, Google Play | Not cancelled by deletion. The Delete view states it per source, links to the store's subscription manager and requires an acknowledgment. Opening the manager is not recorded as cancellation. |

Implemented: per-source subscription display and acknowledgment, deletion blocked up front when the server reports it switched off (`GET /api/account/deletion`), the operation ID shown after deletion as the support reference (operator diagnostics look it up), and the KV deletion ledger that keeps restores from reviving a deleted account (T0037).

Deferred (K14): moving a deleted subscriber's remaining paid time to a new account. A deleted App Store / Google Play subscriber who did not cancel keeps paying the store; whether **Restore purchases** on a new account recovers it depends on RevenueCat's restore behavior after customer deletion. Qualify and record that behavior (item 6 below) before launch; do not enable transfer-on-login or unrestricted sharing to make it work.

#### Qualification and activation

Install and verify the actual environment-specific Supabase, deletion-signing, account-data operations, RevenueCat and cancellation-provider credentials through secret storage. Verify OTP email delivery/template, provider permissions, D1/R2 bindings, schema, scheduled processing and recovery access. Record preview and production separately. Enable the code switch and D1 admission gate only in the qualified environment; preserve rollback that stops new requests while accepted cleanup/cancellation continues.

Update the account-data ownership inventory/runbook, billing runbook, affected privacy/help copy and T0030 completion evidence to match the decided cancellation behavior. Keep implementation within the owners above and add migrations only where durable state actually requires them. Do not mark this scope complete merely because a disposable Free account can be removed.

Provider references reviewed 2026-10-05; recheck supported operations and installed SDK behavior during implementation:

- [Apple: account deletion and auto-renewable subscriptions](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- [RevenueCat: customer deletion](https://www.revenuecat.com/docs/dashboard-and-metrics/customer-profile), [restore behavior](https://www.revenuecat.com/docs/projects/restore-behavior), and [restoring purchases](https://www.revenuecat.com/docs/getting-started/restoring-purchases)

## Minimal critical verification

Run relevant existing billing and account-data regressions and add focused coverage for the cancellation/recovery invariants and integration defects corrected in this ticket. Keep a small sanitized evidence table with channel/build/environment, expected outcome, actual result and unresolved blocker. Never commit receipts, access tokens or personal payloads.

1. **Purchase and cross-device access, each released channel:** eligible annual trial/purchase; verify monthly package availability and price/cadence mapping; server grants Pro; another device receives it; a formerly blocked real mutation succeeds. Confirm returning-account offer eligibility separately.
2. **Recovery and identity:** cancel checkout; delayed verification/pending approval then recover without a second charge; restore to the original account; reject wrong-account restore and late account-switch results. Exercise the real channel-specific error paths.
3. **Lifecycle and retained data:** cancel, expire and restore/re-purchase using sandbox acceleration; verify renewal, grace/recovery and refund events through the server; replay one event and delay another. Confirm plan, mutation limits, retained history and management access agree.
4. **Native reminders:** one real background delivery and safe tap per native platform, plus account-switch/opt-out suppression, and reminders unchanged after a downgrade. Existing deterministic tests cover the wider timing/race matrix.
5. **Deletion, each released provider:** delete a disposable Free account and a subscribed account; verify OTP or re-authentication, final confirmation, Razorpay subscription cancelled with no refund, the store warning and manager link, auth/session/export/phone-upload rejection, data/media removal and unaffected unrelated accounts.
6. **Store subscriber after deletion:** delete an account whose sandbox store subscription is still renewing, sign up anew and tap Restore purchases; record what RevenueCat does (transfer, refusal or alias) and that no history returns. Decide K14 handling from the result.
7. **Recovery and races:** existing deterministic tests cover lost responses, provider outages, duplicate acceptance and late webhooks; run one real Razorpay test-mode cancellation through a deletion.

These are provider/signed-device qualification steps, not a request for a broad browser audit. Historical mocked pass counts are not release evidence. Production smoke purchases and destructive account tests require the appropriate explicit authorization.

## Qualification table

Sanitized evidence only (channel, build, environment, expected, actual, blocker). Config as checked in on 2026-10-17; `pnpm release:config --live <env>` lists the Worker secrets each enabled flag needs.

| Channel | Environment | Config switches | Purchase / restore / manage | Lifecycle | Deletion | Native reminders | Blocker |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Web (Razorpay) | preview | billing and web on (Razorpay test mode) | not run | not run | gates off | n/a | deletion secrets and D1 gate (T0035) |
| Web (Razorpay) | production | all billing off | not run | not run | gates off | n/a | Razorpay live keys, webhook and plans on production, RevenueCat production app (T0035, T0053 Phase 3) |
| iOS (App Store) | preview, production | Apple billing off | not run | not run | gates off | not run | App Store Connect products, signed sandbox build (K6) |
| Android (Google Play) | preview, production | Google billing off | not run | not run | gates off | not run | Play products, signed build (K6) |

## Human prerequisites and final checks

Supply merchant/store approvals, the real catalog, RevenueCat project access/configuration, webhook credentials through secret storage, and signed sandbox builds/test accounts. Confirm the actual checkout domains, support/refund/cancellation wording and receipts. No credentials should be pasted into repository documents.

Also supply deletion credentials and disposable accounts with provider subscriptions. Qualify deletion only on those designated accounts; do not apply test cancellation to existing real subscribers.

For the final human check: buy/restore on each released platform, confirm Pro on another device, open Manage subscription and cancel, then confirm history remains accessible after sandbox expiry. Separately, delete a designated subscribed test account and confirm the provider-specific outcome (web renewal stopped; store warning shown). On native builds, receive and open one reminder with the app backgrounded. Record any unavailable platform as blocked rather than marking it passed.

## Acceptance and closure

- [ ] Real purchases, restore and management work on every released channel; displayed offers match provider terms.
- [ ] Server-verified Pro propagates across devices and removes quota blockers without losing draft work or requiring a second purchase.
- [ ] Lifecycle, outage, duplicate-event and wrong-account scenarios preserve correct access and user data.
- [ ] Runtime/build configuration, schema/accounting readiness, scheduled recovery and rollback are documented and verified for the deployment.
- [ ] Web/mobile deletion erases the account and owned data through T0030's verified lifecycle, with truthful availability, progress and completion handling.
- [ ] Web deletion stops Razorpay renewal (no refund) with real test-mode evidence; store subscribers see the per-store warning and manager link; RevenueCat's restore behavior for a deleted store subscriber is recorded.
- [ ] Deletion credentials, both admission gates, scheduled processors and operator recovery are documented and qualified in the target environment; T0030's ownership/runbook and completion evidence are updated.
- [ ] T0029's remaining native reminder qualification has evidence or an explicit approved scope disposition.
- [ ] Carried from T0049 (2026-10-28): a Free user buying Pro from the Life Setup over-limit offer (web redirect and native) returns to the same review with the selection intact and saves all; a cancelled purchase changes nothing; a quota-rejected save shows the offer again. With purchasable offers, the Pro screen shows the annual total, monthly equivalent and saving (about 48% USD, 44% INR).
- [ ] T0029 and Part 2 link to dated evidence; unqualified channels and remaining external blockers are stated accurately. T0029 remains open until its full agreed scope is satisfied.

Deliver focused code/configuration corrections, any necessary durable-state migration, updated billing/account-data operational documentation and the qualification table. T0034 remains open until the added deletion/cancellation/recovery scope is satisfied as well as the billing criteria. Do not reopen completed architecture or unrelated product work.
