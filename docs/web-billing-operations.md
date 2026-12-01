# Web billing operations (Razorpay + RevenueCat)

Purpose: configure, activate, operate and recover web subscriptions sold through Razorpay Subscriptions and bridged into RevenueCat. Owners: `server/utils/billing/` (ledger `webLedger.ts`, sync `webSync.ts`, checkout `webCheckout.ts`, plans `webPlans.ts`, adapter `providers/razorpay.ts`, RevenueCat bridge `revenueCatExternal.ts`), `server/db/repositories/webBilling.ts`, `server/api/billing/web/*`, `server/api/billing/webhooks/razorpay.post.ts`. Decisions and evidence live in [T0053](../tickets/T0053__razorpay-web-billing.md). Read when enabling web billing in an environment, rotating credentials, switching test and live keys, handling a refund or chargeback, or debugging a subscriber's access.

## How it works

- **One sync path.** A webhook, the checkout confirmation, a user action or the minute scheduler marks a subscription due and calls `syncWebSubscription`. The sync re-reads the subscription and its invoices from Razorpay, derives the next state, and commits subscription state, payments, RevenueCat commands and customer notices in one fenced D1 batch. Duplicate, missed and out-of-order webhooks all converge.
- **Razorpay charges and retries.** It charges at each cycle end (cycles end at IST midnight) and retries T+1..T+3, then the subscription is `halted`. AMD never raises a charge. Coverage comes from each paid invoice's `billing_start`/`billing_end`; access is the contiguous paid block covering now. An hour before paid-through, a renewing subscription's RevenueCat period is extended by a day so the charge can land. The "payment failed" email goes out only on Razorpay evidence (`pending`/`halted`). Grace lasts 7 days.
- **Access comes only from RevenueCat.** `billing_rc_outbox` posts to the External Purchases API in strict per-subscription order (revocations first across subscriptions). After a command is accepted, the account's verified entitlement is refreshed through the normal RevenueCat read. A RevenueCat outage delays new access but loses nothing. A command RevenueCat rejects (400/409) is `blocked` and holds that subscription's later commands until an operator resolves it.
- **Currencies.** Visitors are offered their local currency plus USD by connection country, India INR only (Razorpay refuses an Indian card on a non-INR subscription). A currency is offered only when both of its plans are configured; USD is the fallback.
- **Cancellation** stops future charges at Razorpay immediately. No refund; access continues to the paid-through date, then the sync posts the explicit expiry.
- **Account deletion** records a durable cancellation, replaces `user_id` with `deleted:<billing id>`, clears the notice email and keeps the financial rows. The RevenueCat customer is deleted by the hourly cleanup once the web subscription has ended and RevenueCat has every update.

## Configuration

| Name | Where | Notes |
| --- | --- | --- |
| `NUXT_BILLING_WEB_ENABLED` | wrangler vars | New checkouts only. Existing subscriptions keep syncing while it is `false`. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Worker secret | `rzp_test_` keys run test mode, `rzp_live_` keys live mode. One key set serves every row: switch only with the cutover below. |
| `RAZORPAY_WEBHOOK_SECRET` | Worker secret | Set per webhook in the Razorpay Dashboard (test and live have separate webhooks). |
| `RAZORPAY_PLAN_<USD\|INR\|EUR\|GBP\|CAD\|AUD>_<MONTHLY\|ANNUAL>` | Worker secret | One plan per currency and cadence, stored as secrets so they switch with the keys. Each must bill exactly `WEB_PRICES`; checkout refuses a mismatched plan. Release requires all twelve. |
| `REVENUECAT_EXTERNAL_SECRET_API_KEY` | Worker secret | External Source app secret key (External Purchases API). |
| `REVENUECAT_EXTERNAL_APP_ID` | vars | External Source app id (reference only). |
| `BILLING_PRODUCT_WEB_PRO_MONTHLY`, `BILLING_PRODUCT_WEB_PRO_ANNUAL` | vars (optional) | RevenueCat External Source product ids; default `pro_monthly`/`pro_annual`. |
| Existing `REVENUECAT_SECRET_KEY`, `REVENUECAT_PROJECT_ID`, `BILLING_OPERATIONS_SECRET` | Worker secret | Required: verification reads, customer deletion and operator endpoints. |

Prices live in `lib/domain/webBilling.ts` (`WEB_PRICES`). A price change means new Razorpay plans, new plan secrets and a catalog version bump; existing subscriptions keep their plan.

