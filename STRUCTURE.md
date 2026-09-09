# All My Days — Codebase Map

Use this as a navigation index, not as policy or a complete file inventory.
Read it once when starting an unfamiliar session or crossing feature boundaries.
Confirm paths and callers with scoped `rg` before editing.
Update it only when architectural ownership, routing, or persistence boundaries change.

## Runtime boundaries

- Nuxt application code: `app/`
- Shared framework-independent domain rules and schemas: `lib/domain/`
- HTTP handlers: `server/api/`
- Database schema, client, migrations, and repositories: `server/db/`
- Native Capacitor projects and configuration: `android/`, `ios/`, `capacitor.config.ts`
- Authenticated routes are nested under `/app`; `app/pages/app.vue` owns their auth and warmup middleware.
- Web and mobile normally share route pages and data flows. `useMobileShellRuntime()` selects mobile composition where UX differs.

## App shell and Home

- Home route and feature orchestration: `app/pages/app/index.vue`
- Web shell: `app/components/app/AppHeader.vue`, `app/components/app/SidebarShell.vue`
- Mobile shell/navigation: `app/components/mobile/MobileAppShell.vue`, `MobileBottomTabs.vue`
- Home data boundary: `app/composables/useHomePageData.ts`, `useHomeData.ts`
- Home API and queries: `server/api/home/index.get.ts`, `server/db/repositories/home.ts`
- Home/resurfacing contracts: `lib/domain/home.ts`, `lib/domain/homeHabits.ts`

## Journal

- Route and orchestration: `app/pages/app/journal.vue`
- Web day/editor owners: `app/components/journal/JournalCard.vue`, `JournalModal.vue`
- Mobile owners: `app/components/mobile/journal/MobileJournalView.vue`, `MobileJournalEntryModal.vue`; session-only browsing position: `app/composables/useMobileJournalBrowseScope.ts`; local month disclosure state: `useMobileJournalMonthDisclosure.ts`
- Client data/cache: `app/composables/useDiaryData.ts`; search: `useJournalSearch.ts`
- Shared journal rules: `lib/domain/journal.ts`, `lib/domain/appData.ts`
- Day and media APIs: `server/api/day/`; search and metadata: `server/api/search/journal.get.ts`, `server/api/journal/`
- Persistence owner: `server/db/repositories/appData.ts`

## Habits

- Route and orchestration: `app/pages/app/habits.vue`
- Web editors: `app/components/habits/AddHabitModal.vue`, `HabitDayModal.vue`, `HabitChartModal.vue`
- Mobile owners: `app/components/mobile/habits/MobileHabitsView.vue`, `MobileHabitDetail.vue`, `MobileHabitCreateFlow.vue`
- Client collections/entries: `app/composables/useHabitsApi.ts`, `useHabitEntries.ts`
- Detail/chart cache: `app/composables/useHabitChartCache.ts`
- Shared definitions and calculations: `lib/domain/habits.ts`, `habitProgress.ts`, `habitChart.ts`, `habitConfigHistory.ts`
- APIs: `server/api/habits/`; persistence: `server/db/repositories/habits.ts`

## My Story

- Route and orchestration: `app/pages/app/story.vue`
- Web owners: `app/components/story/StoryCanvas.vue`, `StoryRightPanel.vue`
- Guided setup UI/recording: `app/components/story/setup/`, `app/composables/useStoryLifeSetup.ts`, `useLifeSetupRecorder.ts`
- Client data boundary: `app/composables/useStoryPageData.ts`, `useStoryData.ts`
- Shared rules/layout: `lib/domain/story.ts`, `storyDates.ts`, `storyIngestion.ts`, `storyPhaseRules.ts`, `storySpineLayout.ts`
- APIs: `server/api/story/`; persistence: `server/db/repositories/story.ts`, `storyIngestion.ts`; extraction: `server/utils/storyExtraction.ts`

## Settings and preferences

- Settings routes: `app/pages/app/settings/index.vue`, `app/pages/app/settings/[section].vue`
- Preference state and synchronization: `app/composables/useUserPreferences.ts`, `useSettingsPersistence.ts`
- Shared preference schema: `lib/domain/userPreferences.ts`
- API: `server/api/preferences/`; persistence: `server/db/repositories/userPreferences.ts`

## Account data ownership

- Canonical export contract: `lib/domain/accountExport.ts`; ZIP STORE/ZIP64 primitives: `lib/archive/zipStore.ts`
- Export/deletion persistence: `server/db/repositories/accountExports.ts`, `accountLifecycle.ts`; durable workers: `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts`
- Authenticated account-data APIs: `server/api/account/exports/`, `server/api/account/deletion/`; restricted recovery: `server/api/internal/account-data/`
- Private archive storage boundary: `server/utils/accountArchiveStorage.ts`; settings owner: `app/components/account/AccountDataCard.vue`, `app/composables/useAccountData.ts`
- Storage write admission and unresolved producer obligations: `server/utils/accountStorageProducers.ts`; shared by archive and media uploads, reconciled before account deletion completes.
- Checked ownership contract, export format and operations: `docs/account-data-ownership.json`, `docs/account-data-ownership.md`, `docs/account-export-v1.md`, `docs/account-data-operations.md`

## Auth, API access, and media

- Public auth routes: `app/pages/login.vue`, `confirm.vue`, `forgot-password.vue`, `update-password.vue`
- Auth orchestration: `app/composables/useAuthBootstrap.ts`, `useAuthFlow.ts`; server authorization: `server/utils/auth.ts`
- All app API requests, including native origin/auth handling: `app/composables/useAppApi.ts`
- Multipart upload client: `app/composables/useAppMultipartUpload.ts`
- Media APIs: `server/api/media/`; blob/session lifecycle: `server/utils/blobMedia.ts`, `mediaUploadSession.ts`
- Media persistence: `server/db/repositories/media.ts`

## Persistence foundations

- Authoritative Drizzle schema: `server/db/schema.ts`
- Database binding/client: `server/db/client.ts`
- Migrations: `server/db/migrations/`
- Repository methods own database access; API handlers own HTTP validation, authorization, and response contracts.
- Cross-feature snapshot import/export: `server/api/app-data/`, `server/db/repositories/appData.ts`
