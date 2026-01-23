# Setup (Copy/Paste Kit + CI/CD)

If you’re starting a new Nuxt 4 app and want the same infra as Tracker App (NuxtHub v0.10 + Cloudflare Workers + Supabase auth), start here.

## Quick start (existing repo)

1) **Wrangler configs**
- Copy `setup/wrangler.jsonc.example` → `wrangler.jsonc` (prod)
- Copy `setup/wrangler.staging.jsonc.example` → `wrangler.staging.jsonc` (preview)
- Fill: Worker names + D1/KV/CACHE IDs + R2 bucket names

2) **Nuxt config + auth glue**
- Copy `setup/templates/nuxt.config.ts.example` → `nuxt.config.ts`
- Copy Supabase cookie sync templates (see `setup/templates/README.md`)

3) **Cloudflare resources + Workers Builds**
- Follow `setup/guides/cloudflare-workers-builds.md`

4) **Supabase auth**
- Follow `setup/guides/supabase-auth.md`

## Start from scratch (empty repo)

Follow `setup/guides/from-scratch.md`.

## “Almost done” templates

Start at `setup/templates/README.md`.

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
