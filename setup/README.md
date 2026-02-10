# Setup (Nuxt 4 → Supabase Auth → Cloudflare Workers + NuxtHub)

Goal: starting from a fresh **Nuxt 4 init**, end with a deployed app using:
- Nuxt 4 + Nuxt UI
- Supabase Auth (`@nuxtjs/supabase`)
- NuxtHub runtime (`@nuxthub/core`) backed by Cloudflare D1/KV/R2/Cache
- Cloudflare Workers Builds CI/CD (dev → preview, main → prod)

This folder is a **copy/paste setup kit**. You typically copy `setup/` into your new repo, then follow the steps below.

## Prereqs (one-time)

- Node.js + `pnpm`
- A Cloudflare account + `wrangler` access
- A Supabase project (URL + anon key)

## Start from scratch (recommended: empty repo → deployed)

1) Create a Nuxt 4 app

```bash
pnpm dlx nuxi@latest init tracker-app
cd tracker-app
```

2) Copy this repo’s `setup/` folder into your new repo root (same path: `./setup`).

3) Install required modules

```bash
pnpm add @nuxt/ui @nuxt/fonts @nuxtjs/supabase @nuxthub/core @nuxtjs/color-mode drizzle-orm zod unstorage aws4fetch
pnpm add -D @cloudflare/workers-types wrangler drizzle-kit eslint @nuxt/eslint @nuxt/eslint-config
```

4) Copy templates into place (keep the same paths)

Follow: `setup/templates/README.md`

Minimum set to copy:
- `setup/templates/nuxt.config.ts.example` → `nuxt.config.ts`
- `setup/templates/server/middleware/00.cloudflare-env.ts` → `server/middleware/00.cloudflare-env.ts`
- `setup/templates/app/plugins/supabase-session.client.ts` → `app/plugins/supabase-session.client.ts`
- `setup/templates/server/api/_supabase/session.post.ts` → `server/api/_supabase/session.post.ts`
- `setup/templates/.env.example` → `.env`

5) Add Wrangler configs

- `setup/wrangler.jsonc.example` → `wrangler.jsonc` (prod)
- `setup/wrangler.staging.jsonc.example` → `wrangler.staging.jsonc` (preview)
- Fill Worker names + D1/KV/R2/Cache bindings (ids/names)

6) Create or reuse Cloudflare resources + set up Workers Builds CI/CD

Follow: `setup/guides/cloudflare-workers-builds.md`

7) Configure Supabase Auth

Follow: `setup/guides/supabase-auth.md`

8) Add package scripts

- Copy the `scripts` block from: `setup/templates/package.scripts.md` into your `package.json`.

9) Run local dev

```bash
pnpm dev
```

Done when:
- `/login` loads locally and you can sign in
- `dev` branch deploys preview Worker
- `main` branch deploys prod Worker

## Quick start (existing repo)

1) Install deps: `pnpm install`
2) Create `.env` from `.env.example` (set `SUPABASE_URL`, `SUPABASE_KEY`)
3) Run dev: `pnpm dev`

## Agent workflow (optional)

If you’re using the worktree-slot agent workflow from this repo, start at:
- `setup/guides/agent-commands.md`

## Infra drift checks (recommended)

This repo keeps two Wrangler configs:
- `wrangler.jsonc` → prod Worker (main branch)
- `wrangler.staging.jsonc` → preview Worker (dev branch)

Verify they stay structurally aligned (ignoring env-specific IDs/names):

```bash
node tools/check-wrangler-alignment.mjs
```

Before release, also compare `dev` vs `main`:

```bash
node tools/check-wrangler-alignment.mjs --compare-branches dev main
```

**DoD (green):** prints `OK:` and exits `0`.
