# T0042 — Transactional email (Cloudflare Email Service)

Type: api+operations; small UI only for email preferences if needed.
Created: 2026-10-12

## Status

_As of 2026-10-13._
- **Outcome so far:** Implemented and off by default (`NUXT_EMAIL_ENABLED=false`). On 2026-10-13 `notify.allmydays.co` was onboarded (root Purelymail records untouched), `0052` was applied on preview, and preview deployed with the `EMAIL` binding (build success).
  - The Supabase Send Email Hook endpoint renders every auth email (signup, invite, OTP/deletion code, recovery, email change including the reversed secure-change mapping, reauthentication, security notices) and sends it through the `EMAIL` binding.
  - A durable `email_outbox` (migration `0052`) with leases, backoff, scrubbing and retention is drained by scheduled work and purged on account deletion.
  - Sender vars and the binding are in both wrangler configs; the operations runbook is `docs/email-operations.md`.
- **Decided (agent, 2026-10-13):** auth delivery uses the hook (templates in the repo). Deviation from the design below: auth emails are sent synchronously and **never queued**, so links and codes are never stored. On failure Supabase shows an error and the user retries.
- **Verified evidence:** `pnpm test:email` 9/9; account-data 50/50, billing 61/61, notification-retention 95/95, cloudflare-resources 8/8, release tests 6/6; `release:config` passes.
- **Live on preview (2026-10-13):** the hook is enabled in Supabase, `SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET` is installed, and `NUXT_EMAIL_ENABLED=true` on preview. A signed test send returned 200. Note: preview and production still share this Supabase project, so all auth email currently goes through the preview Worker until T0035 splits the projects.
- **Remaining (human):** confirm delivery and SPF/DKIM/DMARC pass; test signup, reset and email change with a disposable account; choose the security notifications.
- **Remaining (code):** billing templates arrive with T0041; there are no account notices, because no flow promises one. The email design pass (brand header, dark mode, footer, signup code prominence) moved to [T0043](T0043__logo-redesign-and-brand-integration.md).
- **Verified on preview (2026-10-13):** signup email delivered after Cloudflare Bot Fight Mode was turned off (it had challenged the hook with a 403).
- **Decided (owner, 2026-10-13):** sender addresses `no-reply@` and `billing@notify.allmydays.co`, reply-to `operator-10@example.invalid` (no mailboxes needed for the send-only addresses).

## Objective

One server-side owner for every email the app sends, with templates and copy in the repo, consistent branding, delivery logs and bounded retries. Consumers:

1. **Billing (T0041 §17):**
   - first-purchase confirmation and receipt;
   - annual renewal reminder and annual receipt;
   - cancellation confirmation;
   - failed-payment and card-expiry notices;
   - refund credit note;
   - on-demand "email me a copy" of any invoice.

   Monthly renewal receipts are not emailed; they stay downloadable in Billing history (T0041 §17).
2. **Auth (currently Supabase's built-in mailer):**
   - signup confirmation;
   - OTP and magic link;
   - password recovery;
   - email change;
   - re-authentication, including the account-deletion OTP.
3. **Account data:** export-ready and deletion-completed notices where those flows already promise them (check T0030 owners before adding any).

## Design

- **Owner:** `server/utils/email/`. It holds a small `sendEmail({ to, template, data, idempotencyKey })` over the `EMAIL` binding, typed templates (HTML plus plain text) and one shared layout.
  - No marketing email; transactional only.
  - Bodies never contain journal content, media links or tokens beyond the single action link or code the email exists to deliver.
- **Durability:** a D1 `email_outbox` with an idempotency key, leased sends, bounded retries with backoff, and status. It is drained by the existing scheduled work.
  - Billing emails are queued in the same D1 batch as the ledger change that causes them.
  - Auth emails are sent synchronously, because the user is waiting, and are never queued (superseded 2026-10-13: links and codes are never stored; on failure Supabase shows an error and the user retries).
  - Log a provider message id; never log full bodies.
- **Auth delivery** (recommended: the hook):
  - **(a) Send Email Hook:** Supabase calls a signed endpoint on our Worker with the email action and token. We render our template and send. The signature uses Supabase's standard webhook secret. If the hook endpoint fails, auth email fails, so the endpoint must be minimal and highly available.
  - **(b) Custom SMTP:** point each Supabase project's SMTP at Cloudflare's SMTP submission using an API token scoped to Email Sending. Simplest, but templates stay in the Supabase dashboard rather than the repo.
  - Whichever is chosen, preview and production Supabase projects each get their own configuration (T0035 A2/A4). Keep Supabase's own auth rate limits.
- **Deliverability:**
  - Onboard the domain in Email Service (it adds SPF, DKIM and DMARC records).
  - Use separate from-addresses for auth and billing.
  - Set a support reply-to.
  - Handle bounces through Email Routing to a monitored address.
  - Check the Email Service sending limits against expected volume before launch.
- **Privacy:** add Cloudflare Email Service as a service provider in the T0040 disclosures. Email delivery logs fall under account-data ownership with a short retention period.
- **Beta risk:** keep one interface so the delivery provider can be swapped (Resend/Postmark) without touching templates or callers.

## Stages

1. Domain onboarding, the binding in `wrangler*.jsonc` for preview and production, and the owner module, layout and outbox.
2. Auth email per the decision, rehearsed on the preview Supabase project with a disposable account; the production project follows under T0035.
3. The billing templates T0041 needs, once the accountant has specified the invoice fields and numbering.

## Minimal verification

- Unit tests:
  - template rendering (no personal content beyond what's required);
  - outbox idempotency and retry;
  - hook signature verification, if the hook is chosen.
- Preview:
  - each auth email reaches an inbox, with SPF/DKIM/DMARC passing;
  - a forced send failure retries and then succeeds;
  - one sample billing invoice, once T0041 produces one.

## Acceptance criteria

- [ ] Every app and auth email goes through the single owner, with templates in the repo, durable retries and no content leakage.
- [ ] Preview and production are configured separately, and auth email works on both Supabase projects.
- [ ] T0041 can queue billing notices and invoices in the same batch as the ledger change.
- [ ] Deliverability records pass, the bounce mailbox is monitored, and the provider is listed in the privacy disclosures.
