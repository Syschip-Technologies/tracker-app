# Ticket T0052 — PayGlocal web billing provider

Type: ui+api
Created: 2026-11-11 18:05

## Status

_As of 2026-11-11._ Not started. **Phase 1, ready:** a preview-only PayGlocal webhook receiver that records what PayGlocal sends and checks the signature, so we learn the webhook format before building on it. **Phase 2, BLOCKED:** the full PayGlocal provider (checkout, card and UPI mandates, renewals, sync, refunds, cancellation; replaces Cashfree). It needs PayGlocal to enable Standing Instructions on the UAT MID: every SI initiation currently fails with GL-400-001. Owner: PayGlocal, through the owner's email of 2026-11-11. Unblock condition: `node _ops/payglocal/uat.mjs init usd-card-si` returns 200.

UAT evidence so far, from T0041 "PayGlocal UAT results": our JWE/JWS is accepted; one-off USD, INR, GBP and EUR orders are captured; DCC is offered when the card's currency differs from the order's; a declined attempt leaves the order `INPROGRESS`.

The webhook URL to register on the UAT MID is `https://preview.allmydays.co/api/billing/webhooks/payglocal`; the production URL is sent at go-live.

## User Summary

- Cashfree and Razorpay are out (owner, 2026-11-06). PayGlocal will take web subscriptions: international cards, and INR through UPI AutoPay.
- The outcome: a web subscriber can pay through PayGlocal's hosted page, renews automatically, and gets Pro on every platform through the existing ledger and RevenueCat bridge.

## Worker Instructions

### Scope

- In, Phase 1: `POST /api/billing/webhooks/payglocal`, active only when the billing environment is `staging`. It records fixed, value-free facts about each delivery and returns 200.
- In, Phase 2 (detail it when unblocked):
  - a PayGlocal `ProviderGateway`, checkout and return handling, and the webhook driving `syncWebSubscription`;
  - the client redirect to PayGlocal's page, plus its config, secrets and runbook;
  - Cashfree code removal once PayGlocal qualifies.
- Out:
  - per-country local pricing (owner direction, T0041). It needs the tax decision (KIM K10) and a separate ticket; this ticket keeps the USD and INR catalog.
  - the provider-neutral ledger and RevenueCat bridge, except where a PayGlocal difference forces a change;
  - production enablement (T0034/T0045).

### Decisions and dependencies

