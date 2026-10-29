# Observability (Sentry)

## Runtime events
- Set `NUXT_PUBLIC_SENTRY_DSN` in Worker vars for each environment (`wrangler.staging.jsonc` for preview, `wrangler.jsonc` for production).
- Keep `NUXT_PUBLIC_APP_ENV` as `preview`/`production` so Sentry environments stay separate.
- Browser events go through the same-origin tunnel `/api/bridge/envelope`; events are scrubbed by `lib/observability/sentry-scrub.ts` before sending.

## Build-time source maps
- Set `SENTRY_AUTH_TOKEN` (secret), `SENTRY_ORG` and `SENTRY_PROJECT` in the build/deploy environment.
- On Cloudflare Workers Builds, `SENTRY_RELEASE` can usually stay unset (the app uses `WORKERS_CI_COMMIT_SHA`); set it only to override. `SENTRY_DIST` is optional (default: short commit SHA).
- Source maps are generated only outside local dev and uploaded only when the upload variables are present, and client maps also need `NUXT_ENABLE_SENTRY_CLIENT_SOURCEMAPS=1`.
- To stay under Cloudflare build memory limits, only browser source maps are uploaded; server stack traces use the built worker output.

## Recommended alerts (Sentry dashboard)
- `production`: new unhandled issue; spike in issue count over 5–10 minutes.
- `preview`: any new issue (early warning before production).
