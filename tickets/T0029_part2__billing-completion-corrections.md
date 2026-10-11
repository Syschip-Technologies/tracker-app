# T0029 Part 2 — Close verified integration and recovery gaps

Status: Complete locally; external provider and signed-device qualification remain release gates.
Parent: [T0029](T0029__billing-entitlements-and-usage-limits.md).
Review baseline: `8beb3502`, 2026-09-08. Review only; application code was not changed and tests/builds were not rerun.


## Status

_As of 2026-10-11._
- **Outcome so far:** All five corrections are done in the existing owners: Life Setup quota selection and recovery, iOS messaging integration, trial history and returning-customer offers, order-independent lifecycle analytics, and quota feedback at mutation callers. The ticket's own status is "Complete locally".
- **Verified evidence:** 4 of 4 completion boxes checked. It lives in the PR #49/#51 history merged to dev. Recorded results are billing 42/42 and life-setup 55/55.
- **Remaining:** Nothing locally. External sandbox and device qualification stays a release gate owned by T0034.
- **Decisions needed from the human:** Move to tickets/archive/ now, or keep active until T0029 closes? Recommendation: archive with T0029, since T0029 links to it.

## Decision and boundaries

The implementation has a useful, substantially complete foundation. Retain server-authoritative RevenueCat identity/access, fenced reconciliation, atomic database quota guards, media reservations/accounting, durable reminder submission, paginated export, and the existing web/native adapters. The defects below cross several acceptance flows and require a continuation, but do not justify replacing these owners or reopening product strategy.

Paddle through RevenueCat's Web SDK and RevenueCat HMAC verification are supported provider approaches, not review defects. Primary references checked: [RevenueCat payment integrations](https://www.revenuecat.com/docs/web/payment-integrations) and [webhook signing](https://www.revenuecat.com/docs/integrations/webhooks). Continue checking exact adapter behavior against installed SDK types.

Implement the five corrections below, with focused regressions alongside them. Build, typecheck, lint and mobile bundle generation remain deferred. No live migrations, provider configuration, activation, publishing, PR or landing is authorized by this continuation. External sandbox/device qualification remains a release gate; missing local native integration is implementation work, not an external prerequisite.

## 1. Finish Guided Life Setup quota selection and recovery

Evidence: `LifeSetupFlow.vue` computes `canCommit` from selection/validation/busy/error state only and shows a selected count, but has no billing usage/remaining-capacity input. `useStoryLifeSetup.ts:commit` catches all failures internally and exposes only generic message/item IDs. `story.vue:handleLifeSetupCommit` simply awaits it; the contextual billing handler used for manual Story creation never receives this error. Users can select over capacity and learn about the restriction only after submission, without the required quota/upgrade recovery flow. This directly misses parent section 6.

Required correction:

- Supply account-scoped authoritative Story usage/limit to the existing review component. Show usage, selected count and remaining capacity while retaining every proposal. Disable ordinary commit for an oversized selection, explain the exact excess, and offer the existing upgrade flow. At zero capacity, review, editing, deselection, safe close and discard remain available.
- Preserve the original review and confirmation/receipt semantics. A quota race must retain the draft, display refreshed capacity and allow a smaller selection or an upgrade followed by explicit confirmation. Never rerun extraction or automatically save after purchase. Distinguish billing outages, AI daily limits, revision conflicts and confirmed plan quota.
- Explain that a successful subset commit completes the draft and unselected proposals remain subject to the existing cleanup contract. Do not auto-select the first eight or change extraction/capture behavior.
- Add behavioral coverage for selection over capacity, zero capacity, a final-slot race, upgrade/retry with the same draft, and receipt replay after downgrade. Existing backend race/replay tests can be retained; they do not substitute for the missing client interaction tests.

### Assessment of the suspected out-of-ticket Life Setup change

