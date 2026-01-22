# Setup / Spin-up (Tracker App)

This folder is a **copy/paste setup kit**: you can drop `setup/` into a new repo and follow these steps to get a working Nuxt 4 + Supabase Auth + Cloudflare (D1/KV/R2) app quickly.

## What the target stack is

- **Frontend/app:** Nuxt 4 + Nuxt UI
- **Auth:** Supabase Auth (`@nuxtjs/supabase`)
- **Backend storage:** NuxtHub runtime (`@nuxthub/core`) backed by Cloudflare **D1 + KV + R2 + Cache**
- **Deploy:** Cloudflare Workers Builds + `wrangler.jsonc`

## Fastest path (new repo)

1) Create a Nuxt 4 app

```bash
pnpm dlx nuxi@latest init tracker-app
cd tracker-app
```

2) Copy this `setup/` folder into the repo root.

3) Copy template files into place

Copy these files (keeping the same paths):

- Required (Cloudflare + Supabase runtime wiring)
  - `setup/templates/nuxt.config.ts.example` → `nuxt.config.ts`
  - `setup/templates/server/middleware/00.cloudflare-env.ts` → `server/middleware/00.cloudflare-env.ts`
  - `setup/templates/app/plugins/supabase-session.client.ts` → `app/plugins/supabase-session.client.ts`
  - `setup/templates/server/api/_supabase/session.post.ts` → `server/api/_supabase/session.post.ts`
  - `setup/templates/.env.example` → `.env`
- Optional (minimal auth UI)
  - `setup/templates/app/pages/login.vue` → `app/pages/login.vue`
  - `setup/templates/app/pages/confirm.vue` → `app/pages/confirm.vue`

4) Install deps (see `setup/from-scratch.md` for the exact list)

5) Configure Supabase + Cloudflare

- Supabase setup: `setup/supabase-auth.md`
- Cloudflare resources + CI/CD: `setup/cloudflare.md`

Done when:
- Local dev works (`pnpm dev`, open `/login`)
- Preview deploy works (dev branch → `tracker-app-preview`)
- Prod deploy works (main branch → `tracker-app`)

## Quick start (existing repo)

1) Install deps

```bash
pnpm install
```

2) Create `.env` from `setup/templates/.env.example`

- Required:
  - `SUPABASE_URL`
  - `SUPABASE_KEY` (Supabase **anon** key)
- For local dev against remote Cloudflare (Option A):
  - `NUXT_HUB_CLOUDFLARE_ACCOUNT_ID`
  - `NUXT_HUB_CLOUDFLARE_API_TOKEN` (keep this local-only; never commit)

3) Run dev server

```bash
pnpm dev
```

Done when:
- `http://localhost:3000/login` loads
- You can sign in / start demo without 500s

## The 4 most important commands

- `pnpm dev` — local app dev server (HMR).
- `pnpm preview` — run the app using the **preview Cloudflare backend** (remote `wrangler dev`).
- `pnpm deploy:staging` — build + deploy **preview** Worker (`wrangler.staging.jsonc`).
- `pnpm deploy:prod` — build + deploy **production** Worker (`wrangler.jsonc`).

## Agent workflow (worktree slots + gates)

These commands support parallel agent work using git worktrees (“slots”) under `./_wt/`.

Instantiation
- `./scripts/agent init` — create/update slots `./_wt/w1..w5` + shared ops dirs `./_wt/_ops/...`.
- `./scripts/agent status` — show slot→branch mapping.


Planner
- `./scripts/agent plan ui "Title"` — open the Planner (reserves a ticket id; ticket is written only after you confirm).

Worker
- `./scripts/agent start-worker T0005 [w1..w5]` — open a new terminal titled `{slot}-{ticket}` and launch the Worker for that ticket.
- `./scripts/agent resume w1` — reopen the Worker in the same slot.

Merge
- `./scripts/agent sync w1` — merge latest `dev` into the slot (run before opening a PR).

Agent Commands
- `pnpm -s gate` — definition-of-done gate (must exit `0`; typecheck may be “allowed to fail” temporarily, build must pass).
- `pnpm -s gate:ui T0005` — UI gate helpers (Playwright tests are **off by default**; run with `RUN_PW_TESTS=1 pnpm -s gate:ui T0005` only when asked).
- `pnpm -s pw-auth` — save Playwright `storageState` for authenticated routes (used by UI gates / Playwright MCP flows).

## Template file inventory

Everything you need to copy into a new repo lives under `setup/templates/`:

- `setup/templates/nuxt.config.ts.example` — Nuxt config (modules + Cloudflare preset + NuxtHub + Supabase)
- `setup/templates/server/middleware/00.cloudflare-env.ts` — Cloudflare runtime env → `process.env`
- `setup/templates/app/plugins/supabase-session.client.ts` — client session sync → server cookies
- `setup/templates/server/api/_supabase/session.post.ts` — cookie set/clear endpoint
- `setup/templates/.env.example` — local env template
- `setup/templates/app/pages/login.vue` + `setup/templates/app/pages/confirm.vue` — minimal auth UI (optional)

## Cloudflare deploy & CI/CD (high level)

We deploy **two Workers**:

- **Prod:** Worker `tracker-app` (branch `main`)
- **Preview:** Worker `tracker-app-preview` (branch `dev`)

Follow: `setup/cloudflare.md`

## Supabase Auth setup

Follow: `setup/supabase-auth.md`

## Starting from an empty repo

Follow: `setup/from-scratch.md`
