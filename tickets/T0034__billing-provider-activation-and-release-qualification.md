# T0034 — Billing activation, account deletion and release qualification

Status: Open — pending payment-provider integration, deletion completion and release qualification.
Type: ui+api+operations
Created: 2026-10-01
Parent: [T0029](T0029__billing-entitlements-and-usage-limits.md), including [Part 2](T0029_part2__billing-completion-corrections.md).
Related implementation: [T0030](archive/T0030__data-portability-account-deletion-and-media-lifecycle.md), including [Part 2](archive/T0030_PART2__production-completion.md).
Review baseline: `e8a0bd3a`; repository review, not a new sandbox or live billing qualification.
Scope extension (2026-10-05): complete account deletion, provider cancellation and recovery of remaining paid access end to end. The behavior below supersedes the existing blanket "deletion does not cancel subscriptions" copy and the original-account-only restore rule specifically for permanently deleted accounts. This is planned work, not evidence that deletion has been enabled or qualified.


## Status

_As of 2026-10-14._
- **Outcome so far:** Planning only. The 2026-10-12 provider change moves web billing from Paddle to **Cashfree + RevenueCat External Purchases**. [T0041](T0041__cashfree-web-billing-and-revenuecat-bridge.md) now owns that implementation, including Cashfree cancellation on deletion and support-assisted recovery. T0034 keeps:
  - real-provider qualification on every channel;
  - deletion/cancellation ordering and the Apple/Google paths;
  - returning-purchaser recovery;
  - the remaining T0029 reminder evidence;
  - the evidence table.
- **Verified evidence:** none. 0 of 11 acceptance boxes checked. As of 2026-10-13, T0041 has locally implemented web cancellation on deletion (durable intent, deferred RevenueCat customer deletion) and the operator refund endpoint; qualification is still owed here.
- **Remaining:** everything below. Read "Paddle" in the sections below as "the web provider (Cashfree, per T0041)". T0041's decisions override any Paddle-specific step here, including web restore and portal.
- **Decided 2026-10-12 (owner):**
  - all channels at launch;
  - USD $7.99/$49.99 and INR ₹299/₹1,999;
  - **no trials at launch on any channel** (no store intro offers);
  - expiry follows the existing downgrade contract.
- **New blocker (2026-10-14, Astra finding, verified in code):** production rejects sandbox RevenueCat webhooks (`server/api/billing/webhooks/revenuecat.post.ts` environment check) and ignores sandbox subscriptions (`environmentMatches` in `server/utils/revenueCat.ts`). Apple App Review and TestFlight testers buy in **sandbox** against the production backend, so Pro would never unlock: a review rejection and a broken beta. Play test tracks charge real money unless the buyer is a license tester. Needs a server-controlled policy that accepts verified sandbox purchases on production for approved accounts (beta testers, the review demo account) while keeping them out of live financial records. Trace webhook admission, entitlement normalization, reconciliation and identity together. Required before the production beta ([T0045](T0045__production-beta-and-public-release.md)).
- **Reconcile first:** T0041's newer decisions (store subscriptions cancelled in-store, deletion ends remaining paid time, support-assisted recovery deferred, ON_DEMAND renewals) override older scope in §5 here; do not implement superseded recovery or cancellation work.
- **Decided 2026-10-14 (owner): sandbox-on-production policy.** Production honours verified sandbox purchases only for operator-approved accounts: the App Review demo account, the owner, and accepted beta testers. Those entitlements are flagged as sandbox, excluded from revenue and financial records, and end when the sandbox subscription lapses; any other account's sandbox purchase stays ignored. Approval is server-controlled, never client-claimed. Also check whether RevenueCat promotional grants reach the entitlement projection, in case testers get Pro for the whole beta that way.
- **Decisions needed from the human:** after T0041:
  - signed sandbox builds;
  - disposable subscribed accounts;
  - store setup;
  - authorization to enable the deletion gates for qualification.

## Objective

Once the providers are connected, complete the real purchase-to-access journey, correct integration issues found with actual provider responses, and qualify release on web, iOS and Android. Close T0029 only when its remaining purchase and reminder acceptance criteria have evidence, or an explicit owner-approved scope change records a deferred platform/feature.

Also deliver a complete deletion journey: erase the account and its content, stop future subscription renewal wherever the provider permits server cancellation, clearly handle Apple-managed cancellation, and let a returning verified purchaser recover the remaining paid period without recovering deleted content or paying twice. Extend T0030's existing workers and lifecycle guards; do not build a second deletion system.

