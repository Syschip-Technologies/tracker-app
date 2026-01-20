# Setup / Spin-up (Tracker App)

This folder is a **quick, human-readable setup guide** for future-you: the shortest path from “fresh machine / fresh repo” → a working Nuxt 4 + Supabase Auth + Cloudflare (D1/KV/R2) deployment.

## What this repo runs on

- **Frontend/app:** Nuxt 4 + Nuxt UI
- **Auth:** Supabase Auth (`@nuxtjs/supabase`)
- **Backend storage:** NuxtHub runtime (`@nuxthub/core`) backed by Cloudflare **D1 + KV + R2 + Cache**
- **Deploy:** Cloudflare Workers Builds + `wrangler.jsonc`

## Quick start (existing repo, local dev)

1) Install deps

```bash
pnpm install
```

2) Create `.env` from `.env.example`

- Required:
  - `SUPABASE_URL`
  - `SUPABASE_KEY` (Supabase **anon** key)
- Optional (local dev uses preview backend by default):
  - `NUXT_HUB_PROJECT_URL` (preview Worker URL)

Note:
- Local dev defaults `NUXT_HUB_PROJECT_URL` to the preview Worker URL in `nuxt.config.ts`. To override, set `NUXT_HUB_PROJECT_URL` in `.env`.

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

## Cloudflare deploy & CI/CD (high level)

We deploy **two Workers**:

- **Prod:** Worker `tracker-app` (branch `main`)
- **Preview:** Worker `tracker-app-preview` (branch `dev`)

Follow: `setup/cloudflare.md`

## Supabase Auth setup

Follow: `setup/supabase-auth.md`

## Starting from an empty repo

Follow: `setup/from-scratch.md`
