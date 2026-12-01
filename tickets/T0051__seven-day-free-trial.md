# Ticket T0051 — Seven-day free trial replaces the Free plan

Type: ui+api
Created: 2026-10-27 23:40

## Status

_As of 2026-11-02._ **Implemented and on preview (`dev`). The owner's preview test passed (2026-11-02). Migrations 0058 and 0059 are on preview only.** Open only for production steps.

**Owner UI decisions:**
- web (2026-10-28, 2026-11-02): the header group is the only web trial notice ("**Free trial,** 7 days left" or "Free trial ended", solid Get Pro, no close, no icon); the ended state adds an info tooltip saying saved things are kept; no Today row on web;
- mobile: a Today row; the days-left row has a close X that sticks per account (`trialNoticeDismissed`), the ended row has none;
- no "Get Pro to add media" note; days left capped at 7.

**Evidence:**
- billing 68/68, life-setup 83/83, `gate --dev`;
- signed-in screens with mocked status (`_ops/artifacts/t0051/`); the trial-ended flow on a real preview account (owner, 2026-11-02).

**Remaining (release, T0047):**
- apply 0058 and 0059 in production (each is safe with the old code), then release;
- Cashfree sandbox purchase (T0034); iOS review note (T0046).

Known limits and the conversion check: KIM K31.

## User Summary

- New accounts get 7 days of Pro free, with no card. The app shows how many days are left and offers Pro at any time, annual first.
- One reminder arrives about 24 hours before the trial ends.
- After the trial, without a purchase, the account is an archive: view, search, export, download media, delete and change settings all work; adding or editing content needs Pro. Nothing is deleted.
- Everywhere the app or site says "Free" or "Start free" now says "Free trial" or "Start your free trial".

## Worker Instructions

### Scope

- In:
  - the account trial record and access derivation;
  - archive enforcement;
  - the trial storage limit;
  - backfilling existing accounts;
  - the pre-expiry reminder;
  - trial analytics;
  - every user-facing Free/trial surface (listed under Owners);
  - the Terms update.
- Out:
  - card-required trials, Cashfree delayed charges and store introductory offers (billing stays unchanged);
  - price changes;
  - automatic deletion of archived accounts or any new retention limit;
  - duplicate reminder campaigns;
  - identity or anti-farming defences beyond the limits below;
  - store listing text (T0044 takes the new wording);
  - the referral and code tools in the playbook's "Later" section.

### Decisions and dependencies

- Settled (owner, 2026-10-27): no permanent free mode; a 7-day trial, no card, on all platforms. Why 7 and not 14: faster learning and cash, the decision stays close to the day-0 Life Setup reveal, and it's less to build. The evidence doesn't prove 7 days earns more (RevenueCat 2026 median trial-to-paid: 37.4% for 5–9 days vs 42.5% for 17–32 days, mostly card-required trials). Why no card: billing stays unchanged, and cold creator traffic meets less friction.
- Settled (owner, 2026-10-27): after the trial, an **archive**. Allowed: view, search, export, media download, delete (items and account), settings, notification opt-outs, billing. Blocked: creating or editing journal days, habits, habit logs, Story items, plans, media, tags or statuses as content, Life Setup commits, and enabling reminders. Drafts are preserved, never discarded.
- Settled (owner, 2026-10-27): trial limits are the Pro limits except storage, which is **2 GB**. Reaching it opens the Pro offer.
- Settled (owner, 2026-10-27): every existing account without paid access gets a fresh 7-day trial from its first authenticated visit after release. Paid access is never reduced.
- Settled (owner, 2026-10-27, from the playbook): the Pro offer stays available at any time during the trial, including at the Life Setup reveal. Purchasing during a trial charges today and says so.
- Settled (owner, 2026-12-01, A11): buying Pro uses up the trial. A verified paid store or web purchase ends a running trial at once (`account_trials.ends_at` moves to the commit); when that subscription is cancelled, expires or is refunded, the account is the archive ("Pro ended"), never the trial again. Complimentary grants don't end it. The paywall says so while the trial runs.
- Settled (ui tickets, required): Browser verification — visual — developer, 2026-10-27.
- Planner defaults:
  - one reminder about 24 hours before the end, by email (plus push only where the user already allows it);
  - no trial restart after deletion and re-signup with the same verified email, if that's cheap to check, and otherwise accepted;
  - trial dates are fixed once and never extended by restores, retries or platform switches.
