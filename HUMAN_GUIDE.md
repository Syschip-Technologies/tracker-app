# All My Days — guide for people

All My Days is a digital archive for memories, journaling and habit tracking, on the web, Android
and iOS. One codebase: Nuxt 4 + Nuxt UI, running on Cloudflare Workers, with data in Cloudflare
D1/KV/R2 (through NuxtHub) and sign-in through Supabase. The phone apps wrap the same app with Capacitor.

## How the project is organised

- **Code:** `app/` (pages and components), `server/` (API and database), `lib/` (shared rules).
  A short map is in [docs/STRUCTURE.md](docs/STRUCTURE.md).
- **Rules for AI assistants:** `AGENTS.override.md` (Claude reads it through `CLAUDE.md`). The
  design standard is [docs/DESIGN.md](docs/DESIGN.md). Each important component also starts with
  an `Invariants:` comment describing what must stay true.
- **Everything operational** (releases, security, mobile builds, account data, analytics, billing)
  is in `docs/`, listed in [docs/README.md](docs/README.md) with when to read each.
- **Tasks** are in `tickets/`. The AI tooling shared by all projects is in `~/projects/agent-kit`;
  its guide (`HUMAN_GUIDE.md` there) explains the planner, workers, slots and Astra.

## Environments

| Branch | Backend | Worker | Config |
| --- | --- | --- | --- |
| `dev` | preview | `tracker-app-preview` | `wrangler.staging.jsonc` |
| `main` | production | `tracker-app` | `wrangler.jsonc` |

Local development uses the **preview** Cloudflare resources, not local copies. Production is
released only through the release process ([docs/releasing.md](docs/releasing.md)).

## Getting started

1. Node 24 and pnpm. `pnpm install`.
2. Copy `.env.example` to `.env`. Fill in Supabase (`SUPABASE_URL`, `SUPABASE_KEY`) and the Cloudflare
   values for preview (`NUXT_HUB_CLOUDFLARE_ACCOUNT_ID`, `NUXT_HUB_CLOUDFLARE_API_TOKEN`, the R2 keys).
3. `./agent dev root` (or `pnpm dev`) and open the printed address.
4. Phones: see [docs/mobile-capacitor.md](docs/mobile-capacitor.md).

## Commands

Run these from this folder in WSL.

| Command | What it does |
| --- | --- |
| `pnpm dev` / `./agent dev <root\|w1…>` | Runs the app locally (the `./agent` form opens its own window and log). |
| `./agent mobile w5 android-live` | Runs the app on a connected Android phone with live reload. |
| `pnpm gate` (`--dev` for dev landing) | Lint and type-check, plus a build where needed; what must pass before landing. |
| `pnpm db:migrate <preview\|production>` | Shows remote database migrations; add `--apply` to run them (production also needs `--confirm-production`). |
| `pnpm deploy:staging` | Deploys the preview Worker. |
| `pnpm release:config`, `pnpm release:check` | Start of a production release (full steps in [docs/releasing.md](docs/releasing.md)). |
| `./agent commit "what changed"` | Saves work as one labelled snapshot. |
| `./agent status`, `./agent r planner`, `./agent start-worker T0042` | AI assistants: see the agent-kit guide for all commands. |
| `./agent --help` | Every assistant command this project supports. |
