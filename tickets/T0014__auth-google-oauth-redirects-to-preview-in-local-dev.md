# T0014 — Auth: Google OAuth popup redirects to preview instead of localhost

## Problem

When signing in with Google OAuth from local dev (`http://localhost:3101`), the OAuth popup completes but ends up redirecting to the preview deployment URL (Worker `tracker-app-preview`) instead of returning to the localhost `/confirm` callback.

User symptom: “Google auth popup redirects to tracker-app-preview URL after successful login”.

## Why this likely happens

### Most likely: Supabase “Additional Redirect URLs” does not include the current local origin/port

Supabase Auth validates the `redirect_to` URL on callback. If the callback URL is **not allowed**, Supabase commonly falls back to the project’s configured **Site URL** (which in this repo is often the preview deployment), producing exactly this behavior.

This can occur if:
- local dev port changed (e.g. from `:3000` to `:3101`), or
- user is using `127.0.0.1` vs `localhost`, or
- Supabase dashboard redirect URL list was edited during recent auth work.

### Not likely: recent code changes

Recent “Supabase plugin” refactor (`3645edeb3`) did **not** touch OAuth redirect URL construction.

The login page still builds OAuth redirect URLs using:
`const redirectTo = \`\${window.location.origin}/confirm?flow=oauth&popup=1\`;`
in `app/pages/login.vue`.

## Investigation Steps

1) Confirm what redirect URL we *asked Supabase* to use:
   - In the browser, on the local login page, place a breakpoint in `handleGoogleSignIn` and inspect `redirectTo` and `data.url`.
   - Verify that `data.url` contains a `redirect_to=` param pointing at `http://localhost:3101/confirm?...` (or `http://127.0.0.1:3101/...`).

2) If `redirect_to` is correct but Supabase still lands on preview:
   - This strongly indicates the redirect URL is **not allowed** in Supabase settings.

3) Verify Supabase dashboard settings:
   - Auth → URL Configuration:
     - **Site URL** (likely preview)
     - **Additional Redirect URLs** must include the local callback(s)

## Fix Plan

1) Update Supabase project settings (dashboard)
   - Add these to **Additional Redirect URLs** (use the exact one(s) you run locally):
     - `http://localhost:3101/confirm`
     - `http://localhost:3101/update-password`
     - `http://127.0.0.1:3101/confirm`
     - `http://127.0.0.1:3101/update-password`
   - If Supabase supports wildcard path patterns in your dashboard, prefer:
     - `http://localhost:3101/**`
     - `http://127.0.0.1:3101/**`
   - Keep preview URLs as-is; this is additive.

2) Add a short repo note (docs) so this doesn’t regress
   - Document that local OAuth requires Supabase “Additional Redirect URLs” to include the local dev origin/port.
   - Mention both `localhost` and `127.0.0.1` variants (since the app uses `window.location.origin`).

3) Optional hardening (only if needed)
   - If the team regularly uses multiple dev ports (slots), decide a policy:
     - OAuth only supported on a single “primary” local port, or
     - add multiple redirect URLs per port (Supabase dashboard), or
     - add a dev-only config to force OAuth redirects to a single known origin.
   - Note: cross-origin (different ports) won’t share cookies/localStorage, so “forcing to a different port” can break local sign-in for that instance.

## Acceptance Criteria

- From `http://localhost:3101/login`, Google sign-in popup returns to `http://localhost:3101/confirm?flow=oauth&popup=1` (not preview).
- After popup completion, the opener receives the auth completion and the local app is authenticated.
- Password reset flow (`/update-password`) also redirects back to the same local origin.

