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
- Authenticated routes are nested under `/app`; `app/pages/app.vue` owns their auth middleware. Route data loads on demand through each feature's cache/composable; link prefetching must not fetch unrelated private API data.
- Web and mobile normally share route pages and data flows. `useMobileShellRuntime()` selects mobile composition where UX differs.

## App shell and Home

- Home route and feature orchestration: `app/pages/app/index.vue`
- Web shell: `app/components/app/AppHeader.vue`, `app/components/app/SidebarShell.vue`
- Mobile shell/navigation: `app/components/mobile/MobileAppShell.vue`, `MobileBottomTabs.vue`
- Home data boundary: `app/composables/useHomePageData.ts`, `useHomeData.ts`
- Home API and queries: `server/api/home/index.get.ts`, `server/db/repositories/home.ts`
- Home/resurfacing contracts: `lib/domain/home.ts`, `lib/domain/homeHabits.ts`; daily dismissals and permanent source exclusions are owned by `server/db/repositories/home.ts` and `server/api/home/resurfacing/`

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
- Mobile owners: `app/components/mobile/story/MobileStoryView.vue`, `MobileStoryTimeline.vue`, `MobileStoryDetail.vue`, `MobileStoryEditor.vue`, `MobileStoryLifeArc.vue`
- Shared state/media operations: `app/composables/useStoryData.ts`, `useStoryMediaUpload.ts`
- Guided setup UI/recording: `app/components/story/setup/`, `app/composables/useStoryLifeSetup.ts`, `useLifeSetupRecorder.ts`
- Client data boundary: `app/composables/useStoryPageData.ts`, `useStoryData.ts`
- Shared rules/layout: `lib/domain/story.ts`, `storyDates.ts`, `storyIngestion.ts`, `storyPhaseRules.ts`, `storySpineLayout.ts`, `storyMobileTimeline.ts`, `storyLifeArc.ts`
- APIs: `server/api/story/`; persistence: `server/db/repositories/story.ts`, `storyIngestion.ts`; extraction: `server/utils/storyExtraction.ts`

## Settings and preferences

- Mobile-only settings routes: `app/pages/app/settings/index.vue`, `app/pages/app/settings/[section].vue`, and `app/pages/app/settings/journal/status/[id].vue`; `app/middleware/mobile-only.ts` keeps them out of the web runtime while allowing the development mobile-shell preview.
- Web settings surface: `app/components/app/OptionsModal.vue`
- Shared section navigation/order, labels, icons, and mobile route aliases: `app/utils/optionsModal.ts`; shared option sets: `app/utils/settingsOptions.ts`. Mobile Account retains `/app/settings/profile`; Notifications uses `/app/settings/notifications`. Both platforms place account-data actions in Account and analytics consent in Privacy.
- Preference state and synchronization: `app/composables/useUserPreferences.ts`, `useSettingsPersistence.ts`
- Shared preference schema: `lib/domain/userPreferences.ts`
- API: `server/api/preferences/`; persistence: `server/db/repositories/userPreferences.ts`

## Notifications and retention

- Shared policy/contracts: `lib/domain/reminders.ts`, `lib/domain/habitReminders.ts` (explicit schedule eligibility), `lib/domain/retention.ts`
- Unified notification settings: `app/components/reminders/RemindersSettingsCard.vue`, `app/composables/useReminders.ts`; schedule/account persistence: `server/db/repositories/reminders.ts`
- Web/mobile habit wizard reminder drafts and partial-save recovery: `app/composables/useHabitReminderEditor.ts`, `app/components/reminders/HabitReminderControl.vue`; use the same schedule records, outside historical habit configurations. Wizards/settings share `HabitReminderModeControl.vue` (weekday due filter), `ReminderTimeInput.vue` and `ReminderMobileDeliveryNotice.vue`.
- Cloudflare evaluation, atomic dispatch, and FCM boundary: `server/utils/reminderScheduler.ts`, `server/db/repositories/reminderDelivery.ts`, `server/utils/fcm.ts`
- Optional notification-photo capability and revocable private stream: `server/utils/reminderMediaPreview.ts`, `server/api/notifications/preview/[token].get.ts`; iOS display owner: `ios/App/NotificationService/`, embedded by `App.xcodeproj`. Installed-binary capability is reported by the Android and iOS NativeConfig bridges; it defaults to text-only until qualified.
- Native registration, validated tap/receipt routing, and auth continuation: `app/composables/useNativeCapabilities.ts`, `app/plugins/capacitor-native.client.ts`, `server/api/native/push-token.post.ts`, `server/api/notifications/`
- Operational activity/attribution/exposure state and the durable post-commit activity-intent queue: `server/db/repositories/retentionActivity.ts`, `server/api/retention/`; lifecycle processing/cleanup runs from `server/plugins/scheduled-work.ts`
- Analytics definitions and operations: `lib/domain/analytics.ts`, `docs/notification-retention-analytics.md`, `docs/notification-retention-runbook.md`

## Privacy analytics and observability

