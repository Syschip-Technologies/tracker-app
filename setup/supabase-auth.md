# Supabase Auth (Nuxt 4)

This repo uses `@nuxtjs/supabase` with SSR cookies and a `/confirm` callback page.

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

This app triggers OAuth from `app/pages/login.vue` and expects `/confirm` to finalize the session.

## 4) SSR cookie sync (how this repo works)

The important pieces:

- Client plugin syncs auth session → server cookies:
  - `app/plugins/supabase-session.client.ts`
- Server endpoint stores/clears cookies:
  - `server/api/_supabase/session.post.ts`

Done when:
- Logging in sets cookies for the app origin
- Server routes that require auth stop returning 401 for logged-in users

## 5) Common “it works locally but not on Cloudflare” fix

Make sure Cloudflare Workers has these set as **runtime** variables/secrets:

- `SUPABASE_URL`
- `SUPABASE_KEY`

And if builds show warnings, also set them as **build-time** variables for Workers Builds.

