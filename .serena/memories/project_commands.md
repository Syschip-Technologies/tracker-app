# Tracker App – Useful Commands

- Dev server: `pnpm dev` (Nuxt dev with HMR). **Agent note:** do not run this inside the agent; the user already has it running.
- Build: `pnpm build` (Nuxt build).
- Preview via Nuxthub: `pnpm preview` (runs `npx nuxthub preview`).
- Deploy: `pnpm deploy` (runs `npx nuxthub deploy`).
- Lint: `pnpm lint` (runs ESLint) – handled outside the agent per AGENTS instructions.
- Typecheck: `pnpm typecheck` (Nuxt typecheck / vue-tsc).
- Atomic agent commits: `./agent-commit.sh "<concise summary>"` – must be run at the end of a task to commit all changes.
- Dev logs: `dev_logs.log` in repo root captures `pnpm dev` output; always inspect this at the end of a turn to identify runtime errors/warnings.
