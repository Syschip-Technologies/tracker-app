# Web billing operations (Cashfree + RevenueCat)

Purpose: configure, activate, operate and recover web subscriptions sold through Cashfree and bridged into RevenueCat. Owners: `server/utils/billing/` (ledger `webLedger.ts`, sync `webSync.ts`, checkout `webCheckout.ts`, adapter `server/utils/billing/providers/cashfree.ts`, RevenueCat bridge `server/utils/billing/revenueCatExternal.ts`), `server/db/repositories/webBilling.ts`, `server/api/billing/web/*`, `server/api/billing/webhooks/cashfree.post.ts`. Read when enabling web billing in an environment, rotating credentials, handling a refund or chargeback, or debugging a subscriber's access.

## How it works

- **One sync path.** A webhook, the checkout return, a user action or the minute scheduler marks a subscription due and calls `syncWebSubscription`. The sync re-reads the subscription and its payments from Cashfree, derives the next state, and commits subscription state, payments, RevenueCat commands and customer notices in one fenced D1 batch. Duplicate, missed and out-of-order webhooks all converge.
- **Mandates are ON_DEMAND.** The authorisation charge is the first period's full price. AMD raises each renewal four days before the period ends, scheduled for the day before it ends (Cashfree accepts charge dates 2–14 days ahead and sends the pre-debit notice). A failed renewal is retried up to 3 times; access continues through a 7-day grace period, then is suspended. The mandate is cancelled after 30 days on hold.
- **Access comes only from RevenueCat.** `billing_rc_outbox` posts to the External Purchases API in strict per-subscription order (revocations first across subscriptions). After a command is accepted, the account's verified entitlement is refreshed through the normal RevenueCat read. A RevenueCat outage delays new access but loses nothing. A command RevenueCat rejects (400/409) is `blocked` and holds that subscription's later commands until an operator resolves it.
- **Cancellation** stops future charges at Cashfree immediately. No refund; access continues to the paid-through date, then the sync posts the explicit expiry.
- **Account deletion** records a durable cancellation, replaces `user_id` with `deleted:<billing id>`, clears the notice email and keeps the financial rows. The RevenueCat customer is deleted by the hourly cleanup once the web subscription has ended and RevenueCat has every update.

## Configuration

| Name | Where | Notes |
| --- | --- | --- |
| `NUXT_BILLING_WEB_ENABLED` | wrangler vars | New checkouts only. Existing subscriptions keep syncing while it is `false`. |
| `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET` | Worker secret | Sandbox keys on preview (`NUXT_BILLING_ENVIRONMENT=staging`), production keys on production. |
| `CASHFREE_WEBHOOK_SECRET` | Worker secret (optional) | Only if Cashfree signs subscription webhooks with a secret other than the client secret. |
| `CASHFREE_INTERNATIONAL_PHONE_REQUIRED`, `CASHFREE_DEFAULT_PHONE` | vars | Set the first to `false` and the second to the agreed number only after Cashfree approves a default phone for USD. |
| `REVENUECAT_EXTERNAL_SECRET_API_KEY` | Worker secret | External Source app secret key (External Purchases API). |
| `REVENUECAT_EXTERNAL_APP_ID` | vars | External Source app id (reference only). |
| `BILLING_PRODUCT_WEB_PRO_MONTHLY`, `BILLING_PRODUCT_WEB_PRO_ANNUAL` | vars (optional) | RevenueCat External Source product ids; default `pro_monthly`/`pro_annual`. |
| Existing `REVENUECAT_SECRET_KEY`, `REVENUECAT_PROJECT_ID`, `BILLING_OPERATIONS_SECRET` | Worker secret | Required: verification reads, customer deletion and operator endpoints. |

Prices live in `server/utils/billing/webCatalog.ts`. Subscriptions are created with inline plan details, so no Cashfree plans are created in the dashboard. A price change is a catalog version bump; existing mandates keep their price until a replace-mandate flow exists.

## Enable in an environment (preview first)

**Prerequisite:** Cloudflare **Bot Fight Mode** must stay off for `allmydays.co`. It challenges server-to-server calls (Supabase's email hook, Cashfree webhooks) with a 403 before they reach the Worker, and the Free plan allows no per-path exception.

1. **Cashfree dashboard:**
   - Enable Subscriptions with UPI and cards, plus international cards for USD.
   - Set the statement descriptor (for example `ALLMYDAYS`).
   - Under the **Subscriptions** webhook tab, add `https://<origin>/api/billing/webhooks/cashfree`.
   - Also add the same URL under the **Payment Gateway** webhook tab with the dispute events (`DISPUTE_CREATED`, `DISPUTE_UPDATED`, `DISPUTE_CLOSED`). A dispute the merchant lost or accepted revokes the disputed period automatically; an open dispute keeps access.
2. **RevenueCat:** in the External Source app, create products `pro_monthly` and `pro_annual` and attach both to the `pro` entitlement.
3. **Secrets:** install the secrets above with `wrangler secret put … [-c wrangler.staging.jsonc]`.
4. **Database:** apply migrations `0052` and `0053` with `pnpm db:migrate preview`.
5. **Deploy**, then set `NUXT_BILLING_ENABLED` and `NUXT_BILLING_WEB_ENABLED` to `"true"` for that environment.
6. **Qualify in the sandbox** (T0034): USD and INR signup, a renewal, a failed renewal, cancellation, a refund, and Pro appearing on iOS and Android.

## Operator actions

- **Billing history:** subscribers see their web payments, refunds and chargebacks in Settings → Plan (`/api/billing/web/history`). Monthly renewals are listed there instead of emailed.
- **Refund or chargeback:** `POST /api/internal/billing/web-reversal` with `Authorization: Bearer $BILLING_OPERATIONS_SECRET` and body `{ subscriptionId, paymentId, kind: 'refund'|'chargeback', amountMinor?, revoke? }`. A refund is recorded pending and sent to Cashfree; renewal stops at once, but access, the RevenueCat negative payment and expiry, and the customer's refund email wait until a sync (hourly while pending, or Cashfree's webhook) reads Cashfree's confirmation. A full amount revokes access for that period. Repeating the call for a pending refund re-sends the same refund id safely; a rejected or failed refund returns 409 and is resolved in the Cashfree dashboard.
- **Diagnostics:**
  - Subscription and outbox state: `node scripts/sql_helper.mjs "SELECT state, count(*) FROM billing_web_subscriptions GROUP BY 1" --json` and `"SELECT status, diagnostic_code, count(*) FROM billing_rc_outbox GROUP BY 1,2"`.
  - Logs use fixed codes only: `web_sync_failed`, `web_action_rejected`, `rc_external_failed`, `cashfree_webhook`, `cashfree_webhook_ignored`, `cashfree_webhook_rejected` (with a `reason`: `missing_headers`, `bad_signature`, `stale_timestamp`, `invalid_json`, `not_configured`), `web_checkout_failed`. Preview also persists invocation logs (every request with method, path and status) in Workers Logs; a webhook that never appears there was stopped before the Worker (check Cloudflare Security → Events).
- **Blocked RevenueCat command:** read its payload and diagnostic, fix the cause (usually a period mismatch), then set it back to `pending` with `next_attempt_at` now.

## Rollback

Set `NUXT_BILLING_WEB_ENABLED=false`. New checkouts stop; existing subscribers keep renewing, syncing and keeping access. Never delete ledger rows or cancel mandates as a rollback step.
