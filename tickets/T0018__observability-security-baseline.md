# Ticket T0018 — Observability + security baseline

Type: api+ui
Created: 2026-03-27

## User Summary

- Add a minimal, production-useful observability stack without building an internal admin dashboard.
- Prioritize vendor dashboards and low-friction integrations over custom infra.
- Optimize for business signal, security, and stability with the fewest moving parts.
- Keep the implementation simple, privacy-aware, and easy to extend later.

## Current repo baseline

From the current repo state:

- No PostHog or Sentry packages/config are present in `package.json` or `nuxt.config.ts`.
- No `nuxt-security` or `@nuxtjs/robots` module is currently configured.
- Cloudflare Worker deploy configs (`wrangler.jsonc`, `wrangler.staging.jsonc`) do not currently declare an `observability` block.
- Logging is mostly ad hoc `console.error` / `console.warn` statements spread across composables and API routes.
- The app already has clear server-side action points that are suitable for instrumentation:
  - journal save: `server/api/day/[date].put.ts`
  - habit create/update: `server/api/habits/*`
  - milestones / memory create: `server/api/milestones/events/*`
  - home resurfacing load: `server/api/home/index.get.ts`
  - phone/media upload routes: `server/api/media/upload-session/*`, `server/api/day/[date]/media*`

## First-principles recommendation

This is a personal tracker / journal product. Privacy is not optional.

That changes the recommendation in one important way:

- Use PostHog for curated product analytics.
- Use Sentry for errors and performance.
- Use Cloudflare native observability for Worker/runtime truth.
- Use `nuxt-security` for baseline hardening.
- Use `@nuxtjs/robots` to keep preview/non-production out of search.
- Do **not** enable broad autocapture or broad session replay across the authenticated app by default.

Reason:

- journaling text, habits, memories, and media are highly sensitive
- broad replay/autocapture creates privacy risk and data-noise quickly
- curated events provide most of the product value with far less risk

## Recommended stack and module choices

### 1) Product analytics — PostHog

Use the official Nuxt integration:

- `@posthog/nuxt`
- `posthog-js`

Recommendation for this app:

- disable noisy/broad autocapture unless explicitly needed later
- disable session recording by default in authenticated app areas
- capture only explicit, curated product events
- send no journal text, milestone notes, habit names, or media URLs as event properties

### 2) Error tracking + performance — Sentry

Use the official Nuxt SDK:

- `@sentry/nuxt`

Recommendation for this app:

- client errors
- server errors
- performance tracing with conservative sampling
- no general replay at first
- if replay is later enabled, do it only on error and with aggressive masking/blocking

### 3) Infra/runtime observability — Cloudflare native

Use Cloudflare Worker observability directly:

- Workers Logs
- built-in request/error/duration/CPU metrics
- dashboard/tail for deploy/debugging

Implementation note:

- add `observability.enabled` to both `wrangler.jsonc` and `wrangler.staging.jsonc`
- set a deliberate `head_sampling_rate` instead of relying on implicit defaults

### 4) Security baseline — Nuxt Security

Use:

- `nuxt-security`

Recommendation for this app:

- enable baseline headers
- enable request-size limiting
- enable rate limiting
- enable allowed-method restrictions
- keep configuration conservative to avoid breaking Supabase auth, Google Fonts, R2/media, or current app flows

### 5) Non-production indexing guard

Use:

- `@nuxtjs/robots`

Recommendation:

- preview/staging/dev should be `noindex`
- production robots policy can remain simple for now

## Scope

This ticket should implement a **minimal baseline**, not the full future observability program.

### In scope

#### A. Add packages and baseline config

- Add PostHog integration support
- Add Sentry integration support
- Add `nuxt-security`
- Add `@nuxtjs/robots`
- Add Cloudflare Worker `observability` config in both Wrangler files

#### B. Add a small app-level analytics abstraction

Create one thin internal abstraction instead of calling vendor SDKs everywhere.

Suggested shape:

- `app/composables/useAnalytics.ts`
- optional shared event names/types under `lib/domain/analytics.ts`

Responsibilities:

- `capture(eventName, props?)`
- `identifyUser(...)`
- `resetAnalyticsUser()`
- `setUserProperties(...)`
- no-op safely when analytics is disabled or not configured

Important:

- app code should call the internal wrapper, not `posthog.capture(...)` directly everywhere
- this keeps vendor replacement / testing / privacy filtering manageable

#### C. Instrument only the high-value events that exist today

Implement only events for real flows already present in the repo.

Required initial events:

