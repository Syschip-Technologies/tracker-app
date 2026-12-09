# Codebase Orientation

Minimal map for what search alone gets wrong. For anything else use `rg`, `codebase-memory-mcp` or Serena. Update this file only when a runtime boundary or a non-obvious owner below changes.

## Boundaries

- `app/`: Nuxt client/SSR. `server/api/`: HTTP handlers (validation, auth, response contract). `server/db/repositories/`: all database access. `lib/domain/`: framework-free rules and zod schemas shared by client and server.
- Schema: `server/db/schema.ts`. Migrations: `server/db/migrations/`, applied remotely only via `pnpm db:migrate <env>` (NuxtHub `_hub_migrations` ledger; never `wrangler d1 migrations apply`).
- Authenticated routes are nested under `/app`; `app/pages/app.vue` owns auth middleware and app-wide overlays. Web and mobile (Capacitor) share pages and data; `useMobileShellRuntime()` picks mobile composition (`app/components/mobile/`).
- Behavior contracts live in `Invariants:` comments at the top of owning files; design rules in `docs/DESIGN.md`; operations in `docs/README.md`.

## Feature data chains (names do not match)

| Feature | Page | Client data | API | Repository |
| --- | --- | --- | --- | --- |
| Home | `pages/app/index.vue` | `useHomePageData`, `useHomeData` | `api/home/` | `home.ts` (Home payload + resurfacing) |
| Journal | `pages/app/journal.vue` | `useDiaryData`, `useJournalSearch` | `api/day/`, `api/app-data/`, `api/journal/`, `api/search/` | `appData.ts` |
| Habits | `pages/app/habits.vue` | `useHabitsApi`, `useHabitEntries`, `useHabitChartCache` | `api/habits/` | `habits.ts` |
| My Story | `pages/app/story.vue`; first-run Life Setup `pages/app/welcome.vue` | `useStoryPageData`, `useStoryData`, `useLifeSetupSession` → `useStoryLifeSetup` | `api/story/` | `story.ts`, `storyIngestion.ts`; AI extraction `server/utils/storyExtraction.ts` |
| Preferences | web `OptionsModal.vue`, mobile `pages/app/settings/` | `useUserPreferences` | `api/preferences/` | `userPreferences.ts` |

## Cross-cutting owners

- Identity: `server/utils/auth.ts` (`requireUserId`; bearer before cookie), mutation origin `mutationOrigin.ts`, abuse limits `burstRateLimit.ts`. Client requests (incl. native bearer/origin) go through `app/composables/useAppApi.ts`. Sign in with Apple: client `useAppleSignIn.ts`, token storage/revocation `server/utils/appleSignIn.ts` (revoked by the deletion job).
- Media: `server/utils/blobMedia.ts`, `mediaUploadSession.ts` (QR phone uploads), `privateMediaResponse.ts`; repository `media.ts`; cleanup `mediaCleanup.ts`.
- Billing and limits: server authority `server/utils/entitlements.ts`; client `useBilling.ts`, `useBillingPaywall.ts`; contracts `lib/domain/billing.ts`.
- Web billing (Razorpay): `server/utils/billing/` (pure ledger `webLedger.ts`, `webSync.ts` is the only state writer, adapter `providers/razorpay.ts`, RevenueCat External bridge); ledger repository `server/db/repositories/webBilling.ts`.
- Account data: export `server/utils/accountExportJobs.ts`, deletion `accountDeletionJobs.ts`; ownership inventory `docs/account-data-ownership.json` (test-enforced).
- Notifications: `server/utils/reminderScheduler.ts`, `server/utils/fcm.ts`, `lib/domain/reminders.ts`; native wiring `app/plugins/capacitor-native.client.ts`.
- Mobile packaging: `scripts/mobile.mjs` (bundled preview/production builds), version `release/mobile.json`; native auth storage `app/plugins/native-auth-storage.client.ts`.
- Public site (landing, pricing, legal): shell `app/layouts/landing.vue` (nav with the Compare menu from `lib/marketing/nav.ts`, compact footer); `.marketing` tokens and primitives in `app/assets/css/main.css`; legal pages through `app/components/legal/LegalDocument.vue`; comparison and guide pages (`/compare`, `/compare/*`, `/guides/*`) render the registry in `lib/marketing/` (pages, competitor fact sheet, site identity) through `app/components/marketing/MarketingArticle.vue`, which also feeds `server/routes/sitemap.xml.ts` and `llms.txt.ts`; indexability is an allowlist in `nuxt.config.ts` route rules; checkout currency for pricing `useVisitorCurrency` ↔ `webCurrencyForCountry`. Promises users rely on: `docs/H_guarantees.md`.
- Email: `server/utils/email/` (templates, transport over the `EMAIL` binding, outbox drain); auth email arrives via the Supabase Send Email Hook at `server/api/internal/email/supabase-hook.post.ts`.
- Scheduled work: `server/plugins/scheduled-work.ts` → `server/utils/scheduledWork.ts`; domain repositories own claims and retries.
- Backups: `scripts/d1-backup.mjs` (D1 export/restore), `.github/workflows/d1-backup.yml` and `supabase-auth-backup.yml`; deletion ledger outside D1 `server/utils/accountDeletionLedger.ts` (KV).
- Release: `scripts/release.mjs`, `wrangler.jsonc` (production), `wrangler.staging.jsonc` (preview).
- Agent tooling: `./agent` wraps the shared kit (`~/projects/agent-kit`); project settings, override text and dev/Capacitor hooks live in `scripts/agent.d/`.
