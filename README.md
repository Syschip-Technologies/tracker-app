# All My Days

All My Days is a fast daily tracker built with Nuxt 4 + Nuxt UI, backed by NuxtHub storage on Cloudflare (D1/KV/R2) and Supabase Auth.

## Setup

Prereqs: Node + pnpm, a Supabase project (`SUPABASE_URL`, `SUPABASE_KEY`).
For local dev against the remote preview D1/KV, set `NUXT_HUB_CLOUDFLARE_ACCOUNT_ID` and `NUXT_HUB_CLOUDFLARE_API_TOKEN` (see `.env.example`).
For Cloudflare deploys, set Supabase values as Worker secrets (they are read at runtime).

Guided Story Life Setup is disabled by default. To enable it, configure a paid Gemini API key and set `STORY_LIFE_SETUP_ENABLED=true`, `STORY_LIFE_SETUP_PAID_SERVICE_CONFIRMED=true`, and `STORY_LIFE_SETUP_PROVIDER_LOGGING_DISABLED_CONFIRMED=true`; the final flag attests that optional provider request logging/data sharing is disabled for that Google project. Optionally pin `STORY_LIFE_SETUP_MODEL`, `STORY_LIFE_SETUP_TIMEOUT_MS`, and the atomic daily attempt limits (`STORY_LIFE_SETUP_USER_DAILY_ATTEMPTS`, default 3; `STORY_LIFE_SETUP_GLOBAL_DAILY_ATTEMPTS`, default 100). Keep `GEMINI_API_KEY` server-only. Native audio capture uses `@capgo/capacitor-audio-recorder`; run the normal `npx cap sync` workflow after dependency installation before building iOS or Android. Do not enable the feature until the privacy terms and paid-service status have been reviewed for the target environment.

```bash
pnpm install
pnpm dev
```

Branch mapping:
- `dev` → preview backend (Worker: `tracker-app-preview`)
- `main` → production backend (Worker: `tracker-app`)

## Sentry Baseline

Runtime events:
- Set `NUXT_PUBLIC_SENTRY_DSN` in Worker vars for each environment (`wrangler.staging.jsonc` for preview, `wrangler.jsonc` for prod).
- Keep `NUXT_PUBLIC_APP_ENV` as `preview`/`production` so Sentry environment separation stays clean.

Build-time source maps:
- Set `SENTRY_AUTH_TOKEN` (secret), `SENTRY_ORG`, and `SENTRY_PROJECT` in build/deploy env.
- On Cloudflare Workers Builds, `SENTRY_RELEASE` can usually be left unset because the app will use `WORKERS_CI_COMMIT_SHA` automatically. Set it manually only if you want to override that.
- Optional: set `SENTRY_DIST` if you want a separate build number; otherwise a short commit SHA is used.
- Source maps are generated only outside local dev and uploaded only when the required upload env vars are present.
- To keep Cloudflare builds under memory limits, the current setup uploads browser/client source maps only. Server events are still captured, but server stack traces use the built worker output instead of uploaded source maps.

Recommended Sentry alerts (dashboard-side):
- `production`: new unhandled issue.
- `production`: spike in issue count over 5-10 minutes.
- `preview`: any new issue (early warning before main/prod).

## Commands

- `pnpm dev` — local dev server with HMR (fastest for UI work).
- `pnpm lint` — correctness-first lint (no formatting wars).
- `pnpm typecheck` — TypeScript typecheck (strict, tuned for low churn).
- `pnpm gate` — `lint` → `typecheck` → `build` (what CI should run).
- `pnpm preview` — temporary remote Cloudflare dev session (preview bindings).
- `pnpm deploy:staging` — deploy the preview Worker (updates preview backend).
- `pnpm deploy:prod` — deploy the production Worker (updates prod backend).
