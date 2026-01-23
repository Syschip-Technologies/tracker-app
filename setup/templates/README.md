# Templates (copy/paste kit)

These files are intended to be **copied into a new Nuxt 4 repo**. They are “almost done” and only require you to fill in project-specific values.

## How to copy

From your repo root, copy templates into the same paths (examples):

- `setup/templates/nuxt.config.ts.example` → `nuxt.config.ts`
- `setup/templates/.env.example` → `.env`
- `setup/templates/server/middleware/00.cloudflare-env.ts` → `server/middleware/00.cloudflare-env.ts`
- `setup/templates/app/plugins/supabase-session.client.ts` → `app/plugins/supabase-session.client.ts`
- `setup/templates/server/api/_supabase/session.post.ts` → `server/api/_supabase/session.post.ts`
- (Optional) D1 over HTTP for Node local dev:
  - `setup/templates/server/database/client.ts` → `server/database/client.ts`

Optional auth UI:

- `setup/templates/app/pages/login.vue` → `app/pages/login.vue`
- `setup/templates/app/pages/confirm.vue` → `app/pages/confirm.vue`

Package scripts:

- `setup/templates/package.scripts.md` → copy the `scripts` block into your generated `package.json`

## Values you must fill

- Supabase:
  - `SUPABASE_URL`
  - `SUPABASE_KEY` (anon/public key)
- Cloudflare bindings (in `wrangler.jsonc` / `wrangler.staging.jsonc`):
  - D1 database id
  - KV namespace ids
  - R2 bucket name

## Notes

- The Cloudflare env mapping middleware exists because some code paths read configuration from `process.env.*` at runtime.
- If Workers Builds shows warnings about missing Supabase values, set them as **build-time** variables as well as **runtime** Worker variables.

See also:
- `setup/guides/cloudflare-workers-builds.md`
- `setup/guides/supabase-auth.md`
