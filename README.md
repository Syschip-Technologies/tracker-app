# Tracker App

A fast daily tracker built with Nuxt 4 + Nuxt UI, backed by NuxtHub storage on Cloudflare (D1/KV/R2) and Supabase Auth.

## Setup

Prereqs: Node + pnpm, a Supabase project (`SUPABASE_URL`, `SUPABASE_KEY`).
For remote dev storage, set `NUXT_HUB_PROJECT_URL` to the staging/preview Worker URL.

```bash
pnpm install
pnpm dev
```

Branch mapping:
- `dev` → staging backend (preview resources)
- `main` → production backend (prod resources)

## Commands

- `pnpm dev` — local dev server with HMR (fastest for UI work).
- `pnpm preview` — temporary remote Cloudflare dev session (staging bindings).
- `pnpm deploy:staging` — deploy the staging Worker (updates staging backend).
- `pnpm deploy:prod` — deploy the production Worker (updates prod backend).

Notes:
- Do not commit `.env` secrets.