- Prerequisite: none for building. Native submission needs review notes (T0046): "Registration starts a 7-day free trial with no subscription and no automatic charge; continuing uses In-App Purchase."

### Owners and contracts

- **Trial record (new):**
  - one row per account and environment, with fixed `starts_at` and `ends_at`, written once and atomically (an insert that ignores conflicts, then a re-read) at the first verified authenticated entry;
  - the backfill path uses the same writer, with source `release`.
  - Scenarios:
    - concurrent first requests on two devices create one trial;
    - account deletion while it's being created leaves no orphan;
    - a refunded purchase during the trial doesn't extend it.
- **Access derivation:**
  - `server/utils/entitlements.ts` status (~150–185) gains distinct states: paid Pro, `trial` (with `trialEndsAt` and days left) and `archived`;
  - **`isPro` stays paid-only**, and purchase confirmation and native purchase start (`app/composables/useBilling.ts` ~254, ~281) must accept `trial` and `archived` as purchasable;
  - capabilities (`canCreate…`, new `canWrite`) come from the derived state;
  - a provider outage is never read as an expired trial (existing `verification_unavailable`).
- **Projection and DB guards:**
  - `accessProjectionStatement` (`server/db/repositories/billing.ts` ~305) derives the plan from RevenueCat paid access **and** the trial record in one statement, so a RevenueCat refresh can't erase the trial;
  - plans become `pro` | `trial` | `archive`, with `billing_plan_limits` rows: trial = Pro limits with 2 GB storage; archive = 0 for every resource;
  - update the quota triggers (`0029_billing_entitlements_usage_limits.sql` ~383, and the habit and storage ones) to fall back to `archive`, not `free`. This is a migration: the remote apply needs the owner's approval for each environment.
- **Archive enforcement:**
  - one shared repository guard, `assertContentWriteAccess` or a similar name, called inside the write operations, with API checks only for clear errors;
  - covers journal day upserts (`server/db/repositories/appData.ts` ~551), habit entries (`habits.ts` ~726), habit create, edit and reactivate, Story event and phase create and edit, plans and bucket items, media attach and upload reservations, Life Setup process (before AI spend) and commit, and reminder enabling;
  - doesn't block deletes, exports, settings, consent, billing, sign-out or internal maintenance writes (media accounting, cleanup jobs);
  - don't use blanket INSERT triggers, which misread upserts and internal rewrites.
- **UI surfaces:**
  - `app/pages/pricing.vue`: no Free column; "7-day free trial" plus Pro annual and monthly, with "Start your free trial" CTAs;
  - `app/pages/index.vue`: CTAs and any Free mentions;
  - `app/pages/terms.vue` §"Free and Pro" (~43–47): the trial clause, the archive behaviour, and no automatic charge after the trial;
  - `app/components/billing/PaywallModal.vue`: trial-aware header ("N days left in your trial" / "Your trial has ended");
  - `PlanUsageCard.vue`: plan and trial status;
  - `LimitReachedModal.vue`: trial storage limit and archive copy;
  - the days-left reminder: a persistent web header group and a mobile Today row with a close button that hides it for the account (owner, 2026-10-28); no new layout owners (follow `docs/DESIGN.md`);
  - a trial-ended archive state that explains what still works and leads to the offer;
  - `app/components/story/setup/LifeSetupFlow.vue` reveal: the "save up to N free" choice is removed, because everything is saved during the trial and Pro stays offered. `app/utils/storySetupQuota.ts` follows;
  - habit create flows (`AddHabitModal.vue`, `MobileHabitCreateFlow.vue`): no Free-limit copy;
  - the Free wording in `app/pages/app.vue`, `app/pages/app/index.vue` and `app/pages/u/[token].vue`, where it refers to the plan.
