# T0034 — Billing provider activation and T0029 release qualification

Status: Open — pending payment-provider integration and credentials.
Type: ui+api+operations
Created: 2026-10-01
Parent: [T0029](T0029__billing-entitlements-and-usage-limits.md), including [Part 2](T0029_part2__billing-completion-corrections.md).
Review baseline: `e8a0bd3a`; repository review, not a new sandbox or live billing qualification.

## Objective

Once the providers are connected, complete the real purchase-to-access journey, correct integration issues found with actual provider responses, and qualify release on web, iOS and Android. Close T0029 only when its remaining purchase and reminder acceptance criteria have evidence, or an explicit owner-approved scope change records a deferred platform/feature.

## Current state

- Implemented: account/environment-scoped billing identity; server-verified entitlement snapshots; durable authenticated webhook intake and reconciliation; atomic habit/Story/storage limits; downgrade preservation; purchase/restore/manage adapters; contextual paywalls and draft continuation; reminder scheduling and native messaging integration.
- `tests/billing.test.ts` contains focused coverage for quota races, stale entitlement writers, lifecycle ordering, trial history, account switches, media accounting and scheduler behavior. These are implementation checks, not proof that configured providers or signed builds work. No tests were rerun for this planning review.
- `billingSdk.ts` has real RevenueCat web and Capacitor adapters, not a mock checkout. Configuration still contains default product identifiers, and channel availability requires enabled switches plus provider credentials. Checked-in preview configuration enables quota enforcement but does not enable purchase channels.
- T0029 still explicitly leaves real purchase/restore/manage and native reminder delivery unchecked. Its September completion report describes historical configuration, not today's deployed state. Do not assume its migration, backfill or Firebase tasks are all still outstanding.
- T0030 now owns full export/deletion behavior. Workers Paid and export UI restoration do not establish billing readiness. The dev-only Free/Pro override also does not establish payment readiness.

## Scope and decisions to preserve

Keep Paddle as the web merchant of record, Apple/Google native purchases, and RevenueCat as the common subscription integration. Keep the backend's verified entitlement and database quota projection authoritative; a checkout return, SDK entitlement or dev override must never substitute for server verification.

Preserve Free/Pro, annual default, USD base prices $7.99/month and $49.99/year, current limits (3 active habits, 8 Story items, 250 MB Free; 10 GB Pro), unlimited text journaling and existing internal safety caps. Show actual localized provider prices and eligible trial terms. Retain the planned 30-day web/Android and one-calendar-month iOS trial, with the provider's actual eligibility authoritative and durable account trial history respected.

Require sign-in before purchase/restore, stable opaque account mapping across platforms, isolated staging/production identities and products, and the original-account restore policy. Preserve historical data, editing, logging, export and deletion after downgrade. Free limits block expansion, not access to existing history.

In scope: provider configuration alignment, integration corrections, focused purchase UX fixes, entitlement lifecycle qualification, remaining reminder evidence, operator documentation and controlled activation. Out of scope: pricing/limit redesign, new tiers, alternate processors, native-to-web purchase steering, custom receipt/proration engines, broad analytics work, export redesign, or general UI polish. Build/lint/typecheck belong to the later end process.

## Relevant owners

| Area | Preserve/extend these owners |
| --- | --- |
| Policy and server access | `lib/domain/billing.ts`, `server/utils/billingConfig.ts`, `server/utils/entitlements.ts`, `server/db/repositories/billing.ts`, `usage.ts` |
| Provider and recovery | `server/utils/revenueCat.ts`, `billingReconciliation.ts`, `server/api/billing/**`, `server/api/internal/billing/**`, `server/utils/scheduledWork.ts` |
| Purchase UX and identity | `app/utils/billingSdk.ts`, `lib/domain/billingClient.ts`, `app/composables/useBilling.ts`, `useBillingPaywall.ts`, `app/components/billing/**` |
| Deployment | `nuxt.config.ts`, `wrangler.staging.jsonc`, `wrangler.jsonc`, native projects, T0029 section 16 |
| Native delivery | `server/utils/reminderScheduler.ts`, `fcm.ts`, reminder repositories, `app/composables/useNativeCapabilities.ts`, `ios/App/App/AppDelegate.swift`, `setup/guides/mobile-capacitor.md` |
| Existing evidence | `tests/billing.test.ts`, `tests/story-life-setup.test.ts`, `docs/notification-retention-runbook.md`, `docs/account-data-operations.md` |

Use existing web/mobile modal and control patterns. Read the relevant design documents only when correcting UI. Follow current notification scope if another landed ticket retires Weekly Review or other reminder types; reconcile T0029's acceptance wording explicitly rather than restoring removed features.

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

