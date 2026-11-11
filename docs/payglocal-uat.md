# PayGlocal UAT integration reference

Purpose: the request envelope, endpoints, payload formats, test cards and test sequence for PayGlocal in UAT, taken from PayGlocal's emails of 2026-11-04 and the public docs repo `PayGlocal-Technologies/payglocal-dev-docs`. Owners: `tickets/T0041__cashfree-web-billing-and-revenuecat-bridge.md` holds the decisions and results. The probe is the local, uncommitted `_ops/payglocal/uat.mjs` (`node uat.mjs` lists its commands). Read when integrating or testing PayGlocal.

## Credentials (UAT GCC, https://gcc.uat.payglocal.in)

| What | Where in GCC | Goes to |
| --- | --- | --- |
| Merchant ID (MID) | Profile icon → My Account → TID Details → Payment Gateway | `PAYGLOCAL_UAT_MID=` in `tracker-app/.env.local` |
| PayGlocal public key, `<kid>_payglocal_mid.pem` (docs say `_glocal.pem`) | Configure → Key Management System → **PayGlocal Common Certificates** → Download | `~/.secrets/payglocal-uat/` |
| Our private key, `<kid>_<mid>.pem` | Key Type filter **RSA** → Apply → **Generate RSA Key** → Download (**one chance only**) | `~/.secrets/payglocal-uat/`, chmod 600 |
| Key IDs | The filename up to the first `_`; the private KID is also shown in the table | inferred by `uat.mjs`; override with `PAYGLOCAL_UAT_PVT_KID` / `PAYGLOCAL_UAT_PUB_KID` |
| **Webhook JWS Keys**, also `<kid>_payglocal_mid.pem` | The third Key Type option; it's an RSA public key like the Common Certificate | `~/.secrets/payglocal-uat/webhook/`. It isn't in the public docs, which, like the emails, call webhooks plain JSON. It's presumably for verifying signed webhooks. |

Keys are per environment: the UAT keys and MID don't work in production. PayGlocal doesn't keep the private key.

**Second UAT MID** `syschipt764072` (`PAYGLOCAL_UAT_MID_1`), tested 2026-11-11:
- It's a real MID. A made-up MID gets 401 "Authentication failed"; this one gets 403 "mid not authorised for transaction" when signed with our key.
- Portfolio (parent-child) signing doesn't route to it. Docs: sign with the parent key, add `x-gl-kid-mid: <parent>` and put the child in `merchantId`. Orders are created, but the hosted-page token names `ptplsyschip82524`, so they're booked on our MID. SI through it gets the same GL-400-001.
- To test it directly, generate an RSA key under that MID in GCC, or ask PayGlocal what it's for.
- The probe takes `PAYGLOCAL_UAT_KID_MID`, `ISSUER_MID`, `HEADER_MID` and `PAYLOAD_MID=1` for these experiments.

## Request envelope (all server calls)

- Body: a JWE of the JSON, `alg RSA-OAEP-256`, `enc A128CBC-HS256`, `kid` = the public KID, `issued-by` = MID.
- Header `x-gl-token-external`: a JWS RS256 over `{digest: sha256(JWE) base64, digestAlgorithm: SHA-256, exp, iat}`. The protected header has `kid` = the private KID, `x-gl-merchantId`, `issued-by`, `is-digested: true` and `x-gl-enc: true`.
- Headers: `Content-Type: text/plain`, `x-gl-merchantid`, `x-gl-kid`.
- GET (status): no body. The JWS digest is taken over the path, with `x-gl-enc: false`.
- PayGlocal insists on "use our SDK". Their only public JS client is `payglocal-js-client` (2022); `uat.mjs` reproduces it, adding the `importPKCS8(key, 'RS256')` fix it needs on Workers. If UAT rejects our signature, ask them for the private Node SDK.

## Endpoints: the emails versus the public docs (try both where they differ)

| Action | Email (2026-11-04) | Public docs |
| --- | --- | --- |
| Initiate (hosted PayCollect) | `POST /gl/v1/payments/initiate/paycollect` | same |
| SI sale (on-demand debit) | `POST /gl/v1/inreach/si/sale` | `POST /gl/v1/payments/si/sale` |
| Revoke mandate | `POST /gl/v1/inreach/si/update` `{merchantTxnId, standingInstruction:{mandateId, action:"REVOKE"}}` | `PUT /gl/v1/payments/si/status`, same body shape (also `PAUSE` and `ACTIVATE`) |
| Mandate status | (it says "Get Status") | `POST /gl/v1/payments/si/status` `{merchantTxnId, standingInstruction:{mandateId}}` |
| Transaction status | Get Status by `gid` or `merchantUniqueId` | `GET /gl/v1/payments/{gid}/status`, or the pre-signed `statusUrl` in the initiate response |

UAT base: `https://api.uat.payglocal.in`. The callback URL in the email's sample is PayGlocal's UAT dummy, `https://api.uat.payglocal.in/gl/v1/payments/merchantCallback`.

## Payload formats

SaaS one-off (email sample):
```json
{"merchantTxnId":"…","paymentData":{"totalAmount":"15","txnCurrency":"USD","billingData":{"firstName":"John","lastName":"Denver","addressStreet1":"…","addressStreet2":"…","addressCity":"Bangalore","addressState":"Karnataka","addressPostalCode":"560094","addressCountry":"IN","emailId":"…"}},"merchantCallbackURL":"…"}
```
The email also mentions an attached "travel business" payload, which is the wrong category for us; we never received it. Ask for a SaaS or subscription one.