- **Reminder:** use the existing email notice pipeline (T0042), sent once, idempotent per account, and skipped if the user has bought.
- **Analytics** (`lib/domain/analytics.ts`, enums only):
  - `account_trial_started` (source `signup` | `release`), `account_trial_reminder_sent` and `account_trial_ended`;
  - purchases carry `in_trial` and `trial_day`;
  - keep `billing_trial_*` for store trials.
- **Docs:** update the docs that describe plans and limits in the same commit as the behaviour change.

### Acceptance criteria

- [ ] A1: A new verified account starts a 7-day trial once. Its status shows `trial` with the end date. Concurrent first requests create one trial, and restores or platform switches never restart it.
- [ ] A2: During the trial, Pro limits apply except 2 GB storage. Purchases can start on web, iOS and Android, and a completed purchase shows paid Pro.
- [ ] A3: A RevenueCat refresh or webhook during the trial never removes trial access, and an outage never shows the archive.
- [ ] A4: After the trial without purchase, every listed create or edit path is rejected at the repository layer, with a clear error leading to the offer. Deletes, export, media download, settings and billing still work. Life Setup refuses before any AI call, and drafts stay.
- [ ] A5: Existing non-paying accounts get a 7-day trial from their first visit after release; paying accounts are unchanged.
- [ ] A6: One reminder email arrives about 24 hours before the end, and none after a purchase.
- [ ] A7: The pricing page, landing, Terms, paywall, plan card, limit modal, habit flows and Life Setup reveal say "free trial" where they used to say Free. No permanent Free plan is described anywhere in the app or site.
- [ ] A8: Trial analytics events fire with no content, and purchases carry `in_trial`.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A3, A5 | Focused repository tests: one trial under concurrency; RevenueCat refresh during the trial keeps `trial`; backfill writes once; outage gives `verification_unavailable` | Passed: `tests/billing.test.ts` 'a trial starts once…', 'the archive still deletes…' (2026-10-28) |
| A2, A4 | Real-SQL tests with the billing fixture: trial limits incl. 2 GB; archive rejects each listed write (journal upsert, habit log, Story create and edit, media reservation, Life Setup commit, reminder enable) and allows deletes and export | Passed: 'the archive blocks every content write…', 'the archive still deletes…' (journal clear, definitions, former subscriber → 503) |
| A2 (purchase) | Unit tests of `useBilling` purchase gating for `trial` and `archived`; Cashfree sandbox purchase during the trial where available (T0034) | Partly: `isPurchasableAccess` asserted in billing tests; client purchase-gate tests updated; sandbox purchase not run (T0034) |
| A6 | Test: the reminder is idempotent and skipped after purchase | Passed: 'trial notices remind once…' plus the delivery re-check in 'the archive still deletes…' |
| A7 | Visual Playwright loop, web 1536 px (light and dark) and mobile 390 px: pricing, landing hero, trial banner, paywall in trial and archived, plan card, the Life Setup reveal, the archive state; screenshots in `_ops/artifacts/t0051/` | Passed (2026-10-28, mocked trial/archive status on a signed-in account): web Today and header chip in trial and archive, Pro screen in trial (storage reads "546 MB / 2 GB"), web and mobile journal read-only notices, mobile Today row, dismissed state hides the reminders; public pricing, landing and Terms earlier. Life Setup reveal not re-shot. Owner's preview test of the trial and trial-ended flow passed (2026-11-02) |
| A8 | Inspect the analytics schema and the call sites | Passed by inspection: `lib/domain/analytics.ts` events/props; `accountTrials.ts`, `trialNotices.ts`, `billing.ts` `trialFacts` |

### Development plan

1. Trial record, access derivation and status states; purchase gating fix (A1–A3).
2. Migration: plan rows and trigger fallbacks; projection statement (owner approval before any remote apply).
3. Archive guard across the listed repositories; Life Setup pre-AI check (A4).
4. Backfill on first visit after release; reminder; analytics (A5, A6, A8).
5. UI and copy sweep, including the Terms (A7).
6. Visual loop, then record the evidence.
