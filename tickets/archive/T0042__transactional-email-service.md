# T0042 — Transactional email (Cloudflare Email Service)

Type: api+operations; small UI only for email preferences if needed.
Created: 2026-10-12

## Status

_Closed 2026-10-13._
- **Outcome:** Live on preview. All auth email goes through the Supabase Send Email Hook to Cloudflare Email Service (`notify.allmydays.co`); the billing outbox (`0052`) is used by T0041. Production stays off (`NUXT_EMAIL_ENABLED=false`) until the production Supabase project exists.
- **Verified evidence (2026-10-13, preview):** signup, password-reset and reauthentication emails delivered; SPF, DKIM and DMARC pass (owner checked headers); password reset while signed in as another account lands in the reset account; signed hook test after restricting the binding returned 200; `test:email` 10/10; release config checks pass.
- **Settings (preview Supabase):** security notices on for password changed, email changed, sign-in method linked and removed (phone and MFA off); email rate limit 100/hour.
- **Moved out:** production hook, `NUXT_EMAIL_ENABLED=true` and the Email Service quota check → T0035 A4; invoice and credit-note templates → T0041 (accountant); email-change flow → K11; account-deletion code email → exercised when deletion is enabled (T0030); privacy disclosure → T0040; email design → T0043.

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

- [x] Every app and auth email goes through the single owner, with templates in the repo, durable retries and no content leakage.
- [x] Preview configured and verified. Production configuration moved to T0035 A4 (needs the production Supabase project).
- [x] T0041 queues billing notices in the same batch as the ledger change (invoice documents wait for the accountant, in T0041).
- [x] Deliverability records pass; bounces and complaints are suppressed by Email Service with replies going to the monitored support mailbox. Quota check moved to T0035 A4; privacy listing to T0040.