UPI AutoPay mandate (email): add to PayCollect:
```json
"siAllowedPaymentMethods": ["UPI"],
"standingInstruction": {"data": {"type":"VARIABLE","maxAmount":"2000.00","frequency":"ONDEMAND","startDate":"YYYYMMDD","endDate":"YYYYMMDD"}}
```
The mandate goes PENDING → ACTIVE (debits allowed) | INACTIVE (declined) | CANCELLED. The `mandateId` comes from Get Status.

Card SI (docs): `standingInstruction.data` on PayCollect:
- `VARIABLE`: `maxAmount`, `numberOfPayments` (`"N"` = unlimited), `frequency`.
- `FIXED`: `amount`, `numberOfPayments`, `frequency`.
- Frequencies: `ONDEMAND`, `WEEKLY`, `BIWEEKLY`, `MONTHLY`, `QUARTERLY`, `HALFYEARLY`, `YEARLY`.
- Auto Debit (a MID setting) needs `startDate` and disables `ONDEMAND`/`VARIABLE`.
- The initiate response may carry `data.mandateId` (`md_…`); otherwise use Get Status after the first payment (`maskedMandateId`, `siId`).
- Card mandate statuses: ACTIVE, INACTIVE, EXHAUSTED.

Fallback formats to try if a case is rejected:
1. Card SI with `FIXED` + `amount` + `frequency: MONTHLY` + `startDate` instead of `VARIABLE`/`ONDEMAND`. Ask whether auto debit is on for the MID.
2. UPI with `numberOfPayments: "N"` added.
3. A sale with and without `merchantUniqueId`, `invoiceData` (`isBuyerNonIndividual`, `invoiceNumber`, `buyerName`, `buyerAddress`) and `txnCurrency`.

SI sale (email):
```json
{"merchantTxnId":"…","merchantUniqueId":"…","merchantDescriptor":{"notes":"Subscription renewal"},"standingInstruction":{"mandateId":"…"},"paymentData":{"totalAmount":"499.00","txnCurrency":"INR"},"invoiceData":{"isBuyerNonIndividual":"N","invoiceNumber":"…","buyerName":"…","buyerAddress":"…"}}
```
It returns `SENT_FOR_CAPTURE`; the outcome comes from Get Status: `SENT_FOR_CAPTURE` counts as captured, `AUTHORIZED` is not final (docs `get-status-service.mdx`), and `ISSUER_DECLINE` is a decline.

## Get Status fields worth reading

`Currency` is the order currency. `txnCurrency` is the currency the card was actually charged in, which differs when the customer accepted DCC on the hosted page. `Country` is the card's country, written as a currency code (e.g. `GBP`). `CardBrand`, `CardType` and `authApprovalCode` are also present. The converted amount isn't reported.

## Test cards (docs `reference/test-cards.mdx`; UAT only)

| Card | Outcome |
| --- | --- |
| `4242424242424242` (Visa) | success, international (UK) card: the page offers DCC and charges GBP unless the customer picks USD |
| `5497774415170603` (Mastercard) | documented as domestic success, but our UAT MID declines it in INR |
| `4000000000000127` | authentication (3DS) failure |
| `5555555555554444` | invalid CVV |
| `4000000000000002` | stolen card |
| `4000000000000119` | insufficient funds |

Any future expiry. Any CVV except for the invalid-CVV case. For the 3DS OTP, follow the on-screen prompt. Don't use `4111111111111111` or the other cards in `guides/testing.mdx`: UAT reads 4111… as an SBI (Indian) card, converts a USD order to INR, and the issuer declines it in INR. There's no published UPI test VPA; ask PayGlocal.

## Test plan (what each answers)

| # | Command | Answers |
| --- | --- | --- |
| 0 | `node uat.mjs check` | Keys import, the KIDs parse and the MID is found (offline) |
| 0b | Repeat 1 with `PAYGLOCAL_UAT_PUB_FILE=~/.secrets/payglocal-uat/webhook/<file>` | Only if 1 fails on decryption: is the webhook key the one PayGlocal expects for encryption? |
| 1 | `init usd-oneoff`, then pay with 4242… (and 5497… to see the INR conversion) | Is our JWE/JWS accepted? Does the hosted page work? Does `status` reach a final state? |
| 2 | `init usd-card-si` (VARIABLE/ONDEMAND), then pay | Is on-demand USD card SI enabled on our MID (their unanswered Q3)? Do we get a mandateId? |
| 3 | `si-status <mandateId>`, `sale <mandateId> 7.99 USD payments`, then `… inreach` | Which sale endpoint works for card SI? Is the debit immediate? |
| 4 | `init inr-card-si`, then try an Indian card if UAT offers one | Can Indian cards register SI (Q1)? Which methods does the hosted page show? |
| 5 | `init upi-si` | Is UPI AutoPay enabled? Can UAT simulate approval? Does a `sale` honour a 24 h pre-debit notice (Q2)? |
| 6 | `revoke <mandateId> inreach`, then `payments`; then `si-status` | Which revoke works; is the final status CANCELLED or INACTIVE? |
| 7 | `init usd-oneoff` with the failure cards | Decline and 3DS reason codes for our error mapping |

Not covered yet: the browser callback (it needs our URL to receive the POSTed `x-gl-token`) and webhooks (the URL is "configured through your PayGlocal representative"). Do these after 1–6 with a public receiver.

A declined attempt on the hosted page leaves Get Status at `INPROGRESS` (the customer may retry), so the decline reason only arrives in the browser callback. Runs are saved to `runs.json` (gid → case, mandateId, statusUrl).
