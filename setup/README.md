# Setup (Nuxt 4 + Supabase Auth + Cloudflare Workers + NuxtHub)

Goal: from a fresh **Nuxt 4 init**, end with:
- Nuxt 4 + Nuxt UI
- Supabase Auth (`@nuxtjs/supabase`)
- NuxtHub runtime (`@nuxthub/core`) backed by Cloudflare D1/KV/R2/Cache
- Cloudflare Workers Builds CI/CD:
  - `dev` → preview Worker `tracker-app-preview`
  - `main` → prod Worker `tracker-app`

This folder is a **copy/paste kit**. Copy `setup/` into your new repo, then follow the steps below in order.

## Prereqs (one-time)
- Node.js + `pnpm`
- Cloudflare account + `wrangler` access
- Supabase project (URL + anon/public key)

## New repo: Nuxt init → working dev+prod (chronological)

### 1) Create the Nuxt app
```bash
pnpm dlx nuxi@latest init tracker-app
cd tracker-app
```

### 2) Copy `setup/` into the new repo
- Copy this repo’s `setup/` folder into your new repo root (same path: `./setup`).

### 3) Install deps
```bash
pnpm add @nuxt/ui @nuxt/fonts @nuxtjs/supabase @nuxthub/core @nuxtjs/color-mode drizzle-orm zod unstorage aws4fetch
pnpm add -D @cloudflare/workers-types wrangler drizzle-kit eslint @nuxt/eslint-config
```

### 4) Copy templates into place
Follow: `setup/templates/README.md`

Minimum set:
- `setup/templates/nuxt.config.ts.example` → `nuxt.config.ts`
- `setup/templates/server/middleware/00.cloudflare-env.ts` → `server/middleware/00.cloudflare-env.ts`
- `setup/templates/app/plugins/supabase-session.client.ts` → `app/plugins/supabase-session.client.ts`
- `setup/templates/server/api/_supabase/session.post.ts` → `server/api/_supabase/session.post.ts`
- `setup/templates/.env.example` → `.env`

### 5) Create Cloudflare resources + Wrangler configs
Follow: `setup/guides/cloudflare-workers-builds.md` (Sections 1–2)

### 6) Configure Supabase Auth
Follow: `setup/guides/supabase-auth.md`

### 7) Add package scripts (optional but recommended)
- Copy the `scripts` block from `setup/templates/package.scripts.md` into your `package.json`.

### 7.1) Add quality gates (recommended)
Follow: `setup/guides/quality-gates.md`

Minimum set to copy into your repo root:
- `eslint.config.mjs`
- `tsconfig.json` (or at least the `vueCompilerOptions.globalTypesPath` snippet)
- `scripts/gate`
- `scripts/lint`

**DoD (green):** `pnpm -s gate` exits `0`.

### 8) Configure Workers Builds CI/CD (preview + prod)
Follow: `setup/guides/cloudflare-workers-builds.md` (Sections 3–4)

### 9) Run locally
```bash
pnpm dev
```

Done when:
- `/login` loads locally and you can sign in
- Pushing to `dev` updates preview Worker
- Pushing to `main` updates prod Worker

## Existing repo: quick start
1) `pnpm install`
2) `.env` from `.env.example` (at least `SUPABASE_URL`, `SUPABASE_KEY`)
3) `pnpm dev`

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
