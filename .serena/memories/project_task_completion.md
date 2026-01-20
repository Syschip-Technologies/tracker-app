# Tracker App – What To Do When a Task Is Completed

1. Ensure the implementation follows project conventions:
   - Use Nuxt 4 + Nuxt UI idioms (auto-imported components, composables).
   - Keep styling changes within tokens (`app/assets/css/main.css`), `app.config.ts` UI config, or per-component `ui`/`class` props.
   - Prefer small, focused composables and components.
2. Verify behavior:
   - Manually reason through affected views (Journal, Habits, AppHeader, Sidebar) to ensure UX matches requirements.
   - Inspect `dev_logs.log` after edits to catch Vue/Nuxt runtime warnings or errors and iterate until resolved.
3. Do **not** run `pnpm dev` (already running externally), and do not run linting from the agent.
4. Once satisfied and logs are clean, create an atomic commit using:
   - `./agent-commit.sh "<concise summary that covers all changes>"`.
5. Communicate clearly in the final message what was changed (by file/concern) and suggest any follow-up checks the user can perform manually in the running app.
