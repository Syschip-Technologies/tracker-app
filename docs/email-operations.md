# Transactional email operations

Purpose: enable and operate app email (auth email via the Supabase Send Email Hook, queued billing/account email). Owners: `server/utils/email/`, `server/api/internal/email/supabase-hook.post.ts`, `server/db/repositories/emailOutbox.ts`. Read when enabling email in an environment, rotating the hook secret, or debugging delivery.

## How it works

- **Auth email:** Supabase calls `POST /api/internal/email/supabase-hook` (Standard Webhooks signature). The Worker renders the template and sends synchronously through the `EMAIL` binding. Signup links go straight to our `/confirm?token_hash=…` and password-reset links to `/update-password?token_hash=…`; each page verifies the token itself, so the link works on any device or browser (Supabase's verify endpoint returns a PKCE code only the requesting browser can exchange) and a reset never acts on another signed-in account. Invite and email-change links still go to Supabase's `/auth/v1/verify` with the original `redirect_to`. Links and codes are never stored. A failed send returns an error, Supabase surfaces it, and the user retries.
- **Signup with an already confirmed address:** Supabase answers like a new signup and sends nothing. The signup form (and "Resend code") calls `POST /api/auth/signup-existing`, which always answers the same and immediately. After the response it looks the address up with the service-role key (admin users `filter`, an undocumented GoTrue substring match: escaped, paged, exact match picked, confirmed only) and queues `account.signup_existing` to the owner; the minute scheduler sends it. At most one per hour and three per rolling day per account, none once deletion has started (`server/utils/email/existingAccountNotice.ts`). Failures log `[email] signup_existing_failed <code>`; `lookup_*` codes mean the hosted filter or service key needs checking.
- **Queued email (billing/account):** producers insert into `email_outbox` in the same D1 batch as the state change (`emailOutboxInsertStatement`). The minute scheduler drains it with leases, exponential backoff (8 attempts / 3 days), and scrubs the payload once sent or abandoned. Terminal rows are deleted after 30 days, and account deletion purges the account's rows.
- **Operator email:** `operator.storage_near_limit` goes to `OPERATOR_ALERT_EMAIL` (a Wrangler var, set to the monitored operator-10@example.invalid in both environments; falls back to `EMAIL_REPLY_TO`) from the billing sender; it carries an account ID and byte counts only. It needs email enabled in that environment like any queued email.

## Enable in an environment (preview first)

**Prerequisite:** Cloudflare **Bot Fight Mode** must stay off for `allmydays.co`. It challenges server-to-server calls (Supabase's email hook, Razorpay webhooks) with a 403 before they reach the Worker, and the Free plan allows no per-path exception.

1. **Cloudflare:** Workers Paid plan. Dashboard → Compute → Email Service → Email Sending → Onboard Domain → `notify.allmydays.co`.
   - Review the proposed DNS records first. They must not change the root `allmydays.co` MX, SPF or `_dmarc` records, which belong to Purelymail mailboxes.
   - The domain must be onboarded **before** deploying a Worker that has the `send_email` binding.
2. **Addresses:** the sender vars are in `wrangler*.jsonc` (`EMAIL_FROM_AUTH`, `EMAIL_FROM_BILLING`, `EMAIL_REPLY_TO`). The reply-to mailbox must exist and be monitored.
3. **Supabase** (per project; preview and production are separate projects): Dashboard → Authentication → Hooks → Send Email → HTTPS.
   - URL: `https://<environment origin>/api/internal/email/supabase-hook`.
   - Generate the secret, then store it as the Worker secret `SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET` (`wrangler secret put SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET [-c wrangler.staging.jsonc]`).
   - Leave the hook disabled until step 4 is deployed.
4. Set `NUXT_EMAIL_ENABLED` to `"true"` in that environment's wrangler config and deploy.
5. Enable the hook in Supabase. Verify with a disposable account: signup confirmation, password reset, email change, and the account-deletion code. Check SPF/DKIM/DMARC pass in the received headers.
6. Optional security notices (password or email changed, identity or MFA changes) are sent when enabled under Supabase Authentication → Notifications. Each one goes through the same hook.

## Bounces, complaints and limits

- The `EMAIL` binding may only send from `no-reply@` and `billing@notify.allmydays.co` (`allowed_sender_addresses`; `release:config` checks every sender var is allowed).
- Bounces return to Cloudflare through the `cf-bounce` records created at onboarding. Hard bounces and complaints automatically add the recipient to Email Service's suppression list for that sending domain. A send to a suppressed address fails with `E_RECIPIENT_SUPPRESSED`, which the transport treats as permanent (not retried). Suppressed sends appear as **Rejected** in the Email Service sending logs; review them there, and remove an entry only after the recipient confirms the address works.
- No bounce mailbox is needed: replies go to the monitored `operator-10@example.invalid` reply-to.
- New accounts start with a conservative daily quota that rises with reputation. Before launch, check the current quota in the Email Service dashboard against expected signup volume, and request an increase from that page if needed.

## Rollback

Disable the Send Email hook in Supabase. Supabase falls back to its built-in mailer immediately. Setting `NUXT_EMAIL_ENABLED=false` also stops queued sends, and rows wait in the outbox for up to 3 days.

## Diagnostics

Logs carry fixed codes only (`[email] auth_hook_failed` with the action and code; scheduled task `email`). Query the outbox state with `node scripts/sql_helper.mjs "SELECT status, diagnostic_code, count(*) FROM email_outbox GROUP BY 1,2" --json`. Delivery events are in Cloudflare Email Service logs.