- `signup_completed`
- `first_journal_entry`
- `day_logged`
- `first_habit_created`
- `first_memory_saved`
- `on_this_day_viewed`
- `on_this_day_clicked`
- `storage_quota_hit` only if there is already a concrete quota path to hook into; otherwise skip for now

Do **not** fabricate future billing events if the billing system is not implemented yet.

If a requested product event does not yet have a real product flow, do one of these:

- omit it for now, or
- define the event name/type in the analytics domain file but do not emit it yet

#### D. Add user property updates conservatively

Recommended initial user properties:

- `entries_count`
- `memories_saved_count`
- `days_active_7d`
- `days_active_30d`

Only set properties that can be computed cleanly from existing data.

If any property is expensive or awkward to compute during this ticket, skip it.

#### E. Add Sentry baseline configuration

Implement:

- client init
- server init
- DSN-based enable/disable via runtime config/env
- environment tagging (`development` / `preview` / `production`)
- conservative tracing sample rate

Important privacy/stability notes:

- do not send journal body text, milestone notes, or media URLs as custom context
- do not attach email/name by default
- stable internal user id is acceptable; hashed id is better if easy without adding complexity

#### F. Add `nuxt-security` conservatively

Implement a baseline that is hard to regret:

- headers
- request size limiter
- rate limiter
- allowed methods restrictor
- hide powered by

Use stricter route rules where appropriate, especially for:

- `/api/auth/**`
- `/api/media/upload-session/**`
- `/api/media/blob/**`
- `/api/dev/**`

Do **not** turn this ticket into a large CSP/CSRF debugging exercise.

Specific guidance:

- keep CSP conservative if enabled at all
- if CSRF looks likely to break Supabase/auth/app flows, leave it out of this ticket and document it as a follow-up

#### G. Add robots rules

Implement:

- preview/non-production = `noindex`
- keep the setup simple and explicit

### Out of scope

- building an internal admin dashboard
- building a custom BI/reporting system
- broad replay across authenticated journal/habits/milestones screens
- full security review / penetration testing
- billing analytics for flows that do not yet exist
- broad event backfill for every existing user action
- warehouse/log export setup
- long-term log retention plumbing beyond Cloudflare native defaults

## Product analytics event guidance

The worker should keep event naming clean and stable.

Recommended event naming for this ticket:

- `signup_completed`
- `day_logged`
- `first_journal_entry`
- `first_habit_created`
- `first_memory_saved`
- `on_this_day_viewed`
- `on_this_day_clicked`

Event property guidance:

- use small, factual properties only
- acceptable examples:
  - `source: 'home' | 'journal' | 'milestones'`
  - `layout: 'text-only' | 'portrait-text' | 'portrait-snippet' | 'landscape-snippet'`
  - `lookbackKind`
  - `sourceKind`
- do **not** send:
  - journal text
  - event/memory notes
  - habit titles
  - media URLs / signed URLs
  - raw search queries
  - user email / name

## Worker Instructions

### Acceptance criteria

- [ ] `package.json` and `nuxt.config.ts` are updated with the selected minimal stack:
  - [ ] PostHog support
  - [ ] Sentry support
  - [ ] `nuxt-security`
  - [ ] `@nuxtjs/robots`
- [ ] Cloudflare Worker observability is explicitly enabled in both `wrangler.jsonc` and `wrangler.staging.jsonc`
- [ ] A thin internal analytics wrapper exists and app code uses it instead of vendor calls scattered everywhere
- [ ] Only the explicitly approved high-value events are instrumented
- [ ] Analytics is easy to disable by env/runtime config and is off locally by default unless intentionally enabled
- [ ] Sentry is configured for both client and server with conservative defaults
- [ ] `nuxt-security` baseline is active without breaking current auth/media/app flows
- [ ] Preview/non-production is configured as `noindex`
- [ ] No sensitive user content is sent to analytics/error vendors
- [ ] No new custom dashboard UI is added inside the app

### Development plan

1. Add the minimal vendor packages and runtime config plumbing.
2. Add Cloudflare Worker observability config to both Wrangler files.
3. Create a thin internal analytics abstraction and central event/type definitions.
4. Instrument only the approved product events in existing flows.
5. Add Sentry client/server setup with conservative sampling and minimal context.
6. Add `nuxt-security` with a conservative baseline and route-specific tightening.
7. Add `@nuxtjs/robots` with explicit non-production `noindex` behavior.
8. Verify critical flows manually and keep scope tight if a security setting is unexpectedly disruptive.

### Critical notes

#### 1) Privacy constraints matter more than analytics completeness

This app handles:

- journal text
- habits / routines
- milestone memories
- media uploads

Therefore:

