# Production security and privacy operations

Purpose: provider settings, access policy, gated rollout order and incident defaults that code cannot enforce. Read before production configuration, enabling a gated feature, provider dashboard reviews, analytics erasure follow-up, or an incident. Do not turn on analytics, account-data acceptance or Life Setup merely because a deploy succeeds.

## Access and environment policy

- Require individual accounts, MFA, least-privilege roles, and access review for Cloudflare, Supabase, Sentry, PostHog, RevenueCat, Paddle, Apple, Google, and the Gemini billing project. Do not share operator bearers or service-role credentials.
- Production data is not a test fixture and must not be copied into local/preview. Support starts from operation IDs, closed status/error codes, counts, and synthetic reproductions. Inspect life content only through a separately authorized, audited process when strictly necessary.
- Keep production and preview D1, KV, CACHE, R2, Worker rate-limit namespaces, Sentry projects/environments, PostHog projects/environments, billing sandbox/production, and provider credentials isolated. Public SDK/project keys are identifiers, not server credentials; do not publish service-role, operator, webhook, source-map, or Gemini secrets.
- Rotate a server secret after staff/access change, suspected disclosure, or provider guidance. Deploy readers for the replacement before revoking the old value where overlap is supported. Rotation of `ACCOUNT_DELETION_HMAC_SECRET` or `MEDIA_UPLOAD_SESSION_SECRET` invalidates outstanding proofs/capabilities and needs an announced maintenance decision.

## Deploy order

1. Apply pending migrations to preview first through `pnpm db:migrate preview --apply` (it records a Time Travel bookmark); production only under release authorization ([releasing.md](releasing.md)).
2. Keep the preview canonical `NUXT_PUBLIC_WEB_ORIGIN` set to the reviewed `https://preview.allmydays.co` origin in `wrangler.staging.jsonc`. Production is `https://allmydays.co`; missing or mismatched configuration fails cookie mutations closed.
3. Confirm separate preview/production bindings `RATE_LIMIT_PUBLIC`, `RATE_LIMIT_AI`, `RATE_LIMIT_ACCOUNT`, `RATE_LIMIT_UPLOAD`, `RATE_LIMIT_QR_INVALID`, `RATE_LIMIT_SENTRY`, and `RATE_LIMIT_SEARCH`. Wrangler config sets 60-second limits of 12, 20, 12, 600, 30, 60, and 120. Keep namespace IDs different between environments.
4. Set required server-only credentials already documented by each owner: Supabase, billing/webhook/operator, account deletion/export, media capability, FCM, Sentry source-map upload, and Gemini. Never add values to source, output, analytics, or support tickets.
5. Deploy code with `NUXT_PUBLIC_ANALYTICS_ENABLED=false`, `NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED=false`, `NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED=false`, `NUXT_STORY_LIFE_SETUP_ENABLED=false`, and `NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED=false`. Confirm ordinary reads work and expensive work fails safe if a binding is deliberately absent.
6. Qualify on staging with synthetic accounts and canary content: two accounts (no cross-account access), cookie and native bearer paths, QR/media, a synthetic Sentry exception and PostHog event (inspect final vendor/edge bytes for canaries), and a D1 restore drill. Never use real personal content.
7. Enable one feature at a time only after its checklist is recorded. Analytics additionally needs `NUXT_PUBLIC_POSTHOG_KEY`, `NUXT_PUBLIC_POSTHOG_HOST`, and reviewed allowlists: `NUXT_PUBLIC_ANALYTICS_SOURCES`, `NUXT_PUBLIC_ANALYTICS_MEDIA`, `NUXT_PUBLIC_ANALYTICS_CAMPAIGNS`, `NUXT_PUBLIC_ANALYTICS_REFERRER_MAP`, `NUXT_PUBLIC_ANALYTICS_PRODUCT_IDS`, and `NUXT_PUBLIC_ANALYTICS_OFFERING_IDS`. Unknown codes are discarded.
8. Enable Life Setup only after the paid Gemini project has been reviewed for no training, optional request logging/data sharing disabled, correct key/billing project, and current retention terms; then set both Life Setup switches true. The attestation is an operator assertion, not code verification and not a zero-retention claim.
9. Apply the same reviewed migration/configuration to production, deploy with feature switches still off, run synthetic smoke checks, then enable gates in the documented order. Preserve the pre-migration bookmark and accepted deletion intents during any rollback.

## Provider dashboard checks

