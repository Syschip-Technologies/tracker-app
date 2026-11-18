# Ticket T0055 — Production serves an old build with open developer routes

Type: api
Created: 2026-11-14 18:40

## Status

_As of 2026-11-18._ **Done.** Developer routes answer 403 on every hostname that serves the app, checked 2026-11-18:
- The owner's zone WAF rule covers `allmydays.co`, `preview.allmydays.co` and `www.allmydays.co`; www redirects to the apex, which answers 403.
- `workers.dev` and version preview addresses are off for both Workers (error 1042).
- Both Wrangler configs keep them off on every deploy (commit 9eba95cfc).

The old production build stays online behind the block until the release.

**Moved to the production release:** the release smoke in `docs/releasing.md` step 10 checks the developer routes and that no other deployment is bound to production D1, R2 or KV ([T0035](../T0035__launch-readiness-and-production-release.md)). The old production D1, R2 and KV are disposable (owner, 2026-11-16 and 2026-11-18).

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

- Settled (owner, 2026-11-16): the old production D1 is disposable test data. No backup before replacing the deployment.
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

- [x] A1: `GET /api/dev/whoami` and `GET /api/dev/schema-status` return 403 or 404 on `allmydays.co`, `www.allmydays.co` and every other hostname that serves any deployment of the app.
- [x] A2: The owner has listed every Worker and Pages project bound to the production D1, R2 and KV, with its hostnames. Each is either on the current code or cannot be reached.
- [x] A3: The release steps contain the developer-route check. Running it belongs to the production release (owner, 2026-11-18).

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | The two `curl` commands above against each hostname from A2; expect 403 or 404 | Passed 2026-11-18: `whoami` and `schema-status` answer 403 on `allmydays.co` and `preview.allmydays.co`; `www.allmydays.co` answers 301 to the apex, then 403. `tracker-app.rohitsathish.workers.dev`, `tracker-app-preview.rohitsathish.workers.dev` and the current version preview addresses answer error 1042 (not reachable on workers.dev) |
| A2 | Cloudflare dashboard: Workers & Pages list, each project's Domains & Routes and bindings; record the list in this ticket | Passed 2026-11-18 (`wrangler` read-only; owner turned off the workers.dev and preview addresses). No Pages projects. Workers: `tracker-app` (production; serves `allmydays.co`, `www` redirects; version `eddd5a00`, deployed 2026-10-30 from `main`'s old code; D1 `tracker-app` 2607bf3f, R2 `tracker-app`, KV 2a8e6d08 and 0542395) and `tracker-app-preview` (`preview.allmydays.co`; D1 `tracker-app-preview`, R2 `tracker-app-preview`, its own KV). `syschip-website` is unrelated. R2 `allmydays-production` exists, unbound. Each deployment is reachable only behind the WAF block |
| A3 | `docs/releasing.md` diff | Passed 2026-11-16: `docs/releasing.md` step 10; the run is part of the production release (T0035) |

### Development plan

1. **Owner, now (reversible):** Cloudflare dashboard → the `allmydays.co` zone → Security → WAF → Custom rules → block when `http.request.uri.path` starts with `/api/dev/`. This covers hostnames on the zone only. It does not wait for the backup decision.
2. **Owner:** find the old deployment (Workers & Pages).
   - Disable the addresses the zone rule does not cover: `*.workers.dev`, `*.pages.dev` and version preview URLs.
   - Then replace the deployment with the current release on a fresh database, or delete it. The old database is disposable (owner, 2026-11-16).
3. **Worker:** make the address settings part of the deployment config, so the next deploy cannot turn them back on. Set `workers_dev: false` and `preview_urls: false` in `wrangler.jsonc` and `wrangler.staging.jsonc`, unless the owner uses one of them on purpose.
4. **Worker:** record the hostname list and the `curl` results here.
5. **Worker:** in `docs/releasing.md`, add to the smoke step: "`/api/dev/whoami` returns 404 on every production hostname".

### Proposed fix, alternatives and size

- **Fix:** steps 1–5. The only file changes are two Wrangler settings and one doc line.
- **Rejected — wait for the production release:** the release date depends on billing and store work, and the exposure exists now.
- **Rejected — test the reset route:** destroys data.
- **Size:** 30 minutes of owner time plus a one-line doc change.
- **Order:** first. Nothing else depends on it.

### Owner steps (done 2026-11-18, except step 5, which is part of the production release)

1. **Block the developer routes now** (reversible):
   1. Cloudflare dashboard → choose the `allmydays.co` site → Security → WAF → Custom rules → Create rule.
   2. Name: `Block /api/dev`.
   3. Field `URI Path`, operator `starts with`, value `/api/dev/`.
   4. Action: `Block`. Deploy.
   5. Check from any terminal: `curl -s -o /dev/null -w '%{http_code}\n' https://allmydays.co/api/dev/whoami`. Expect `403`. Repeat for `https://www.allmydays.co/api/dev/whoami` if that hostname exists.
2. **Find every deployment that serves the app:**
   1. Workers & Pages → for each project (for example `tracker-app`, `tracker-app-preview` and any older one), open Settings → Domains & Routes.
   2. Note each custom domain, route, `*.workers.dev` address and `*.pages.dev` address.
   3. Paste the list into this ticket under A2.
   4. For each project, also note under Bindings which D1 database, R2 bucket and KV namespace it uses.
3. **Turn off the addresses the zone rule does not cover:** on any project that is not the current release, turn off its `workers.dev` and Preview URLs toggles in the same Domains & Routes page. The current two projects pick this up from the config change on their next deploy.
4. **After the next preview deploy** (any push that lands on `dev`):
   1. Check `https://preview.allmydays.co/` still loads. The custom domain is set in the dashboard, not in the config, and Wrangler keeps it, but confirm it once.
   2. If it does not load, re-add the custom domain under Domains & Routes, or tell the agent, and the two settings can be reverted.
5. **At the production release (T0035/T0047):** deploy the current release over the old build on a fresh database (K2). Then run the smoke check from `docs/releasing.md` step 10 and record the result under A3.