- Settled: phased. Phase 1 is the observing receiver now; Phase 2 is the full provider once SI is enabled. Developer, 2026-11-11.
- Settled: a new ticket, linked from T0041, which keeps the provider evaluation. Developer, 2026-11-11.
- Settled: test depth is focused unit tests (signature, webhook parsing, status mapping, gateway) plus the existing ledger and sync suites run against the PayGlocal gateway, then one scripted UAT run: signup, renewal, failed renewal, cancellation, refund. Developer, 2026-11-11.
- Settled: browser verification is `runtime` (checkout, then PayGlocal's page, then the return, with no runtime errors). Developer, 2026-11-11.
- Settled: one webhook URL per PayGlocal MID: the UAT MID gets preview and the production MID gets production. PayGlocal registers it on request; there is no per-request field. Developer, 2026-11-11.
- Settled: INR subscriptions are UPI AutoPay only (PayGlocal: domestic recurring is UPI only). Domestic cards were requested for one-off INR payments (owner, 2026-11-11).
- Open:
  - Is the webhook signed with the GCC "Webhook JWS Keys" key? Phase 1 answers this.
  - For UPI on-demand debits, who sends the pre-debit notice, and what lead time is needed?
  - Does a revocation in the customer's UPI app arrive by webhook?
  - Do the card SI endpoints come in an `inreach` flavour?
  - Can DCC be turned off?
  - Owner: PayGlocal's reply. Affects the Phase 2 design.
- Prerequisite, Phase 2: SI and UPI AutoPay enabled on the UAT MID (PayGlocal). Phase 1 proceeds meanwhile.

### Owners and contracts

- `server/api/billing/webhooks/payglocal.post.ts` (new). Model it on `cashfree.post.ts`: bounded body (`readBoundedRequestBytes`) and fixed log codes, never body values, tokens or signatures.
- `server/utils/billing/webSync.ts` `ProviderGateway` and `gateway()`. This is the only provider seam; sync stays the single owner of state changes (its header comment).
- `server/utils/billing/providers/cashfree.ts` is the adapter shape to mirror in `providers/payglocal.ts`.
- `server/utils/billing/webCheckout.ts` and `server/api/billing/web/return.ts`. The return stays UX-only: it triggers a sync and never grants access.
- `server/utils/billingConfig.ts` holds config and secrets. Public keys may be vars; the private key, MID and KIDs are Worker secrets.
- `docs/payglocal-uat.md` is the envelope, endpoints, payloads and status-field reference. `docs/web-billing-operations.md` becomes provider-neutral or gains a PayGlocal section in Phase 2.
- Backend scenarios that must hold (Phase 2):
  - Webhooks are at-least-once, unordered and possibly unsigned, so they only identify the subscription and mark it due; state comes from Get Status and the SI status.
  - `/si/sale` debits immediately, while the ledger raises renewals `WEB_RENEWAL_LEAD_DAYS` early with a future `scheduleDate`. The gateway must not send a sale before it is due, and a retried sale must not double-charge (`merchantUniqueId` = AMD payment id).
  - A declined attempt leaves the order `INPROGRESS`, so checkout expiry must treat `INPROGRESS` as non-final and abandon it only after the TTL and a fresh read.
  - An INR order paid by a non-Indian card (Get Status `Country`) must not grant INR pricing. UPI-only INR mandates make this impossible by construction; check it anyway.
  - A browser callback POST to the return route can arrive before, after or without the webhook.

### Acceptance criteria

Phase 1:
- [ ] A1: Given billing environment `staging`, when any POST arrives at `/api/billing/webhooks/payglocal`, it returns 200 within the body cap. It logs `[billing] payglocal_webhook_probe` with:
  - the content type;
  - the header names (not values);
  - whether the body is JSON or compact JWS;
  - the JSON top-level keys, or the JWS protected-header `alg` and `kid`;
  - `gid` and `status` when present;
  - the result of verifying an RS256 JWS against each configured PayGlocal public key (`common`, `webhook`): valid, invalid or not applicable. A signature in a header such as `x-gl-token` is checked the same way.
- [ ] A2: In any other environment, the route returns 404 and does no work. An oversized body gets 413; a malformed body still gets 200 with `kind: unparseable`. No log line contains body values beyond `gid` and `status`, tokens or signatures.

Phase 2 (refine when unblocked):
- [ ] A3: A USD card subscription and an INR UPI AutoPay subscription can each be bought through PayGlocal's page, renew, fail and retry, be cancelled and be refunded on UAT. RevenueCat shows the matching entitlement. This uses the scripted UAT run.
- [ ] A4: The scenarios under "Backend scenarios" above are each covered by a focused test.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Unit test of the probe parser with a JSON body, a JWS signed with a disposable key (valid and invalid) and a header token. After deploy, POST a sample to preview and see one `payglocal_webhook_probe` line in Workers Logs. | Pending |
| A2 | Unit test: non-staging gives 404; oversized gives 413; garbage gives 200 `unparseable`; no value leakage in the log object. | Pending |
| A3 | Scripted UAT run, plus a RevenueCat customer check and a runtime browser pass of checkout and return. | Blocked (Phase 2) |
| A4 | Focused tests named per scenario, plus the existing ledger and sync suites on the PayGlocal gateway. | Blocked (Phase 2) |

### Development plan

1. Phase 1 (landable alone):
   - Add the route and a small `providers/payglocal.ts` verify helper. RS256 over WebCrypto is enough; no new dependency.
   - Add config for the two public keys (`PAYGLOCAL_PUBLIC_KEY_COMMON`, `PAYGLOCAL_PUBLIC_KEY_WEBHOOK`) on preview.
   - Add the tests, land to `dev` and confirm A1 on preview.
   - The owner then confirms the URL is registered; record the first real delivery's facts in this ticket and decide the verification rule.
2. Phase 2 (after SI is enabled; first expand this plan and the criteria from PayGlocal's answers and the Phase 1 facts):
   - Build the gateway (JWE/JWS through `jose` with `importPKCS8(key, 'RS256')`, as in `_ops/payglocal/uat.mjs`).
   - Then the checkout redirect, return and webhook wiring to sync, the config and runbook, the UAT run, and Cashfree removal.