- Optional analytics consent and client initialization: `app/composables/useAnalyticsConsent.ts`, `useAnalyticsAcquisition.ts`, `useAnalytics.ts`, `app/plugins/analytics.client.ts`, `app/utils/analyticsClientControl.ts`; shared controls: `app/components/analytics/`
- Closed event/transport contracts: `lib/domain/analytics.ts`, `lib/domain/analyticsTransport.ts`; consent and activation persistence: `server/db/repositories/analyticsConsent.ts`, `analyticsMeasurement.ts`; authenticated measurement handshake: `server/api/analytics/`
- Durable optional-event outbox and delivery: `server/db/repositories/billingAnalytics.ts`, `server/utils/billingAnalyticsDelivery.ts`; strict Sentry collection boundary: `lib/observability/sentry-scrub.ts`, `server/api/bridge/envelope.post.ts`
- API error response boundary: `server/error.ts` (generic opaque-ID responses for unexpected failures; safe handled domain errors retain their status contract)
- Burst-abuse owner and deployment bindings: `server/utils/burstRateLimit.ts`, `wrangler.jsonc`, `wrangler.staging.jsonc`; cookie/public mutation-origin policy: `server/utils/mutationOrigin.ts`, `server/middleware/02.public-mutation-origin.ts`
- Review, deployment/privacy operations, and report definitions: `docs/production-security-review.md`, `docs/production-security-operations.md`, `docs/lean-analytics.md`

## Account data ownership

- Canonical export contract: `lib/domain/accountExport.ts`; ZIP STORE/ZIP64 primitives: `lib/archive/zipStore.ts`
- Export/deletion persistence: `server/db/repositories/accountExports.ts`, `accountLifecycle.ts`; durable workers: `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts`
- Authenticated account-data APIs: `server/api/account/exports/`, `server/api/account/deletion/`; restricted recovery: `server/api/internal/account-data/`
- Private archive storage boundary: `server/utils/accountArchiveStorage.ts`; settings modal and launch state: `app/components/account/AccountDataModal.vue`, `app/composables/useAccountDataModal.ts`; account-data client lifecycle: `app/composables/useAccountData.ts`
- Storage write admission and unresolved producer obligations: `server/utils/accountStorageProducers.ts`; shared by archive and media uploads, reconciled before account deletion completes.
- Checked ownership contract, export formats and operations: `docs/account-data-ownership.json`, `docs/account-data-ownership.md`, `docs/account-export-v1.md` through `docs/account-export-v8.md`, `docs/account-data-operations.md`

## Billing and plan limits

- Shared plan, usage, and error contracts: `lib/domain/billing.ts`, `lib/domain/billingErrors.ts`; authoritative status and mutation admission: `server/utils/entitlements.ts`
- Client billing state and provider operations: `app/composables/useBilling.ts`; contextual admission/continuation owner: `app/composables/useBillingPaywall.ts`
- Shared contextual limit and subscription surfaces: `app/components/billing/LimitReachedModal.vue`, `PaywallModal.vue`; authenticated overlay composition: `app/pages/app.vue`

## Auth, API access, and media

- Public auth routes: `app/pages/login.vue`, `confirm.vue`, `forgot-password.vue`, `update-password.vue`
- Auth orchestration: `app/composables/useAuthBootstrap.ts`, `useAuthFlow.ts`; server authorization: `server/utils/auth.ts`
- All app API requests, including native origin/auth handling: `app/composables/useAppApi.ts`
- Multipart upload client: `app/composables/useAppMultipartUpload.ts`
- Media APIs: `server/api/media/`; blob/session lifecycle: `server/utils/blobMedia.ts`, `mediaUploadSession.ts`
- Video UI loads its browser runtime on demand through `app/components/ui/AppVideoPlayer.vue` and `app/utils/videoPlayerRuntime.client.ts`.
- Media persistence: `server/db/repositories/media.ts`
- Private streamed reads: `server/utils/privateMediaResponse.ts`; foreground-only QR polling: `app/composables/useForegroundPolling.ts`; unattached-upload expiry and cleanup: `server/db/repositories/usage.ts`, `server/utils/mediaCleanup.ts` and the ledger triggers in `0042_scheduled_work_indexes.sql`.

## Scheduled work and resource budgets

- Cron registration: `server/plugins/scheduled-work.ts`; cheap due-work admission: `server/db/repositories/scheduledWork.ts`; bounded dispatch/failure isolation: `server/utils/scheduledWork.ts`. Domain repositories remain authoritative for claims and retries.
- Runtime budgets, rollout and capacity guidance: `docs/cloudflare-resource-strategy.md`.

## Persistence foundations

- Authoritative Drizzle schema: `server/db/schema.ts`
- Database binding/client: `server/db/client.ts`
- Migrations: `server/db/migrations/`
- Repository methods own database access; API handlers own HTTP validation, authorization, and response contracts.
- Cross-feature snapshot import/export: `server/api/app-data/`, `server/db/repositories/appData.ts`

## Release operations

- Reusable release policy: `docs/release-standard.md`; project execution and production setup: `docs/releasing.md`
- Dev/static and full build gates: `scripts/gate`; release checks, candidate evidence, and environment-specific builds/deploys: `scripts/release.mjs`, `scripts/lib/release.mjs`
- Bundled mobile build/sync inputs: `scripts/mobile.mjs`, `scripts/lib/mobile.mjs`; shared native version: `release/mobile.json`. Native auth storage is configured before the Supabase client by `app/plugins/native-auth-storage.client.ts`, with legacy-session migration in `app/utils/nativeAuthStorage.ts`.
- Main PR checks: `.github/workflows/release.yml`; remote protection policy: `release/main-protection.json`; each release's qualification record: `release/qualification.json` (generated during qualification)
- Deployment configuration: `wrangler.jsonc` (production), `wrangler.staging.jsonc` (preview); domain migration/recovery runbooks remain authoritative