- no broad autocapture by default
- no broad replay by default
- no content fields in analytics props
- no media URL logging to vendors

#### 2) Prefer server-authoritative instrumentation where possible

For durable business events, prefer hooking at successful server completion points over optimistic UI clicks.

Examples:

- `day_logged` / `first_journal_entry`: prefer successful journal save path
- `first_habit_created`: prefer successful create path
- `first_memory_saved`: prefer successful milestone event creation path

UI-only events are still fine when the event is fundamentally a UI action:

- `on_this_day_viewed`
- `on_this_day_clicked`

#### 3) Keep preview/dev data isolated

Do not silently send local development traffic into production analytics.

Preferred setup:

- local dev: disabled by default
- preview: separate env/project/dataset or disabled until intentionally enabled
- production: enabled

This is required to preserve a simple and trustworthy `dev -> preview -> prod` cycle.

Rationale:

- the code path can stay the same across preview and prod
- behavior differences stay env/config driven instead of code-driven
- preview traffic does not pollute production funnels, retention, or error volume

#### 4) Avoid broad Sentry replay in authenticated product areas

If the worker decides replay is necessary in this ticket, the maximum acceptable baseline is:

- replay on error only
- strong masking
- blocked media
- ideally restricted away from the authenticated app area

However, the preferred implementation for this ticket is: **no replay yet**.

#### 5) Do not let `nuxt-security` become a CSP rabbit hole

The goal is baseline hardening, not a perfect CSP in one ticket.

If a security setting causes friction with:

- Supabase auth/callback flow
- Google Fonts
- R2/media serving
- phone upload flow
- existing app fetch patterns

choose the simpler safe baseline and document the stricter follow-up.

### Files likely involved

- `package.json`
- `nuxt.config.ts`
- `wrangler.jsonc`
- `wrangler.staging.jsonc`
- `app/composables/useAnalytics.ts` (new)
- `lib/domain/analytics.ts` (new, optional but recommended)
- one or more Sentry setup files per Nuxt conventions
- one or more existing server/UI files for event emission

Likely existing instrumentation points:

- `server/api/day/[date].put.ts`
- `server/api/habits/index.post.ts`
- `server/api/milestones/events/index.post.ts` or equivalent create route
- `app/pages/app/index.vue`
- `server/api/home/index.get.ts`
- `app/pages/login.vue`
- `app/pages/confirm.vue`

### Verification guidance

The worker should verify at least:

1. app boots with analytics/security modules enabled
2. local dev remains quiet when analytics is disabled
3. preview/prod config paths do not crash on missing optional analytics env when disabled
4. a journal save emits the intended analytics event only once
5. a first habit create emits the intended analytics event only once
6. home resurfacing view/click emits the intended UI event
7. Sentry init does not break SSR or Cloudflare Worker startup
8. key auth/media flows still work after `nuxt-security` baseline is added
9. preview/non-production returns appropriate `robots` behavior
10. where verification depends on external vendor dashboards or account settings, pause and ask the user to perform/confirm the out-of-app check

Out-of-app checks the worker should explicitly request from the user when needed:

- confirm PostHog events are arriving in the intended project/environment
- confirm Sentry events/issues appear in the intended project/environment
- confirm preview and production are separated as intended in vendor dashboards
- confirm Cloudflare Workers Logs / metrics are visible after deploy if dashboard access is needed

The worker should not guess these vendor-side results from app behavior alone.
If a step requires dashboard/account visibility outside the repo or local app, the worker should state exactly what needs to be checked and ask the user to confirm it before claiming completion.

### Commands and recursive development

- Do not run gate unless the user explicitly asks for end-process/gate.
- Use focused verification only.
- Use Playwright MCP + dev logs/console checks where useful.

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running: `./scripts/agent dev <slot>`
  - Use Playwright MCP + dev logs/console checks and iterate until accepted
  - Run `pnpm -s gate`
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`

## Open questions for the user

1. Should analytics be enabled on preview, or production-only for now?
2. Do you want any replay at all in v1, or should replay be fully deferred because the app contains sensitive journal/media content?
3. Do you want this as one combined baseline ticket, or do you want security hardening split from observability/instrumentation?

## Sources used for planning

- PostHog Nuxt docs: `https://posthog.com/docs/libraries/nuxt-js`
- PostHog JS docs: `https://posthog.com/docs/libraries/js`
- Sentry Nuxt docs: `https://docs.sentry.io/platforms/javascript/guides/nuxt/`
- Nuxt Security docs: `https://nuxt-security.vercel.app/`
- Cloudflare Workers Logs docs: `https://developers.cloudflare.com/workers/observability/logs/workers-logs/`