## Enable in an environment (preview first)

**Prerequisite:** Cloudflare **Bot Fight Mode** must stay off for `allmydays.co`. It challenges server-to-server calls (Supabase's email hook, Razorpay webhooks) with a 403 before they reach the Worker, and the Free plan allows no per-path exception.

1. **Razorpay Dashboard** (in the matching test or live mode):
   - Subscriptions enabled, with international recurring cards for non-INR currencies.
   - Create the twelve plans.
   - Under Account & Settings → Webhooks, add `https://<origin>/api/billing/webhooks/razorpay` with the events `subscription.authenticated`, `.activated`, `.charged`, `.pending`, `.halted`, `.cancelled`, `.completed`, `.updated`, `.paused`, `.resumed`, `refund.processed`, `refund.failed`, `payment.dispute.created` and `payment.dispute.lost`. A lost dispute revokes the disputed period; an open one keeps access.
2. **RevenueCat:** in the External Source app, create products `pro_monthly` and `pro_annual` and attach both to the `pro` entitlement.
3. **Secrets:** install the secrets above with `wrangler secret put … [-c wrangler.staging.jsonc]`.
4. **Deploy**, then set `NUXT_BILLING_ENABLED` and `NUXT_BILLING_WEB_ENABLED` to `"true"` for that environment.
5. **Qualify** (T0034): signup in INR and a foreign currency, a renewal, a failed renewal, cancellation, a refund, and Pro appearing on iOS and Android.

## Switching test and live keys

After a key swap, the outgoing mode's subscriptions can no longer be read or cancelled. Follow the guarded cutover in T0053 (freeze checkout, drain, close, ledger and provider inventory, then swap and unfreeze). Never switch live subscriptions back to test keys.

## Operator actions

- **Billing history:** subscribers see their web payments, refunds and chargebacks in Settings → Plan (`/api/billing/web/history`). Monthly renewals are listed there instead of emailed.
- **Refund or chargeback:** `POST /api/internal/billing/web-reversal` with `Authorization: Bearer $BILLING_OPERATIONS_SECRET` and body `{ subscriptionId, paymentId, kind: 'refund'|'chargeback', amountMinor?, revoke? }`. A refund is recorded pending and sent to Razorpay with an idempotency key; renewal stops at once, but access, the RevenueCat negative payment and expiry, and the customer's refund email wait until a sync (hourly while pending, or the `refund.*` webhook) reads Razorpay's confirmation. A full amount revokes access for that period. Repeating the call for a pending refund re-sends the same request safely; a rejected or failed refund returns 409 and is resolved in the Razorpay Dashboard.
- **Refunds need balance.** Razorpay pays refunds from the unsettled balance (domestic payments settle T+2 working days, international T+7); fees are not returned. Keep a Reserve Balance (Dashboard → Account & Settings → Balances) when refunds may exceed what is unsettled.
- **Diagnostics:**
  - Subscription and outbox state: `node scripts/sql_helper.mjs "SELECT state, count(*) FROM billing_web_subscriptions GROUP BY 1" --json` and `"SELECT status, diagnostic_code, count(*) FROM billing_rc_outbox GROUP BY 1,2"`.
  - Logs use fixed codes only: `web_sync_failed`, `web_action_rejected`, `web_checkout_failed`, `web_renewal_unpaid`, `web_mandate_not_closed`, `web_inr_foreign_instrument`, `rc_external_failed`, `razorpay_webhook`, `razorpay_webhook_ignored`, `razorpay_webhook_rejected` (with a `reason`: `not_configured`, `missing_signature`, `bad_signature`, `invalid_json`), `razorpay_plan_mismatch`, `razorpay_invoice_mismatch`, `razorpay_recovery_ambiguous`, `razorpay_dispute*`. Preview also persists invocation logs (every request with method, path and status) in Workers Logs; a webhook that never appears there was stopped before the Worker (check Cloudflare Security → Events).
- **Blocked RevenueCat command:** read its payload and diagnostic, fix the cause (usually a period mismatch), then set it back to `pending` with `next_attempt_at` now.

## Rollback

Set `NUXT_BILLING_WEB_ENABLED=false`. New checkouts stop; existing subscribers keep renewing, syncing and keeping access. Never delete ledger rows or cancel subscriptions as a rollback step.
