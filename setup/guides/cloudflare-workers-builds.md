# Cloudflare (D1/KV/R2) + Workers Builds

This setup is designed to run on Cloudflare Workers with Nuxt/Nitro preset `cloudflare-module`, using NuxtHub’s bindings:

- `DB` (D1)
- `KV` (KV namespace)
- `CACHE` (KV namespace)
- `BLOB` (R2 bucket)

If you want a smaller footprint (e.g., D1 only), you must:
- Disable unused Hub features in `nuxt.config.ts` (`hub: { kv/blob/cache: false }`)
- Remove the corresponding bindings from the wrangler config

## 1) Create or reuse resources

Recommended: **reuse existing resources** if you’re migrating an existing app, so you keep data.

```bash
npx wrangler d1 list
npx wrangler kv namespace list
npx wrangler r2 bucket list
```

Record the IDs/names for **both environments**:

- Prod resources used by Worker `tracker-app`
- Preview resources used by Worker `tracker-app-preview`

## 2) Wrangler configs (repo)

Use **two wrangler config files**:

- `wrangler.jsonc` → prod Worker `tracker-app`
- `wrangler.staging.jsonc` → preview Worker `tracker-app-preview`

If you are bootstrapping a new repo, start from:

- `setup/wrangler.jsonc.example`
- `setup/wrangler.staging.jsonc.example`

If you also want a ready `package.json` scripts snippet for wrangler, see:
- `setup/templates/package.scripts.md`

Then copy them into the project root as `wrangler.jsonc` / `wrangler.staging.jsonc` and fill in:
- Worker name
- D1 database id
- KV namespace ids
- R2 bucket name

Done when:
- `wrangler.jsonc` and `wrangler.staging.jsonc` are **committed**
- Each file binds **its own** resources (no prod/preview sharing)

## 3) Workers Builds (CI/CD)

Create **two Workers Builds projects** in Cloudflare dashboard (Workers & Pages → Workers → Builds):

### 3.1 Preview (dev branch)

- Branch: `dev`
- Build command: `pnpm install --frozen-lockfile && pnpm build`
- Deploy command: `npx wrangler deploy --config wrangler.staging.jsonc`

### 3.2 Production (main branch)

- Branch: `main`
- Build command: `pnpm install --frozen-lockfile && pnpm build`
- Deploy command: `npx wrangler deploy --config wrangler.jsonc`

Done when:
- Pushing to `dev` updates `tracker-app-preview`
- Pushing to `main` updates `tracker-app`

## 4) Environment variables & secrets (IMPORTANT)

Workers Builds has **two different places** to set variables:

1) **Build variables & secrets** (build-time only)
2) **Runtime variables & secrets** (Worker Settings → Variables & Secrets)

This app needs Supabase values at **runtime**, and some build tooling warns if they are missing at **build time**.

Set these in **both** places (for both preview + prod Workers Builds):

- `SUPABASE_URL`
- `SUPABASE_KEY` (anon key)

Optional:
- `NUXT_HUB_CLOUDFLARE_ACCOUNT_ID` (only needed for Node local dev against remote D1/KV)
- `NUXT_HUB_CLOUDFLARE_API_TOKEN` (same; keep local-only)
- `NUXT_HUB_R2_ACCESS_KEY_ID` / `NUXT_HUB_R2_SECRET_ACCESS_KEY` (only needed for Node local dev against remote R2)

Done when:
- Workers logs do **not** show: “Missing supabase url / publishable key”

Note:
- At runtime on Cloudflare, map Cloudflare env → `process.env` (template provided in `setup/templates/server/middleware/00.cloudflare-env.ts`).

## 5) Local dev against preview resources (remote-only)

Two reasonable options:

### Option A (fast iteration / HMR): `pnpm dev` (Node)

- Local dev runs on Node and talks to preview Cloudflare resources using:
  - D1 HTTP API (raw endpoint)
  - KV HTTP driver (`cloudflare-kv-http`)
  - R2 via S3-compatible driver (requires access keys)

DoD:
- App loads in local dev and reads/writes data in the *preview* resources (not local).

### Option B (closest-to-production runtime): `wrangler dev --remote`

This runs a remote Cloudflare worker locally (no Node HTTP drivers).

- Build: `pnpm build`
- Run: `XDG_CONFIG_HOME=$PWD/.xdg-config HOME=$PWD/.home npx wrangler dev --remote --config wrangler.staging.jsonc`

DoD:
- Worker boots locally and reads/writes data in the *preview* resources.

## 6) Quick D1 sanity checks (optional)

You can run ad-hoc SQL via Wrangler:

```bash
npx wrangler d1 execute <database_name_or_id> --command "select name from sqlite_master where type='table'" --json
```

Done when:
- The command prints tables for your current environment (preview/prod depending on what the server is using).

## 7) Local Wrangler auth (only for local `preview` / manual deploy)

Local commands use:
- `XDG_CONFIG_HOME=$PWD/.xdg-config`
- `HOME=$PWD/.home`

This keeps wrangler auth inside the repo folder (avoids writing to your real home directory).