Confirm that logout/account switching during a store sheet cannot grant access or apply a late response to the new account. A restore on the wrong app account must guide recovery without transferring entitlement or encouraging another charge. Handle multiple valid provider subscriptions without removing access when only one ends.

### 3. Qualify entitlement lifecycle and recovery

Use real sandbox transactions and provider events to verify trial conversion, renewal, cancel-at-period-end, reactivation, expiry, refund/revocation, billing issue/grace and recovery. Confirm historical content survives and only expansion is blocked after effective downgrade. Cancellation intent alone must not remove already-paid access.

Verify duplicate/delayed events and temporary provider failures converge through the existing inbox, leases, retries and scheduled reconciliation. Do not add another polling loop or reconciliation service. A provider outage must not appear as a confirmed Free quota or invite repurchase. Unknown products/events must be diagnosable without exposing private data or granting unverified access.

Use fresh qualification accounts without dev plan overrides, and verify the override endpoint is unavailable in deployed production. Provider-confirmed state must drive both displayed plan and actual mutation admission.

### 4. Finish release operations and the remaining T0029 evidence

Inspect current schema/history, quota projection and media-accounting readiness before applying anything. Do not blindly rerun migration 0029, reinitialize account mappings, disable existing quotas or repeat completed backfills from the historical runbook. Apply only genuinely pending changes through the normal authorized release workflow.

Verify the deployed minute/hourly scheduled work includes billing reconciliation and necessary cleanup. Retain existing bounded processing, retry/backoff and due-work probes. Set up actionable diagnostics for rejected webhooks, unmapped products, old pending purchases and reconciliation backlog; optional PostHog delivery must not gate subscription correctness.

Close the remaining reminder criterion with signed-device evidence on iOS and Android: real background/terminated delivery, correct destination, opt-out/account-switch behavior, and Pro-to-Free schedule handling. Reuse prior recorded evidence where it remains applicable; connecting payments does not itself prove FCM/APNs delivery.

Activate qualified channels independently through the existing switches. Preserve verified subscriber access and reconciliation if new checkout admission is rolled back. Record the rollback procedure and runbook corrections. A web-only release is permissible while native channels remain disabled, but it does not close all-platform T0029 without an explicit scope decision.

## Minimal critical verification

Run relevant existing billing regressions and add only tests for integration defects corrected in this ticket. Keep a small sanitized evidence table with channel/build/environment, expected outcome, actual result and unresolved blocker. Never commit receipts, access tokens or personal payloads.

1. **Purchase and cross-device access, each released channel:** eligible annual trial/purchase; verify monthly package availability and price/cadence mapping; server grants Pro; another device receives it; a formerly blocked real mutation succeeds. Confirm returning-account offer eligibility separately.
2. **Recovery and identity:** cancel checkout; delayed verification/pending approval then recover without a second charge; restore to the original account; reject wrong-account restore and late account-switch results. Exercise the real channel-specific error paths.
3. **Lifecycle and retained data:** cancel, expire and restore/re-purchase using sandbox acceleration; verify renewal, grace/recovery and refund events through the server; replay one event and delay another. Confirm plan, mutation limits, retained history and management access agree.
4. **Native reminders:** one real background delivery and safe tap per native platform, plus account-switch/opt-out suppression and downgrade schedule behavior. Existing deterministic tests cover the wider timing/race matrix.

These are provider/signed-device qualification steps, not a request for a broad browser audit. Historical mocked pass counts are not release evidence. Production smoke purchases and destructive account tests require the appropriate explicit authorization.

## Human prerequisites and final checks

Supply merchant/store approvals, the real catalog, RevenueCat project access/configuration, webhook credentials through secret storage, and signed sandbox builds/test accounts. Confirm the actual checkout domains, support/refund/cancellation wording and receipts. No credentials should be pasted into repository documents.

For the final human check: buy/restore on each released platform, confirm Pro on another device, open Manage subscription and cancel, then confirm history remains accessible after sandbox expiry. On native builds, receive and open one reminder with the app backgrounded. Record any unavailable platform as blocked rather than marking it passed.

## Acceptance and closure

- [ ] Real purchases, restore and management work on every released channel; displayed offers match provider terms.
- [ ] Server-verified Pro propagates across devices and removes quota blockers without losing draft work or requiring a second purchase.
- [ ] Lifecycle, outage, duplicate-event and wrong-account scenarios preserve correct access and user data.
- [ ] Runtime/build configuration, schema/accounting readiness, scheduled recovery and rollback are documented and verified for the deployment.
- [ ] T0029's remaining native reminder qualification has evidence or an explicit approved scope disposition.
- [ ] T0029 and Part 2 link to dated evidence; unqualified channels and remaining external blockers are stated accurately. T0029 remains open until its full agreed scope is satisfied.

Deliver focused code/configuration corrections, an updated operational runbook and the qualification table. Do not reopen completed architecture or unrelated product work.