Compared with pre-ticket `0bb0e2a9`, the ingestion repository adds centralized quota preflight and maps the database quota/race errors; the commit API arms the post-save acquisition offer; test setup creates the billing dependencies required by the new Story triggers. These changes are necessary implications of parent sections 6, 10 and 13. The quota check occurs after existing receipt/revision handling, and database guards retain atomic rollback. Keep these changes. No changes were found to extraction, capture/review components, the Life Setup composable, domain ingestion schema, or rollout configuration. The issue is missing integration in that unchanged review UI, not an unrelated Life Setup redesign to revert.

## 2. Complete native iOS messaging integration and configuration behavior

Evidence: `ios/App/App/AppDelegate.swift` has none of the three notification callbacks required in the installed `@capacitor-firebase/messaging` README's iOS Setup section. The plugin listens for `.capacitorDidRegisterForRemoteNotifications` to assign `Messaging.messaging().apnsToken`, and for `didReceiveRemoteNotification` for background receipt. Generated package inclusion alone does not implement these callbacks.

The installed plugin also calls `FirebaseApp.configure()` during native plugin load, while `useNativeCapabilities.ts:isPushNotificationsConfigured` returns true for every non-Android native build. With no Firebase plist, a JavaScript capability check cannot protect that native initialization. The setup guide currently says absent configuration does not break development/native setup; reconcile this with actual startup behavior.

- Add the installed plugin's registration success, registration failure and background receipt forwarding to AppDelegate, preserving existing auth/deep-link forwarding.
- Establish an explicit native configuration contract: configured builds initialize messaging and expose truthful capability state; builds allowed without Firebase configuration must avoid the unsafe native initialization. If platform builds require injected Firebase configuration, enforce/document that before packaging and do not claim a JS flag makes unconfigured builds safe. Do not patch node_modules or commit real configuration values.
- Preserve one notification owner and the current FCM registration API. Inspect the configured and unconfigured native startup paths. Document actual remaining signed-device checks separately; do not require credentials merely to implement the callback forwarding.

## 3. Preserve trial history and select honest returning-customer offers

Evidence: `saveBillingEntitlement` replaces `trial_starts_at`/`trial_ends_at` with each snapshot, and `normalizeCustomerInfo` sets them to null when the primary subscription is no longer a trial. There is no durable account trial-history field/owner. `billingSdk.ts:loadOffers` only receives product IDs and uses the current provider offer; the customer endpoint supplies no prior-trial information. Thus the parent requirement to avoid advertising another introduction after a known prior account trial is unimplemented. Native store eligibility alone cannot cover an account returning through another channel.

- Persist minimal monotonic account/environment trial history from verified provider evidence. Do not infer it from client purchase results or erase it on renewal, expiry, source change or reconciliation.
- Feed the relevant history into offering selection/presentation. Keep provider eligibility authoritative for the actual purchasable offer, while satisfying the known-returning-account policy. Resolve the promised non-trial Paddle offering/product configuration and select that package for returning users; hiding trial text while purchasing the trial package is not a correction.
- Keep unavailable/unknown offer state explicit. Do not claim universal cross-store abuse prevention or synthesize trial grants.
- Cover trial -> paid -> expired -> returning flow, cross-channel known history, fresh eligible accounts, and catalog/eligibility failure. Use the actual adapter/controller with mocked SDK boundaries.

## 4. Make lifecycle analytics independent of refresh/webhook arrival order

Evidence: `billing.ts:billingLifecycleAnalyticsEvent` identifies trial conversion and billing recovery from `previousStatus`, but client or scheduled reconciliation can already have persisted `active` before the renewal webhook arrives. Such a renewal becomes only `billing_renewed`, losing the required conversion/recovery event. Conversely, the initial unconditional `nextStatus === refunded` branch can classify unrelated delayed historical events as additional refunds. Inbox-ID deduplication does not prevent one economic transition being counted through distinct delayed events. The current lifecycle test processes an ideal sequence and does not exercise these cases.

- Keep current provider reconciliation as the access authority. Separately derive lifecycle reporting from authenticated event facts and durable transition/history facts, retaining only the needed whitelisted fields. Pass those facts through the inbox processor rather than relying on whatever mutable projection happened to precede it.
- Deduplicate transition reporting at the appropriate subscription/transaction identity. Do not let delayed event order manufacture refund counts, conversions or recovery events, or use historical event data to roll back current access.
- Add regressions for client/scheduled refresh preceding renewal, late initial purchase after trial conversion, reordered old events after refund, repeated event delivery and a transfer involving multiple known accounts. Assert the intended event identities/counts as well as unchanged correct access.

