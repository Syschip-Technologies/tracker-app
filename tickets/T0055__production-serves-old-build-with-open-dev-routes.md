# Ticket T0055 — Production serves an old build with open developer routes

Type: api
Created: 2026-11-14 18:40

## Status

_As of 2026-11-14._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 1). Severity: critical, and it applies today, before any launch.**

`https://allmydays.co` still serves a build from late 2025 (page title "Tracker App"). Two of its developer routes answer anyone without sign-in. The same build's source contains a route that drops and recreates every table, with no guard. The reviewer did not call that route, so its presence on production is inferred from the source, not executed.

The current code is safe: on `https://preview.allmydays.co` every developer route returns 404.

**BLOCKED:** every step changes a provider setting or a production deployment, so each needs the owner's approval.

**Decisions needed (owner):**
1. Approve a Cloudflare rule that blocks `/api/dev/*` on the production hostnames now.
2. Say whether the old production database is disposable (K2). If not, take a backup before anything else.

## User Summary

- Anyone on the internet can probably wipe the production database with one request, and can read its table layout.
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
- **The destructive route:** `git show fa39a8a92:server/api/dev/schema-reset.post.ts` is the only version of that file before 2026-07-06. It is `defineEventHandler(async () => { … for (const statement of dropStatements) await db.prepare(statement).run(); … })` with no sign-in and no environment check. It was added in the same commit as `schema-status`, which answers on production today.
- **Not verified:** that `POST /api/dev/schema-reset` exists on production. Checking would destroy the data. The owner can settle it without risk by reading the deployed Worker's code in the Cloudflare dashboard.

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

1. **Owner, now (reversible):** Cloudflare dashboard → the `allmydays.co` zone → Security → WAF → Custom rules → block when `http.request.uri.path` starts with `/api/dev/`. This covers hostnames on the zone only.
2. **Owner:** find the old deployment (Workers & Pages). Disable its `*.workers.dev` or `*.pages.dev` address, which the zone rule does not cover. After the K2 decision, delete it or replace it with the current release.
3. **Worker:** record the hostname list and the `curl` results here.
4. **Worker:** in `docs/releasing.md`, add to the smoke step: "`/api/dev/whoami` returns 404 on every production hostname". No code change.

### Proposed fix, alternatives and size

- **Fix:** steps 1–4. No product code changes.
- **Rejected — wait for the production release:** the release date depends on billing and store work, and the exposure exists now.
- **Rejected — test the reset route:** destroys data.
- **Size:** 30 minutes of owner time plus a one-line doc change.
- **Order:** first. Nothing else depends on it.