## Current state

- Implemented: account/environment-scoped billing identity; server-verified entitlement snapshots; durable authenticated webhook intake and reconciliation; atomic habit/Story/storage limits; downgrade preservation; purchase/restore/manage adapters; contextual paywalls and draft continuation; reminder scheduling and native messaging integration.
- `tests/billing.test.ts` contains focused coverage for quota races, stale entitlement writers, lifecycle ordering, trial history, account switches, media accounting and scheduler behavior. These are implementation checks, not proof that configured providers or signed builds work. No tests were rerun for this planning review.
- `billingSdk.ts` has real RevenueCat web and Capacitor adapters, not a mock checkout. Configuration still contains default product identifiers, and channel availability requires enabled switches plus provider credentials. Checked-in preview configuration enables quota enforcement but does not enable purchase channels.
- T0029 still explicitly leaves real purchase/restore/manage and native reminder delivery unchecked. Its September completion report describes historical configuration, not today's deployed state. Do not assume its migration, backfill or Firebase tasks are all still outstanding.
- T0030 now owns full export/deletion behavior. Workers Paid and export UI restoration do not establish billing readiness. The dev-only Free/Pro override also does not establish payment readiness.
- Deletion review (2026-10-05, w5 implementation): OTP/session binding, atomic lifecycle admission, durable storage/database/auth cleanup and RevenueCat customer deletion exist. No underlying subscription cancellation is performed. Billing rows are erased before the provider phase; the saved provider references contain customer identity but no durable per-subscription cancellation outcome. New signup creates a new Supabase identity and random billing identity, so matching email alone does not restore Pro. Web's SDK restore method is a no-op. Reinspect these owners in the implementation checkout before changing them.
- Preview audit (2026-10-05): both deletion gates remain off. The deployed bindings and embedded defaults lack the Supabase service-role key, deletion signing secret, account-data operations secret and RevenueCat cleanup credentials. One uncertain media producer remains unresolved. Recheck current state; none of these findings authorizes discarding a producer record or treating a flag change as release qualification.

## Scope and decisions to preserve

Web billing is Cashfree (a payment aggregator, not a merchant of record) bridged into RevenueCat by T0041; Apple/Google native purchases; RevenueCat is the single access authority. Keep the backend's verified entitlement and database quota projection authoritative; a checkout return, SDK entitlement or dev override must never substitute for server verification.

Preserve Free/Pro, annual default, USD base prices $7.99/month and $49.99/year, current limits (3 active habits, 8 Story items, 250 MB Free; 20 GB Pro), reminders on every plan (not a limit), unlimited text journaling and existing internal safety caps. Show actual localized provider prices and eligible trial terms. Retain the planned 30-day web/Android and one-calendar-month iOS trial, with the provider's actual eligibility authoritative and durable account trial history respected. Preserve T0031's latest reminder scope: reminders for every eligible habit on either plan survive downgrade; custom schedules remain Pro-only and Weekly Review remains retired.

Require sign-in before purchase/restore, stable opaque account mapping across platforms, isolated staging/production identities and products, and the original-account restore policy for existing accounts. Section 5 defines the narrow recovery exception after permanent deletion; do not enable unrestricted transfers between live accounts. Preserve historical data, editing, logging, export and deletion after downgrade. Free limits block expansion, not access to existing history.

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
- **Web:** Cashfree needs currency, and for INR the State and a phone number, so web cannot be one tap. Open choice: inline on web too, or keep the modal on web.
- **Measure, don't assume:** `paywall_viewed` must fire with `trigger: 'settings'` when the inline section is shown (once per visit), so settings-started and limit-started upgrades can be compared after launch (KIM K13).
- **Open choices for the owner:** web placement (above); the exact benefit lines.
- **Refund mechanics (T0040 D5):** Google Play refunds within the 14-day promise through RevenueCat/Play's refund API (operator action, like the web reversal endpoint); App Store refunds stay with Apple: set RevenueCat's *Refund request handling* to recommend granting within 14 days of the first purchase, and link Apple's refund request from the policy and the Apple manage flow. Qualify one sandbox refund per store with the existing refund/revocation checks.

## Work to complete

### 1. Reconcile the real configuration and catalog

