@AGENTS.override.md

## Claude

* Read large files with the Read tool's `offset`/`limit`, not `cat`.
* End-of-turn summaries: moderate length — outcome first, key changes/decisions grouped in a few short bullets, then anything unverified or needing the user. No exhaustive file-by-file detail.

### Provider tools

* Provider MCPs (local scope): `supabase-dev` (read-only, scoped to the dev/preview project), `cloudflare-builds`, `cloudflare-observability`, `sentry` (org/project-scoped), `posthog`. Use them to read live state; Cloudflare changes still go through `wrangler` and the project scripts.
* Never make a provider write (project creation, auth settings, deletes, secret changes) without the user's explicit approval for that step, and read the current state first.

### conPACT policy

* Do not autonomously call conPACT queue_compaction at task/feature/phase closure.
* Only call queue_compaction when the user explicitly asks for a compaction.