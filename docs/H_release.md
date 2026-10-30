# H: Releasing

Purpose: what only a human does in a production release. Owners: `scripts/release.mjs`, `wrangler.jsonc`. Full sequence: [releasing.md](releasing.md).

- Say "release this" to start; agents run checks and qualification, never skip blockers.
- When asked, pause pushes to `dev` while the candidate is frozen.
- Approve each production migration and provider change before it happens.
- Deploy only from one place (the Cloudflare build or `pnpm deploy:prod`), never both.
- After deploy, watch errors for 10-15 minutes; stop and roll back on new failures.
- Before the first public launch: security and privacy audit, secret scan, and a restore rehearsal.
