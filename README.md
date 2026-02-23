# Tracker App

A fast daily tracker built with Nuxt 4 + Nuxt UI, backed by NuxtHub storage on Cloudflare (D1/KV/R2) and Supabase Auth.

## Setup

Prereqs: Node + pnpm, a Supabase project (`SUPABASE_URL`, `SUPABASE_KEY`).
For local dev against the remote preview D1/KV, set `NUXT_HUB_CLOUDFLARE_ACCOUNT_ID` and `NUXT_HUB_CLOUDFLARE_API_TOKEN` (see `.env.example`).
For Cloudflare deploys, set Supabase values as Worker secrets (they are read at runtime).

```bash
pnpm install
pnpm dev
```

Branch mapping:
- `dev` → preview backend (Worker: `tracker-app-preview`)
- `main` → production backend (Worker: `tracker-app`)

## Commands

- `pnpm dev` — local dev server with HMR (fastest for UI work).
- `pnpm lint` — correctness-first lint (no formatting wars).
- `pnpm typecheck` — TypeScript typecheck (strict, tuned for low churn).
- `pnpm gate` — `lint` → `typecheck` → `build` (what CI should run).
- `pnpm preview` — temporary remote Cloudflare dev session (preview bindings).
- `pnpm deploy:staging` — deploy the preview Worker (updates preview backend).
- `pnpm deploy:prod` — deploy the production Worker (updates prod backend).
