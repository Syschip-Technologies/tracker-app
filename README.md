# All My Days

All My Days is a fast daily tracker built with Nuxt 4 + Nuxt UI, backed by NuxtHub storage on Cloudflare (D1/KV/R2) and Supabase Auth.

## Setup

Prereqs: Node + pnpm, a Supabase project (`SUPABASE_URL`, `SUPABASE_KEY`).
For local dev against the remote preview D1/KV, set `NUXT_HUB_CLOUDFLARE_ACCOUNT_ID` and `NUXT_HUB_CLOUDFLARE_API_TOKEN` (see `.env.example`).
For Cloudflare deploys, set Supabase values as Worker secrets (they are read at runtime).
Guided Story Life Setup is disabled by default. To enable it, configure server-only `NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY` and set `NUXT_STORY_LIFE_SETUP_ENABLED=true`. Enabling this switch certifies completion of the rollout checklist (dedicated paid Google project with billing alerts, audience/terms compliance, and optional request logging/data sharing disabled). The model is pinned to the `gemini-3.8-flash` baseline with structured output and low thinking. Quotas and byte limits are centralized code defaults. Native audio capture uses `@capgo/capacitor-audio-recorder`; run `npx cap sync` after dependency installation before building iOS or Android. Review and discard of existing drafts remain available while extraction is disabled.

Run the ticket-scoped offline verification with `pnpm -s test:life-setup`. Paid model qualification is separate and opt-in: inspect `node scripts/eval-life-setup-models.mjs --help`; never pass credentials as command-line arguments.

The synthetic evaluator prints a private temporary report directory containing `report.md` and `report.json`, saved after every case. Reports include the exact generation request/schema, provider response, normalized draft, expectations and failure reasons; HTTP headers/API keys are excluded. Copy reports you want to retain before temporary-directory cleanup. Run all 12 cases with `--run-paid-eval --max-spend=0.75`; optionally pass `--thinking-level=medium`. Recheck a saved result without further charges using `--replay-report=/path/to/report.json`. Scores count unmatched expectations and forbidden phrases, not a comprehensive hallucination audit. The fixed corpus does not certify audio/device behavior or unseen histories.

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
- `pnpm gate` — parallel `lint` + `typecheck`, then `build` (what CI should run; use `--serial` when needed).
- `pnpm preview` — temporary remote Cloudflare dev session (preview bindings).
- `pnpm deploy:staging` — deploy the preview Worker (updates preview backend).
- `pnpm deploy:prod` — deploy the production Worker (updates prod backend).
- `pnpm db:migrate <preview|production>` — remote D1 migration status/apply (never `wrangler d1 migrations apply`).
- `./agent …` — commits, agent slots, planner/worker launch, Playwright, Astra (shared kit; plain-language guide in `~/projects/agent-kit/GUIDE.md`; project settings in `scripts/agent.d/`).

Orientation for contributors and agents: `STRUCTURE.md` (code map), `DESIGN.md` (UI standard), `docs/README.md` (operational docs).

## Releases

Dev PRs use `pnpm gate --dev` plus focused tests; build-sensitive changes still
need a build. Production uses the stricter [release process](docs/releasing.md)
and [reusable release standard](docs/release-standard.md). Start with
`pnpm release:config`; `pnpm release:check` runs the automatic release checks.
Main requires recorded candidate qualification and both GitHub release checks.
Remote branch protection must be activated as described in the release runbook.