## 5. Finish quota feedback at real mutation boundaries and close test gaps

Evidence: `MobileHabitsManager.vue:restore` still catches reactivation failure as only “Habit not restored”; it also uses raw relative `$fetch`, bypassing the native API origin/bearer owner. The new quota error handler is wired to habit creation but not this reactivation path. In `useAppMultipartUpload.ts`, errors exhausted in `process` can become a generic `Error('Upload failed')`, and `complete(...)` executes outside the enclosing billing-error catch. Structured errors raised at completion therefore do not reach the shared quota handler there. Parent section 6 explicitly covers reactivation and consistent mutation feedback.

- Route reactivation through the existing authenticated API transport and preserve optimistic rollback. Show the structured capacity/remedy or billing-unavailable message through the existing billing UI. Inspect the analogous web reactivation owner and cover it where the same gap exists.
- Preserve original structured errors through upload creation, part retries, completion and cleanup. Deterministic quota/validation/auth failures should not be retried as transient transport failures. Cleanup failure must not replace the actionable primary failure. Keep drafts/files recoverable and do not convert outages or internal Pro safety caps into upgrade offers.
- Test these actual caller flows, including native origin/bearer transport and completion-time quota errors. A unit test of `billingMutationProblem` alone does not establish caller integration.
- Add a bounded production scheduler test group. The existing suite imports `reserveReminderSubmission`/`recoverUnknownReminderSubmissions` and the FCM adapter, but never invokes the scheduler itself. Exercise real enqueue/dispatch for concurrent occurrence creation, content/opt-out suppression, invalid-token fallback and ambiguous delivery with mocked FCM/clock boundaries. Preserve existing budgets and at-most-once preference; restructure only if a demonstrated failure requires it.

## Completion evidence

- [x] All five corrections above are implemented in existing authoritative owners.
- [x] Focused `pnpm test:billing` and `pnpm test:life-setup` pass, with added regressions testing the affected production flows rather than replacement business logic or source-text assertions.
- [x] Parent acceptance/progress and native/operator documentation reflect actual implementation and verified evidence; remove the blanket local-completion claim until these corrections are complete.
- [x] Handoff distinguishes deferred end-process checks from external provider/device qualification and production activation. The original 34/34 and 53/53 results are historical evidence, not proof of the previously untested flows.

Implementation evidence (2026-09-08): Life Setup now presents authoritative remaining capacity, preserves the review through quota recovery, and reuses the same confirmation identity on explicit retry. iOS forwards all installed-plugin callbacks; native sync validates both ignored Firebase app files and applies the plugin's SPM symlink requirement. Verified trial history is monotonic, returning Paddle packages are separately configured and backend-recognized, and native trial copy is suppressed for known prior account trials. Lifecycle analytics uses whitelisted webhook transaction facts plus durable transition markers and covers reordered refreshes, repeated economic events, recurring issue/recovery cycles, and multi-account transfers. Habit restore and multipart completion retain structured quota failures through the authenticated transport and cleanup paths. Production scheduler tests cover concurrent enqueue, content/opt-out suppression, invalid-token fallback, and ambiguous sends.

Focused evidence: `pnpm test:billing` passes 42/42 and `pnpm test:life-setup` passes 55/55. The required one-time UI pattern detector reported no findings. The new Firebase configuration validator passes its syntax check. Build, typecheck, lint, mobile generation, signed-device testing, provider sandbox qualification, migration/backfill, activation, and production configuration were not run and remain explicitly separate.

The inspected Guided Life Setup repository guard and commit-offer integration are required billing quota/acquisition integrations, not unrelated feature changes. This continuation adds only the missing review capacity/recovery UI and does not alter extraction, capture, or rollout behavior.

Once these corrections and their focused regressions pass, the local ticket can be considered complete. Do not initiate another open-ended architecture review or unrelated polish pass.
