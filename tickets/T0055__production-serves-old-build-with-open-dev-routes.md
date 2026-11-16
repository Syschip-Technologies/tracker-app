# Ticket T0055 — Production serves an old build with open developer routes

Type: api
Created: 2026-11-14 18:40

## Status

_As of 2026-11-16._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 1). Severity: confirmed exposure today; potentially critical. Astra reviewed it on 2026-11-16 and agrees containment comes first.**

`https://allmydays.co` serves an old build, most likely from between October 2025 and January 2026 (page title "Tracker App"). Two of its developer routes answer anyone without sign-in.

The source of that period also has an unguarded route that drops every table. Whether the deployed build really contains it is **suspected, not confirmed**: nobody has read the deployed code, and the route must never be called to find out.

The current code is safe: on `https://preview.allmydays.co` every developer route returns 404.

**BLOCKED:** every step changes a provider setting or a production deployment, so each needs the owner's approval.

**Decisions needed (owner):**
1. Add a Cloudflare rule that blocks `/api/dev/*` now. It is reversible and does not wait for anything else.
2. Afterwards, say whether the old production database is disposable (K2). If not, back it up before replacing or deleting anything.

## User Summary

- Anyone on the internet can read the production table layout today. The live site may also accept a request that wipes its database (suspected, not confirmed).
- After this ticket, developer routes return 404 on every hostname that serves the app, and each release checks it.

## Worker Instructions

### Scope

- In:
  - Block the developer routes on the live old deployment.
  - Find every hostname that serves any deployment of the app, old or new.
  - Add a post-deploy check to the release steps.
- Out:
  - The production release itself (T0035, T0047).
  - Changing how the current code gates developer routes; it works (see Evidence).
  - Calling `POST /api/dev/schema-reset` or any other write route on production to "prove" it. Never do this.

### Decisions and dependencies

- Open: is the data in the old production D1 needed? — owner — step 1 order. If yes, export it first (`docs/backup-recovery.md`).
- Open: keep the old site online behind the block, or take it offline until the release? — owner — step 2.
- Prerequisite: Cloudflare dashboard access — owner — the worker cannot do steps 1–3 alone.
- Related: K2 and T0035 A2 (fresh production D1, old target preserved). A preserved old database stays wipeable for as long as the old Worker can reach it.

### Owners and contracts

- `server/utils/devApi.ts` `assertDevApiRoute`: 404 unless `NODE_ENV === 'development'`. Added 2026-07-06 (commit `360d533bf`). Unchanged by this ticket.
- `wrangler.jsonc`: the production Worker and its routes.
- `docs/releasing.md` (around line 108, the smoke step): gains the check in step 4.

### Evidence

All commands are read-only and were run on 2026-11-14.

| Check | Result |
| --- | --- |
| `curl -s https://allmydays.co/api/dev/whoami` | 200 `{"ok":true,"user":null}` |
| `curl -s https://allmydays.co/api/dev/schema-status` | 200, JSON listing production tables and columns |
| `curl -s https://allmydays.co/ \| grep -o '<title>[^<]*</title>'` | `<title>Tracker App</title>` (renamed 2026-07-01, commit `999fb34a6`); response header `x-powered-by: Nuxt` |
| `curl -s -X POST https://allmydays.co/api/dev/sql -H 'content-type: application/json' --data '{}'` | 404 "Page not found" — the route does not exist in that build (it was added 2026-01-05, `8b66e3b20`) |
| `curl -s https://preview.allmydays.co/api/dev/whoami` | 404 (current code) |

- **Build age:** `whoami` was added 2025-10-15 (`123356c15`) and `sql` on 2026-01-05, so production runs a build from between those dates.
- **The destructive route:** both versions of `server/api/dev/schema-reset.post.ts` before the guard (2026-07-06) run every drop statement with no sign-in and no environment check:
  - `fa39a8a92`, 2025-10-06: `defineEventHandler(async () => { … for (const statement of dropStatements) await db.prepare(statement).run(); … })`.
  - `17ce2b596`, 2026-01-21.
  The build window above contains only the first. It was added in the same commit as `schema-status`, which answers on production today.
- **Not verified:** the exact build, and whether `POST /api/dev/schema-reset` exists on production. Never call it to find out. The owner can settle it without risk by reading the deployed Worker's code and bindings in the Cloudflare dashboard.

### Acceptance criteria

- [ ] A1: `GET /api/dev/whoami` and `GET /api/dev/schema-status` return 403 or 404 on `allmydays.co`, `www.allmydays.co` and every other hostname that serves any deployment of the app.
- [ ] A2: The owner has listed every Worker and Pages project bound to the production D1, R2 and KV, with its hostnames. Each is either on the current code or cannot be reached.
- [ ] A3: The release steps contain the developer-route check, and it ran on the first production release.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | The two `curl` commands above against each hostname from A2; expect 403 or 404 | Pending |
| A2 | Cloudflare dashboard: Workers & Pages list, each project's Domains & Routes and bindings; record the list in this ticket | Pending |
| A3 | `docs/releasing.md` diff, and the recorded result in the release ticket | Pending |

### Development plan

1. **Owner, now (reversible):** Cloudflare dashboard → the `allmydays.co` zone → Security → WAF → Custom rules → block when `http.request.uri.path` starts with `/api/dev/`. This covers hostnames on the zone only. It does not wait for the backup decision.
2. **Owner:** find the old deployment (Workers & Pages).
   - Disable the addresses the zone rule does not cover: `*.workers.dev`, `*.pages.dev` and version preview URLs.
   - After the K2 decision, back up the database if it is kept, then replace the deployment with the current release or delete it.
3. **Worker:** make the address settings part of the deployment config, so the next deploy cannot turn them back on. Set `workers_dev: false` and `preview_urls: false` in `wrangler.jsonc` and `wrangler.staging.jsonc`, unless the owner uses one of them on purpose.
4. **Worker:** record the hostname list and the `curl` results here.
5. **Worker:** in `docs/releasing.md`, add to the smoke step: "`/api/dev/whoami` returns 404 on every production hostname".

### Proposed fix, alternatives and size

- **Fix:** steps 1–5. The only file changes are two Wrangler settings and one doc line.
- **Rejected — wait for the production release:** the release date depends on billing and store work, and the exposure exists now.
- **Rejected — test the reset route:** destroys data.
- **Size:** 30 minutes of owner time plus a one-line doc change.
- **Order:** first. Nothing else depends on it.
