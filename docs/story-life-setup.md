# Story Life Setup (guided AI extraction)

Purpose: enable, configure and evaluate guided Life Setup. Owners: `lib/domain/storyIngestionConfig.ts` (enablement), `server/utils/storyExtraction.ts`, `server/db/repositories/storyIngestion.ts`.

Disabled by default. It runs only when all hold: server-only `NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY` is set, `NUXT_STORY_LIFE_SETUP_ENABLED=true`, and, on preview and production, `NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED=true`. Setting the attestation certifies the rollout checklist: a dedicated paid Google project with billing alerts, audience/terms compliance, and optional request logging/data sharing disabled. Review and discard of existing drafts remain available while extraction is disabled.

- Model: pinned to the `gemini-3.8-flash` baseline with structured output and low thinking. Quotas and byte limits are centralized code defaults.
- Native audio capture uses `@capgo/capacitor-audio-recorder`; run `npx cap sync` after installing dependencies, before building iOS or Android.

## Verification
- Offline, ticket-scoped: `pnpm -s test:life-setup`.
- Paid model qualification is separate and opt-in: see `node scripts/eval-life-setup-models.mjs --help`. Never pass credentials as command-line arguments.
- The evaluator prints a private temporary report directory with `report.md` and `report.json`, saved after every case. Reports include the exact request/schema, provider response, normalized draft, expectations and failure reasons; headers and API keys are excluded. Copy reports you want to keep before temp cleanup.
- Run all 12 cases with `--run-paid-eval --max-spend=0.75` (optionally `--thinking-level=medium`). Recheck a saved result without charges using `--replay-report=/path/to/report.json`.
- Scores count unmatched expectations and forbidden phrases; this is not a full hallucination audit, and the fixed corpus does not certify audio/device behavior or unseen histories.
