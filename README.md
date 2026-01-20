# Tracker App 

A fast, joyful daily tracker to log mood, check off habits, and jot a one‑liner in under 20 seconds. Built with Nuxt 4, Nuxt UI, and NuxtHub (SQLite + Drizzle) for secure sync and simple deploys.

## Features

- Journal: per‑day color (green/yellow/red/neutral), quick one‑liner, optional long entry
- Habits: mark completions per day (foundation in place; UI iterating)
- Views: calendar, month‑flow, and week‑flow modes with month/year picker
- Preferences: theme (system/light/dark), fonts, neutral palette, sidebar pinning
- Sync: SQLite (Cloudflare D1 via NuxtHub) with user‑scoped data isolation
- Resilient UX: optimistic updates, local caching with TTL, autosave indicator
- Auth: Supabase email/password + OAuth (PKCE), server‑side session cookies

## Tech Stack

- Nuxt 4 + Nitro (`server/`) and the `app/` directory layout
- Nuxt UI 4 for components and styling tokens
- NuxtHub: D1 (SQLite), KV, Blob, Cache; Cloudflare Module preset
- Drizzle ORM + Drizzle Kit for schema and migrations 
- Supabase Auth (cookies on server, PKCE in client)
- Tailwind v4 and design tokens in CSS variables

## Quick Start

Prerequisites
- Node 18+ and pnpm (see `package.json` → `packageManager`)
- A Supabase project (URL + Anon key)
- A Cloudflare account with access to D1 + KV + R2 (for NuxtHub storage)

Setup
1) Copy `.env` and set secrets (do not commit secrets):
   - `SUPABASE_URL`
   - `SUPABASE_KEY` (Anon)
2) Install deps: `pnpm install`
3) Run dev server: `pnpm dev` (Nuxt + HMR)

Build & Deploy
- Build: `pnpm build`
- Remote preview (dev backend / staging worker): `pnpm preview`
- Deploy (prod): `pnpm deploy:prod`
- Deploy (staging): `pnpm deploy:staging`

Branch mapping (recommended)
- `dev` branch → staging Worker (`tracker-app-staging`) bound to preview resources
- `main` branch → production Worker (`tracker-app`) bound to prod resources

## Scripts

- `pnpm dev` — run dev server
- `pnpm build` — production build
- `pnpm preview` — remote Cloudflare Worker preview (wrangler, staging config)
- `pnpm deploy:prod` — deploy production Worker (wrangler)
- `pnpm deploy:staging` — deploy staging Worker (wrangler)
- `pnpm lint` — ESLint
- `pnpm typecheck` — Vue/TS type check

## Developer Utilities

- SQL helper (dev only; requires `pnpm dev` running):
  - `SQL_HELPER_URL=http://localhost:3000 node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json`

## Project Structure

- `app/` — Nuxt 4 app directory
  - `pages/` — landing, auth, and app routes (e.g., `app/pages/app/journal.vue`)
  - `components/` — UI (App header/sidebar, Journal/Habits components)
  - `layouts/` — `default` (app shell), `landing` (marketing)
  - `assets/css/main.css` — tokens and global utilities
  - `composables/` — data (journal, prefs), UI state, auth helpers
- `server/` — Nitro API, DB client and repos
  - `api/` — REST endpoints (see below)
  - `database/` — Drizzle schema, migrations, repositories
- `lib/` — domain models and validation (Zod)
- `public/` — static assets
- `nuxt.config.ts` — modules, fonts, color‑mode, NuxtHub, nitro preset

## API Endpoints (server)

- `GET /api/app-data` — current user’s journal + habits snapshot
- `PUT /api/app-data` — replace snapshot (developer tool)
- `PUT /api/day/:date` — upsert a single day (optimistic UI target)
- `GET /api/preferences` — user preferences
- `PUT /api/preferences` — upsert preferences
- Images (NuxtHub Blob):
  - `POST /api/images/upload`
  - `GET /api/images` (list)
  - `GET /images/*` (serve)
  - `DELETE /api/images/:pathname`

Developer utilities
- `GET /api/dev/schema-status` — check D1 tables vs expected
- `POST /api/dev/schema-reset` — recreate minimal tables (use with care)
- `GET /api/dev/whoami` — current auth info

## Data Model (simplified)

-- Day: `{ date, text, journalEntry?, color, completedHabits[], createdAt, updatedAt }`
- Habit: `{ id, title, startDate, completedAt?, description?, createdAt, updatedAt }`
- Preferences: theme, fonts, neutral palette, journal layout, sidebar, month scope

See `lib/domain/appData.ts` and `lib/domain/userPreferences.ts` for Zod schemas.

## Styling

- Tokens: `app/assets/css/main.css` in the `@theme` block and CSS variables
- Global UI tweaks: `app/app.config.ts` under the `ui` key
- Prefer Nuxt UI props/slots over ad‑hoc CSS; keep CSS minimal and scoped

## Environment

Create `.env` with:
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_KEY` — Supabase anon key (used client + server)

Notes
- Auth uses server cookies (`/api/_supabase/session`) to persist tokens
- Nitro preset is `cloudflare-module` (Cloudflare Workers target)

## Roadmap

- Habits manager UI (streaks, creation, editing)
- Export/backup UX
- Mobile builds via Capacitor (SPA/SSG) using shared codebase

## License

Proprietary — internal work in progress. Do not distribute.
