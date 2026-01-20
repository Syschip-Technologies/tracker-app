# Supabase Auth (Nuxt 4)

This setup uses `@nuxtjs/supabase` with SSR cookies and a `/confirm` callback page.

## 1) Create a Supabase project

In Supabase dashboard:

- Create a project
- Copy:
  - Project URL → `SUPABASE_URL`
  - Anon/public key → `SUPABASE_KEY`

## 2) Configure redirect URLs

Supabase → Auth → URL Configuration:

- Site URL:
  - Local: `http://localhost:3000`
  - Preview/prod: your deployed worker URLs (or custom domains)
- Additional Redirect URLs:
  - `http://localhost:3000/confirm`
  - `https://<preview-domain>/confirm`
  - `https://<prod-domain>/confirm`

## 3) Enable Google OAuth (optional)

Supabase → Auth → Providers → Google:

- Enable Google
- Add a redirect URL that lands in `/confirm`

If you copy the optional auth UI templates, OAuth is initiated from `app/pages/login.vue` and `/confirm` finalizes the session.

## 4) SSR cookie sync (recommended)

The important pieces:

- Client plugin syncs auth session → server cookies (template provided):
  - `setup/templates/app/plugins/supabase-session.client.ts`
- Server endpoint stores/clears cookies (template provided):
  - `setup/templates/server/api/_supabase/session.post.ts`

Done when:
- Logging in sets cookies for the app origin
- Server routes that require auth stop returning 401 for logged-in users

## 5) Common “it works locally but not on Cloudflare” fix

Make sure Cloudflare Workers has these set as **runtime** variables/secrets:

- `SUPABASE_URL`
- `SUPABASE_KEY`

And if builds show warnings, also set them as **build-time** variables for Workers Builds.

If you’re using the Cloudflare env mapping middleware template:
- `setup/templates/server/middleware/00.cloudflare-env.ts`
…it will copy runtime values from `event.context.cloudflare.env` into `process.env` on each request.