Produce a compact per-environment/per-channel configuration and qualification table. Verify real product/price/base-plan IDs, offerings, `pro` entitlement mappings, trial eligibility, returning-customer prices, public SDK keys and server credentials against the installed SDKs and actual provider data. Replace default identifiers through the existing configuration owner where necessary. Every package the adapter selects, including returning Paddle packages, must be present in the selected offering.

Use RevenueCat's supported Paddle Web SDK integration. Paddle prices map to RevenueCat products; do not assume the repository's friendly default names are provider IDs. Configure Paddle-to-RevenueCat purchase tracking and RevenueCat-to-app webhooks as two distinct delivery links. Verify subscription-management portal permissions and the real management URL with the existing URL allowlist. Fix popup/navigation failures if the async management lookup prevents the portal opening. Follow the [official Paddle integration guide](https://www.revenuecat.com/docs/web/integrations/paddle).

Configure the current raw-body webhook bearer/HMAC contract and environment filtering, using project-specific credentials. Prove the actual emitted header/payload matches the handler and the configured API key belongs to the intended project; the stored project label alone is not proof. Preserve signature verification, bounded payloads and duplicate handling. Reference [RevenueCat webhooks](https://www.revenuecat.com/docs/integrations/webhooks).

Separate Worker runtime vars/secrets from build inputs and bundled mobile public configuration. Record the exact existing variable names from T0029 section 16, the target environment, and where each value is installed. Never include secret values in the ticket, logs or commits.

### 2. Complete the real checkout, restore and management journey

Qualify each channel through the existing adapter. Correct any mismatch in package selection, price/trial display, SDK error codes, checkout return, restore behavior or subscription-management navigation using actual SDK/provider evidence.

After payment, show success only when server verification grants Pro. While verification is delayed or the payment outcome is ambiguous, preserve the pending state, prevent another charge attempt and provide refresh/recovery. Confirm recovery after reopening the app, not only within the original checkout session. User cancellation must leave a normal retryable state; pending store approval and account mismatch need their existing distinct guidance.

Once Pro is verified, clear stale Free blockers and update usage/capabilities across settings and contextual flows, including a second device. Preserve habit/Story/media drafts and Guided Life Setup selections. Continue the intended action safely; do not automatically submit a previously unconfirmed destructive or multi-item operation. Existing Pro subscribers manage their subscription through its original provider rather than being prompted to buy again.

Confirm that logout/account switching during a store sheet cannot grant access or apply a late response to the new account. A restore on the wrong app account must guide recovery without transferring an existing account's entitlement or encouraging another charge; separately qualify the deleted-account exception in section 5. Handle multiple valid provider subscriptions without removing access when only one ends.

### 3. Qualify entitlement lifecycle and recovery

Use real sandbox transactions and provider events to verify trial conversion, renewal, cancel-at-period-end, reactivation, expiry, refund/revocation, billing issue/grace and recovery. Confirm historical content survives and only expansion is blocked after effective downgrade. Cancellation intent alone must not remove already-paid access.

Verify duplicate/delayed events and temporary provider failures converge through the existing inbox, leases, retries and scheduled reconciliation. Do not add another polling loop or reconciliation service. A provider outage must not appear as a confirmed Free quota or invite repurchase. Unknown products/events must be diagnosable without exposing private data or granting unverified access.

Use fresh qualification accounts without dev plan overrides, and verify the override endpoint is unavailable in deployed production. Provider-confirmed state must drive both displayed plan and actual mutation admission.

### 4. Finish release operations and the remaining T0029 evidence

Inspect current schema/history, quota projection and media-accounting readiness before applying anything. Do not blindly rerun migration 0029, reinitialize account mappings, disable existing quotas or repeat completed backfills from the historical runbook. Apply only genuinely pending changes through the normal authorized release workflow.

Verify the deployed minute/hourly scheduled work includes billing reconciliation and necessary cleanup. Retain existing bounded processing, retry/backoff and due-work probes. Set up actionable diagnostics for rejected webhooks, unmapped products, old pending purchases and reconciliation backlog; optional PostHog delivery must not gate subscription correctness.

Close the remaining reminder criterion with signed-device evidence on iOS and Android: real background/terminated delivery, correct destination, opt-out/account-switch behavior. Reminders are no longer a plan limit (2026-10-13, migration `0055`), so a Pro-to-Free change must leave every schedule running. Reuse prior recorded evidence where it remains applicable; connecting payments does not itself prove FCM/APNs delivery.

Activate qualified channels independently through the existing switches. Preserve verified subscriber access and reconciliation if new checkout admission is rolled back. Record the rollback procedure and runbook corrections. A web-only release is permissible while native channels remain disabled, but it does not close all-platform T0029 without an explicit scope decision.

### 5. Complete deletion, cancellation and returning-purchaser recovery

#### User-visible behavior

Deletion permanently removes the account and personal history. Stopping renewal preserves any remaining provider-verified paid period; it does not issue a refund or silently renew/restart a subscription. A returning user signs up for a new empty account and explicitly recovers their purchase. Never infer ownership or grant Pro from an email match, a remembered expiry date, a receipt screenshot, or client-reported success.

Use the existing web/mobile account-data flow. Before final confirmation, show each actual subscription's provider, renewal/cancellation status, paid-through date where verified, and the action the app can perform. Subscription inventory must include trials, grace/past-due and paused subscriptions that may charge later, and multiple subscriptions; do not inspect only the subscription currently winning the Pro projection. Provider lookup failure is an unknown state, not proof of no subscription. Offer ordinary **Cancel subscription / Manage subscription** separately for users who want to retain their account and history.

| Purchase provider | Required deletion behavior |
| --- | --- |
| Cashfree (web) | On confirmed deletion, cancel the mandate (Cashfree `CANCEL` stops future charges immediately; there is no period-end cancel) and post `will_not_renew` to RevenueCat, retaining access through the paid-through date for verified recovery (T0041 §11). Do not substitute RevenueCat customer deletion or a refund. Qualify ON_HOLD/pending-charge semantics against actual responses. |
| Google Play | On confirmed deletion, use a supported server cancellation operation that stops renewal while preserving paid access. Select and verify the appropriate Google cancellation semantics; do not use a refund/revocation endpoint as a shortcut. Installment commitments, if ever offered, need explicit handling rather than a false promise that all future payments stop. |
| Apple | Apple does not expose ordinary developer-initiated cancellation of an auto-renewing subscription. Present native Manage Subscriptions or the official Apple subscription link, ask the user to cancel, and refresh provider status on return. Opening the sheet is not cancellation. Keep immediate account deletion available with an explicit warning/acknowledgement if renewal is still active or unknown; record this as user action outstanding, never as app-confirmed cancellation. |

These rules follow the purchase provider regardless of whether deletion is initiated on web, iOS or Android. Keep refund requests separate and provider-directed. Replace the blanket existing checkbox with accurate provider-specific copy. Surface disabled deletion before the email-code button, and distinguish acceptance/processing, personal-data erasure, billing follow-up and verified completion. Provide a secure way to obtain completion or support status after auth removal, without retaining an ordinary session or exposing another account's job.

#### Durable cancellation and deletion ordering

At verified final confirmation, atomically accept the deletion intent and preserve the minimal trusted provider/subscription references and cancellation work before deleting auth or billing rows. Requesting/verifying the email code or merely opening the modal must never cancel a subscription. Fence new checkout and other account writes once deletion is accepted, and handle purchases already in flight or arriving through delayed webhooks.

Extend the existing leased deletion worker and billing reconciliation. Cancellation must survive logout, process termination, duplicate submissions, provider timeouts and lost success responses. Re-read provider state on retry, distinguish already-canceled from unknown/missing identity, and persist each subscription's verified outcome. Use bounded retries and the existing operator recovery path. A provider outage must not discard cancellation work, silently complete it, or stop reachable personal-data cleanup indefinitely. Preserve outstanding billing obligations until resolved, including after the ordinary deletion tombstone would expire.

Do not erase the RevenueCat customer or provider linkage needed for cancellation, reconciliation or remaining-period recovery prematurely. Verify actual Paddle/RevenueCat behavior before choosing the cleanup order; RevenueCat Billing is a different product from this app's Paddle integration. Preserve shared aliases and unrelated active accounts. A resumed deletion job must not cancel a replacement purchase, delete a recovered account's provider identity, or undo an explicit later reactivation; use the exact subscription ownership and operation state when reconciling.

Keep account lifecycle fences, immediate reminder/token suppression, auth revocation, exact R2 object/multipart cleanup, export invalidation, local account-scoped cleanup and final absence checks from T0030. Reconcile the uncertain preview producer by the documented exact-key process; never clear it by age. Do not require credentials for an unrelated provider when trusted ownership evidence proves there is no work for it; do not interpret missing/stale billing state as such proof.

#### Recovery after permanent deletion

Support remaining paid time on one new account, with no new charge, no fresh trial, and renewal still disabled wherever cancellation succeeded. Recovery restores entitlement only. After expiry/refund/revocation, the new account is Free unless it has another valid purchase. Signup alone provides no paid access, and logging in cannot resurrect the deleted auth identity or content.

For Apple/Google, use an explicit **Restore purchases** action with proof from the original store account, followed by server verification. Qualify RevenueCat's actual configured restore behavior after customer deletion: the current original-account-only policy can strand a purchaser whose original account no longer exists. Allow only the deleted-account recovery case; preserve wrong-account protection while the original app account is live. Do not globally enable transfer-on-login or unrestricted purchase sharing to make this test pass.

Paddle has no native store-receipt restore, and the current web restore implementation does nothing. Provide a clear **Recover an existing purchase** path. For the first release, a documented, authenticated support-assisted recovery is sufficient: verify ownership through the provider, attach the remaining entitlement through the existing server-authoritative billing flow, and handle subsequent expiry/refund events. No direct manual `isPro` toggle or email-only reassignment. Self-service recovery is optional if a supported provider flow proves ownership without creating a parallel identity system.

Serialize claims so the same subscription cannot provide access to two accounts. Handle signup/restore while old deletion is still processing with a safe pending state or the qualified coordinated recovery path; do not ask the user to buy again. Preserve provider-confirmed trial usage on recovery and qualify returning-purchaser eligibility after expiry; deletion must not manufacture a new trial on a recovered purchase.

Prefer provider-held proof and existing jobs. Where a separate billing handoff is necessary, retain only the opaque references, claim/cancellation state and dates required for reconciliation/recovery, with explicit ownership, restricted access and deletion rules. Do not retain personal history, login credentials, payment details or indefinite email-based identity records. The existing 30-day tombstone is shorter than an annual paid period: define bounded retention through the verified remaining entitlement plus the documented reconciliation window, and separately retain unresolved obligations until resolution. Document provider-required financial retention and any residual Apple subscription; never claim all provider records were erased when a disclosed billing record remains.

#### Qualification and activation

Install and verify the actual environment-specific Supabase, deletion-signing, account-data operations, RevenueCat and cancellation-provider credentials through secret storage. Verify OTP email delivery/template, provider permissions, D1/R2 bindings, schema, scheduled processing and recovery access. Record preview and production separately. Enable the code switch and D1 admission gate only in the qualified environment; preserve rollback that stops new requests while accepted cleanup/cancellation continues.

Update the account-data ownership inventory/runbook, billing runbook, affected privacy/help copy and T0030 completion evidence to match the chosen handoff, retention, cancellation and recovery behavior. Keep implementation within the owners above and add migrations only where durable state actually requires them. Do not mark this scope complete merely because a disposable Free account can be removed.

Provider references reviewed 2026-10-05; recheck supported operations and installed SDK behavior during implementation:

- [Apple: account deletion and auto-renewable subscriptions](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
- [Paddle: cancel subscription and effective date](https://developer.paddle.com/api-reference/subscriptions/cancel-subscription)
- [Google Play: subscription cancellation](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2/cancel)
- [RevenueCat: customer deletion](https://www.revenuecat.com/docs/dashboard-and-metrics/customer-profile), [restore behavior](https://www.revenuecat.com/docs/projects/restore-behavior), and [restoring purchases](https://www.revenuecat.com/docs/getting-started/restoring-purchases)

## Minimal critical verification

Run relevant existing billing and account-data regressions and add focused coverage for the cancellation/recovery invariants and integration defects corrected in this ticket. Keep a small sanitized evidence table with channel/build/environment, expected outcome, actual result and unresolved blocker. Never commit receipts, access tokens or personal payloads.

1. **Purchase and cross-device access, each released channel:** eligible annual trial/purchase; verify monthly package availability and price/cadence mapping; server grants Pro; another device receives it; a formerly blocked real mutation succeeds. Confirm returning-account offer eligibility separately.
2. **Recovery and identity:** cancel checkout; delayed verification/pending approval then recover without a second charge; restore to the original account; reject wrong-account restore and late account-switch results. Exercise the real channel-specific error paths.
3. **Lifecycle and retained data:** cancel, expire and restore/re-purchase using sandbox acceleration; verify renewal, grace/recovery and refund events through the server; replay one event and delay another. Confirm plan, mutation limits, retained history and management access agree.
4. **Native reminders:** one real background delivery and safe tap per native platform, plus account-switch/opt-out suppression, and reminders unchanged after a downgrade. Existing deterministic tests cover the wider timing/race matrix.
5. **Deletion and renewal, each released provider:** delete a disposable Free account and a subscribed account; verify OTP, final confirmation, provider-specific renewal outcome, auth/session/export/phone-upload rejection, data/media removal and unaffected unrelated accounts. Include Apple cancellation followed by immediate deletion, plus the explicit still-renewing/unknown warning path. Exercise a trial and multiple-provider subscriptions in focused fixtures and qualify relevant provider semantics.
6. **Returning purchaser:** delete then sign up anew, recover unexpired paid time without charging or restoring history, verify cross-device Pro and later expiry/refund, and verify no renewed trial. Cover original-store mismatch, a still-live original app account, concurrent recovery claims, restore during deletion, and an annual entitlement extending past the 30-day tombstone. Qualify the real Paddle support-assisted path as well as native restore.
7. **Recovery and races:** inject a lost cancellation response/provider outage, duplicate acceptance and late purchase/webhook; prove cancellation retries converge without reactivating the deleted account or damaging a recovered/live account. Confirm unresolved storage/provider work remains visible and retryable after auth removal, with no false completion. Use focused deterministic tests for this fault matrix, plus one actual sandbox cancellation/recovery per released provider.

These are provider/signed-device qualification steps, not a request for a broad browser audit. Historical mocked pass counts are not release evidence. Production smoke purchases and destructive account tests require the appropriate explicit authorization.

## Human prerequisites and final checks

Supply merchant/store approvals, the real catalog, RevenueCat project access/configuration, webhook credentials through secret storage, and signed sandbox builds/test accounts. Confirm the actual checkout domains, support/refund/cancellation wording and receipts. No credentials should be pasted into repository documents.

Also supply scoped deletion/cancellation credentials and disposable accounts with provider subscriptions. Qualify cancellation and deletion only on those designated accounts. Record the post-deletion support/recovery process and retention decisions; do not apply test cancellation to existing real subscribers.

For the final human check: buy/restore on each released platform, confirm Pro on another device, open Manage subscription and cancel, then confirm history remains accessible after sandbox expiry. Separately, delete a designated subscribed test account, confirm the provider-specific cancellation outcome, create a fresh account and recover its remaining paid time with no recovered personal data. On native builds, receive and open one reminder with the app backgrounded. Record any unavailable platform as blocked rather than marking it passed.

## Acceptance and closure

- [ ] Real purchases, restore and management work on every released channel; displayed offers match provider terms.
- [ ] Server-verified Pro propagates across devices and removes quota blockers without losing draft work or requiring a second purchase.
- [ ] Lifecycle, outage, duplicate-event and wrong-account scenarios preserve correct access and user data.
- [ ] Runtime/build configuration, schema/accounting readiness, scheduled recovery and rollback are documented and verified for the deployment.
- [ ] Web/mobile deletion erases the account and owned data through T0030's verified lifecycle, with truthful availability, progress and completion handling.
- [ ] Every relevant subscription has a verified provider-specific cancellation outcome or an explicit Apple user-action status; accepted automatic cancellation work survives deletion and retries, and cannot silently disappear or report false success.
- [ ] A verified returning purchaser can recover remaining paid access on one new empty account without a new charge, new trial, re-enabling canceled renewal or transfer from another live account; native and Paddle paths have real evidence. Any still-renewing Apple subscription is represented accurately.
- [ ] Late purchases/events, shared identities, concurrent recovery, provider/storage failures and paid periods beyond tombstone expiry preserve correct ownership, cleanup and access.
- [ ] Deletion credentials, both admission gates, scheduled processors, operator recovery and minimal retained billing records are documented and qualified in the target environment; T0030's ownership/runbook and completion evidence are updated.
- [ ] T0029's remaining native reminder qualification has evidence or an explicit approved scope disposition.
- [ ] T0029 and Part 2 link to dated evidence; unqualified channels and remaining external blockers are stated accurately. T0029 remains open until its full agreed scope is satisfied.

Deliver focused code/configuration corrections, any necessary durable-state migration, updated billing/account-data operational documentation and the qualification table. T0034 remains open until the added deletion/cancellation/recovery scope is satisfied as well as the billing criteria. Do not reopen completed architecture or unrelated product work.
