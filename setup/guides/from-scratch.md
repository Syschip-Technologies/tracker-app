# From scratch: “empty repo” → deployed app

This is the minimal, repeatable path to recreate the target stack:

- Nuxt 4 + Nuxt UI
- NuxtHub runtime (D1/KV/R2)
- Supabase Auth
- Cloudflare Workers Builds CI/CD (dev → preview, main → prod)

## 1) Create a Nuxt 4 app

```bash
pnpm dlx nuxi@latest init tracker-app
cd tracker-app
```

## 2) Install modules

```bash
pnpm add @nuxt/ui @nuxt/fonts @nuxtjs/supabase @nuxthub/core @nuxtjs/color-mode drizzle-orm zod unstorage aws4fetch
pnpm add -D @cloudflare/workers-types
pnpm add -D wrangler drizzle-kit eslint @nuxt/eslint @nuxt/eslint-config
```

## 3) Configure Nuxt

Copy:

- `setup/templates/nuxt.config.ts.example` → `nuxt.config.ts`

Then adjust as needed (fonts/UI/etc).

## 4) Add Supabase cookie sync

Copy:

- `setup/templates/app/plugins/supabase-session.client.ts` → `app/plugins/supabase-session.client.ts`
- `setup/templates/server/api/_supabase/session.post.ts` → `server/api/_supabase/session.post.ts`

## 5) Add Cloudflare resources

Follow: `setup/guides/cloudflare-workers-builds.md` → “Create or reuse resources”.

## 6) Add Wrangler config

Copy templates:

- `setup/wrangler.jsonc.example` → `wrangler.jsonc`
- `setup/wrangler.staging.jsonc.example` → `wrangler.staging.jsonc`

Fill in your Worker/resource identifiers.

## 7) Add package scripts

Copy `setup/templates/package.scripts.md` into your generated `package.json` (scripts section), then ensure you have `wrangler` installed as a dev dependency.

If doing it manually, add scripts like:

- `preview`: `pnpm build && npx wrangler dev --remote --config wrangler.staging.jsonc`
- `deploy:staging`: `pnpm build && npx wrangler deploy --config wrangler.staging.jsonc`
- `deploy:prod`: `pnpm build && npx wrangler deploy --config wrangler.jsonc`

## 8) Configure Workers Builds CI/CD

Create two projects (dev/main) and set env vars as described in `setup/guides/cloudflare-workers-builds.md`.

Done when:
- `dev` auto-deploys preview
- `main` auto-deploys prod