- **Cloudflare Dashboard → Workers & Pages → each Worker → Settings → Bindings:** six rate-limit bindings and private D1/KV/R2 bindings point to the intended environment. **Observability → Logs/Traces:** stored application/error logs are enabled at 100% sampling for preview and production; automatic invocation logs and traces remain disabled. Keep log messages content-free (fixed labels, safe codes, counts, opaque error identifiers). Disabling invocation logs is not a guarantee that custom/error records contain no request metadata: qualify actual stored records using synthetic requests, including capability-path requests, before real-user launch. Review account-level **Logpush/Tail** destinations separately. Confirm R2 public access/custom domains are off. Aggregate runtime metrics may remain.
- **Supabase Dashboard → Authentication → URL Configuration:** only exact production/preview HTTPS callbacks and `allmydays://auth/callback` are allowed. Review **Rate Limits**, **Email Templates** (deletion OTP displays the token), service-role access, MFA, and leaked-password/bot controls supported by the plan.
- **Sentry → Project Settings → Security & Privacy:** send-default-PII and server-side IP storage/sensitive-field capture are off; replay, profiling, logs, and tracing are off. Use a dedicated preview environment/project where available. Select 30-day event retention where the plan supports it and record any forced deviation. Under **Source Maps**, confirm only build-token uploads exist and maps are not public. A synthetic exception must group with sanitized stack/release and no canary content.
- **PostHog → Project settings:** autocapture, pageviews/pageleave, session replay, surveys, heatmaps, dead clicks, exception/error capture, console logs, web vitals/performance, and remote feature collection are disabled. Keep only deliberate events. Permit explicit opaque-account identification (`person_profiles: 'identified_only'` in the client), with no arbitrary person attributes; do not set the SDK to `'never'`, which disables identity linking. Verify anonymous events retain `$process_person_profile: false` and no IP/GeoIP enrichment reaches vendor events. Event retention is 1 year on the PostHog free plan (verified 2026-10-16), enough for D30 and annual cohort comparison if the plan supports it; otherwise record the shorter plan limit. Saved insights are defined in [`lean-analytics.md`](./lean-analytics.md) and must display raw denominator counts and opt-in coverage.
- **RevenueCat → Project settings / Integrations / API keys:** production/sandbox projects and webhook authorization are isolated; restricted keys are server-only. RevenueCat/provider reports are financial truth for all subscriptions; PostHog covers only opted-in behavioral funnels.
- **Google AI Studio / Cloud project → API keys, billing, data-use controls:** key restriction, paid tier, no-training terms, and disabled optional logging/data-sharing are reviewed before attestation. Paid Gemini processing can still have provider retention under current terms.

Provider UIs and plan capabilities change. Record reviewer, date, project/environment, setting, and evidence link in the restricted launch checklist; do not put secrets or user content in that record.

## Analytics retention and erasure handoff

Application opt-out immediately suspends local capture and suppresses queued optional product events after the server accepts the revisioned write. It cannot recall an event already accepted by a provider.

Account deletion atomically creates one restricted `analytics_erasure_handoffs` row keyed by the internal opaque account UUID, with a due date 30 days later, before account-owned analytics rows are purged. This table is not exposed by user APIs or product analytics.

Restricted operator procedure:

1. Query only pending/failed handoffs due soon through restricted D1 access; record the UUID and operation in the restricted audit log, never a public ticket.
2. In PostHog, find the exact distinct ID and use the provider-supported person/event deletion workflow. In Sentry, use the provider-supported privacy/data-deletion workflow for the exact user ID and project/environment. Do not search by email, content, URL, or a derived hash.
3. Record provider request/confirmation identifiers and expected completion. Retry safely if a provider reports partial failure; do not claim app deletion means provider erasure is already complete.
4. Only after both provider workflows are confirmed, update that exact row to `status='complete'`, `completed_at=<UTC timestamp>`, and `updated_at=<same timestamp>`. A failure becomes `failed` with details retained only in the restricted audit system, not in this content-free table.
5. Escalate before `due_at`; the completion target is 30 days. Provider legal/transactional records and backups may follow separately disclosed retention obligations.

## Incident defaults

- Disable the narrow feature switch first; do not remove lifecycle/quota/storage guards or make private R2 public to recover service.
- Revoke affected server credentials, preserve opaque operation IDs/bookmarks, and use sanitized Sentry plus aggregate Cloudflare metrics. Keep full URLs, tokens, bodies, provider payloads, and SQL text out of logs/chat/tickets.
- For account-data/storage recovery, follow [`account-data-operations.md`](./account-data-operations.md). For billing and notifications, follow their existing owner runbooks. Unknown provider outcomes remain pending/needs-attention; they are not success.
