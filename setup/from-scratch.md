# From scratch: “empty repo” → deployed app

This is the minimal, repeatable path to recreate the current stack:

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
pnpm add @nuxt/ui @nuxt/fonts @nuxtjs/supabase @nuxthub/core @nuxtjs/color-mode drizzle-orm zod
pnpm add -D wrangler drizzle-kit eslint @nuxt/eslint @nuxt/eslint-config
```

## 3) Configure Nuxt

In `nuxt.config.ts`, add:

- `modules`: `@nuxthub/core`, `@nuxt/ui`, `@nuxt/fonts`, `@nuxtjs/supabase`, `@nuxtjs/color-mode`
- `hub`: enable `database`, `kv`, `blob`, `cache`
- `nitro.preset`: `cloudflare-module`
- `supabase`: `redirect: false`, `useSsrCookies: true`, cookie options

Tip: Use the current repo’s `nuxt.config.ts` as a reference baseline.

## 4) Add Supabase cookie sync

Add:

- `app/plugins/supabase-session.client.ts`
- `server/api/_supabase/session.post.ts`

Use the current repo versions as your baseline (they intentionally serialize only POJO session data).

## 5) Add Cloudflare resources

Follow: `setup/cloudflare.md` → “Create or reuse resources”.

## 6) Add Wrangler config

Copy templates:

- `setup/wrangler.jsonc.example` → `wrangler.jsonc`
- `setup/wrangler.staging.jsonc.example` → `wrangler.staging.jsonc`

Fill in your Worker/resource identifiers.

## 7) Add package scripts

Add scripts similar to this repo:

- `preview`: `pnpm build && npx wrangler dev --remote --config wrangler.staging.jsonc`
- `deploy:staging`: `pnpm build && npx wrangler deploy --config wrangler.staging.jsonc`
- `deploy:prod`: `pnpm build && npx wrangler deploy --config wrangler.jsonc`

## 8) Configure Workers Builds CI/CD

Create two projects (dev/main) and set env vars as described in `setup/cloudflare.md`.

Done when:
- `dev` auto-deploys preview
- `main` auto-deploys prod

