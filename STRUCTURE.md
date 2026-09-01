# All My Days — Project Map (read once)

This is a **small, high‑leverage map** of where things live. Read it **once at the start of a new slot session** (or when you feel lost). Don’t reread every turn.

## Agent workflow (where to look first)

- Rules + working method: `AGENTS.md`
- Ticket requirements: `tickets/T####__*.md`
- Slot-specific runtime + end-process checklist (auto-generated when a slot is assigned a ticket): `_ops/codex-home/<wN>/AGENTS.override.md` (refresh via `./scripts/agent init` or `./scripts/agent start <wN> <T####>`)
- Dev logs:
  - Integration checkout dev server: `_ops/dev_logs/root.log`
  - Slot dev servers (written by `./scripts/agent dev <wN>`): `_ops/dev_logs/<wN>.log`
- Screenshot outputs:
  - Ticket/slot Playwright artifacts: `_ops/artifacts/<wN>/pw-cli/<T####>/`
  - Root-session screenshot archive: `LLM/screenshots/agent-runs/root-dev/`

## Views (routes → entry files → key components)

### Auth / public
- `/login` → `app/pages/login.vue`
  - Demo flow: `POST /api/demo/start` sets cookies; `/api/demo/session` introspects demo session.
- `/confirm` → `app/pages/confirm.vue` (email verification / callback)

### App shell
- `/app` layout shell → `app/pages/app.vue`
  - Header: `app/components/app/AppHeader.vue`
  - Sidebar: `app/components/app/SidebarShell.vue`
  - Options: `app/components/app/OptionsModal.vue`

### Journal
- `/app/journal` → `app/pages/app/journal.vue`
  - Day card: `app/components/journal/JournalCard.vue`
  - Day modal: `app/components/journal/JournalModal.vue`
  - Search: `app/components/journal/JournalSearchModal.vue`
  - Layout renderers:
    - Month flow: `app/components/journal/MonthFlowRows.vue`
    - Week flow: `app/components/journal/WeekFlowRow.vue`
    - Month accordion header: `app/components/journal/MonthAccordionHeader.vue`

### Habits
- `/app/habits` → `app/pages/app/habits.vue`
  - Add/edit habit: `app/components/habits/AddHabitModal.vue`
  - Manage habits: `app/components/habits/HabitsManagerModal.vue`
  - Day edit: `app/components/habits/HabitDayModal.vue`
  - Charts: `app/components/habits/HabitChartModal.vue`
  - Delete confirm: `app/components/habits/DeleteHabitConfirmModal.vue`

### My Story
- `/app/story` → `app/pages/app/story.vue`
  - Canvas: `app/components/story/StoryCanvas.vue`
  - Right panel: `app/components/story/StoryRightPanel.vue`
  - Modals: `app/components/story/{PhaseModal,EventModal,PlanModal}.vue`

## Preferences / UI state (client)

- User preferences store: `app/composables/useUserPreferences.ts`
  - Most UI toggles (theme, journal layout, habits tile style, etc.) flow through here.
- “Sticky” UI state typically uses `useState('<namespace>.<key>')`:
  - My Story panel open/width: `useState('story.rightPanelOpen')`, `useState('story.rightPanelWidthPx')`
  - Journal edit input: `useState('journal.editDayInput')`

## Server API (feature → endpoints)

- Journal/day data
  - `PUT /api/day/[date]` → `server/api/day/[date].put.ts`
  - Search → `server/api/search/journal.get.ts`
- Habits
  - List/create → `server/api/habits/index.{get,post}.ts`
  - Update/delete → `server/api/habits/[id]/index.{get,put,delete}.ts`
  - Entries → `server/api/habits/[id]/entries/*` + `server/api/habits/entries.post.ts`
  - Order → `server/api/habits/order.put.ts`
  - Chart metadata → `server/api/habits/[id]/chart-meta.get.ts`
- My Story
  - Load → `server/api/story/index.get.ts`
  - Create/update → `server/api/story/*/*`
- Preferences
  - `GET/PUT /api/preferences` → `server/api/preferences/index.{get,put}.ts`
- Debug/dev
  - Current user/session → `GET /api/dev/whoami` → `server/api/dev/whoami.get.ts`
  - SQL execution (dev) → `POST /api/dev/sql` → `server/api/dev/sql.post.ts`

## Database (schema + repositories)

- Drizzle schema: `server/db/schema.ts`
- DB client: `server/db/client.ts`
- Repositories:
  - Habits: `server/db/repositories/habits.ts`
  - My Story: `server/db/repositories/story.ts`
  - Preferences: `server/db/repositories/userPreferences.ts`
- Migrations: `server/db/migrations/*.sql`

## Domain logic (rules live here)

- Habit definitions/types: `lib/domain/habits.ts`
- Habit progress + streak computations: `lib/domain/habitProgress.ts`
- Date/time formatting helpers: `lib/domain/timeDisplay.ts`, `app/utils/dates.ts`
- Demo session cookies + seeding: `server/utils/demo.ts`, `lib/constants/demo.ts`

## Common UI utilities

- Date picker popover: `app/components/ui/DatePopoverPicker.vue`
- “Widest trigger” select sizing: `app/components/ui/SelectWidestTrigger.vue`, `app/composables/useSelectWidestTrigger.ts`

## Tooling (agent workflow)

- Slot workflow: `scripts/agent` (init/plan/start/resume/sync/status)
- Worker instruction sources: ticket file + `_ops/codex-home/<wN>/AGENTS.override.md`
- Gates:
  - `pnpm -s gate` → `scripts/gate` (lint + typecheck + build)
  - Optional quick UI check: `pnpm -s gate T#### --ui-check --base-url http://127.0.0.1:31XX` → `tools/ui-check.mjs`
- Playwright CLI auth/session helpers:
  - Per-slot persistent profiles: `_ops/auth/pw-cli-profile/w1..w5` (root profile: `_ops/auth/pw-cli-profile/root`)
  - Parallel authenticated windows are profile-isolated; log in once per target with `./scripts/agent pw-login <root|wN>`
  - Auth/profile repair helper: `./scripts/agent pw-reset <root|wN>`
  - Headed slot launcher: `./scripts/agent pw-open <root|wN>`
  - Short session wrapper: `./scripts/agent pw <root|wN> <playwright-cli command...>`

## Styling rules (high-level)

- Shared design language and implementation ownership: `DESIGN.md`.
- Web-specific composition and canonical references: `DESIGN_WEB.md`.
- Capacitor/mobile behavior and canonical references: `DESIGN_MOBILE.md`.
- Exact tokens remain in `app/assets/css/main.css`; global Nuxt UI defaults remain in `app/app.config.ts`.
