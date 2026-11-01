# Ticket T0049 — First-run Life Setup and the day-0 Pro offer

Type: ui+api
Created: 2026-10-21 23:40

## Status

_As of 2026-10-28._ **Done** (owner, 2026-10-28). Landed in PRs #75–#79. The two purchase-dependent checks (A7, A12's on-screen line) moved to [T0034](../T0034__billing-provider-activation-and-release-qualification.md), which owns sandbox purchases.

- **Flow:** signup → `/app/welcome` → full-page Share → Review → save lands on Story with a one-time photo tip (owner, 2026-10-27, replaces the add-memory/reminder card); Skip lands on Today.
- **Owner's iOS pass (2026-10-22–28):** first run on iPhone, mobile spacing, cancel while processing, one error after processing, no status checks, 10 attempts per user per day (1,000 globally), relative dates ("last week") anchored to today. Voice recording verified after the fix (2026-10-28; cause: 8 kbps AAC, now 16 kHz / 32 kbps). A registered email at signup gets a sign-in notice.
- **Accepted by the owner without a separate pass:** A1, A2, A9 in a web browser; A3 by inspection only; the Supabase lookup behind the sign-in notice on preview.
- **Known limit:** a server-rendered first app load skips the welcome page.

## User Summary

- A new account lands on a short welcome page after signup that explains Life Setup, then runs it on the same page, on web, iOS and Android, once, with a clear Skip.
- The first ask is small: a few moments that shaped you. The Free limit only comes up if they share more than it allows.
- The reveal offers two choices, "save up to 8 free" or "save all with Pro" at the real price, instead of a warning. The Pro screen everywhere leads with what Pro unlocks.
- After saving, one small card suggests a next step (add today's memory, or turn on a daily reminder), then the user is left alone.
- The Pro screen shows what the annual plan costs per month and how much it saves.

## Worker Instructions

### Scope

- In:
  - the one-time first-run step with its skip and finish routing, plus a cross-device "offered" marker;
  - Life Setup share-step copy and the Free-limit line;
  - the reveal's over-limit offer;
  - the Pro screen's content order;
  - a one-time photo tip after a Life Setup save (owner, 2026-10-27: replaces the add-memory/reminder card);
  - annual-price framing on the Pro screen;
  - a `surface` property on the existing Life Setup analytics events.
- Out:
  - prices, plan limits and trials (T0034/T0041); limits stay 3 habits / 8 Story items / 250 MB / unlimited journal (owner, 2026-10-21) and are re-judged on post-launch quota data;
  - guided memory prompts (owner, 2026-10-22: deferred to KIM K29), AI-generated or personalised prompts, and prompt notifications;
  - the AI extraction pipeline and prompt;
  - the iOS AI caption;
  - landing page and store copy (T0044);
  - a full-timeline share poster and the other ideas in K29;
  - any onboarding tour, or required habit or reminder setup.

### Decisions and dependencies

All settled by the owner on 2026-10-21 unless marked otherwise. Astra was consulted (`_ops/astra/mrr-reshape-2026-10-21.out`).

- **First run:** full screen right after signup, skippable, shown once, on web, iOS and Android. The Story page invitation stays as the fallback.
- **First-run page (owner, 2026-10-22):** a dedicated `/app/welcome` page with a short intro, not Story auto-opening its modal, so the step neither appears out of the blue nor flashes Story first. Saving lands on Story; Skip on Today. Astra consulted (session `01a16218`); not adopted: a server-rendered eligibility handoff for a direct first `/app` load (rare, kept as a known limit).
- **Smaller first ask:** the share step invites "a few moments that shaped you", with concrete examples (a move, a school, a first job, a person), instead of the whole life story. It applies to every Life Setup entry, so there is one flow.
- **Free limit (owner, 2026-10-22, replaces "limit up front"):** no limit line before sharing; a constraint at the moment of starting costs starts. The limit first appears in the Review offer when the selection exceeds it, and on the existing Pro entry points.
- **Offer at the reveal:** when the selection exceeds the remaining Free capacity, offer two equal choices instead of the warning. "Choose up to N to save free" keeps the existing selection review. "Save all with Pro", with the localized annual price, starts the purchase. The offer is not styled as a warning or `role="alert"`. Rejected: blurring or view-only overflow, and exempting the setup from the limit.
- **Pro screen** (`PaywallModal`): leads with what Pro unlocks (the whole story, unlimited habits, more storage), with usage limits below as supporting detail. This applies everywhere it opens.
- **Next step (owner, 2026-10-27, replaces choice A):** after the first Life Setup save, one brief dismissible line that photos can be added to its moments (open a moment). No actions, shown once per account; the add-memory and reminder card is removed.
- **Annual-price framing:** the annual offer shows the annual total first, then the monthly equivalent and the saving against 12 monthly payments. Both are worked out from the offers' numeric `amount`, never hard-coded: about 48% in USD and 44% in INR. Keep "Best value". Hide the saving if either offer is missing.
- **Unchanged:** $7.99/$49.99 (₹299/₹1,999), annual default, no trial at launch, limits 3 habits / 8 Story items / 250 MB.
- **Planner default:** finishing lands on the Story timeline.
- Settled (ui tickets, required): Browser verification — runtime — developer, 2026-10-21.
- Prerequisite: store sandbox purchases (T0046; Play waits on D-U-N-S, K21; owner: human). The web path and all other criteria can proceed meanwhile.

### Owners and contracts

- `app/pages/app/welcome.vue` (first run: intro, admission `firstRunWelcomeEntry`, exits, hand-over to Story) and `app/pages/app/story.vue` (invitation, modal, next-step card) both host the flow through `app/composables/useLifeSetupSession.ts` (commit, plan limit, checkout, save-later, analytics). `app/middleware/first-run.ts` redirects; `app/pages/app.vue` skips acquisition checks on and right after the welcome page.
- `app/composables/useStoryLifeSetup.ts` `openFlow`, `recoverPendingCommit`: keep draft create/resume and pending-commit recovery.
- `app/components/story/setup/LifeSetupFlow.vue`:
  - share-step copy (the "Share your story" block);
  - the over-limit block (`quotaBlocksCommit`; the `evaluateStorySetupQuota` contract is unchanged);
  - update its `Invariants:` comment.
- `app/components/billing/PaywallModal.vue` (`usageLimits` section) and `app/composables/useBillingPaywall.ts`. "Save all with Pro" opens the existing purchase path with annual preselected; no new checkout.
- **Purchase return.** The server stays the quota authority (`server/utils/entitlements.ts`; the commit API re-checks). After a confirmed upgrade, the user returns to the same review with the selection intact and saves all. Scenarios:
  - web Cashfree checkout redirects away (`server/api/billing/web/return.ts`). The draft is server-side, so the return must reopen that review, not a fresh flow;
  - the entitlement may lag the purchase. Saving waits on the refreshed billing status, and a commit rejected for quota shows the offer again, not an error;
  - a cancelled or failed purchase leaves the review and selection unchanged.
- `lib/domain/userPreferences.ts` (next to `lifeSetupDismissed`): server-side markers for "first run offered" and "next step shown". Set each when actually shown, never when merely eligible.
- `app/middleware/first-run.ts` on the tab roots (Today, Journal, Habits, Story): the first client entry of a session without a query asks once. A bare tab-root `redirect=` (e.g. `/app/story` left from a signed-out visit) does not skip first run (found 2026-10-22: a new signup landed on Story); targets with a query (checkout return, upgrade, notifications) and settings are honoured.
- `lib/domain/analytics.ts`: allow `surface: 'first_run' | 'story'` on `life_setup_offered` and `life_setup_started`.
- `lib/domain/billingClient.ts` `BillingOffer.amount`, `PaywallModal.vue` offer rows: the annual framing.

### Acceptance criteria

- [x] A1: Given a new account with no saved Story items and Life Setup available, when it first enters `/app` after signup (web, iOS or Android), then the welcome page explains the step and offers Start and a visible Skip; Start opens Life Setup on that page.
- [x] A2: Skip lands on Today. The step never shows again for that account on any device; the Story invitation follows its existing rules.
- [x] A3: If Life Setup is unavailable (capabilities unavailable or failing to load), the user lands on Today with no error or visible redirect, and the marker is not set.
- [x] A4: An account with saved Story items, or with `lifeSetupDismissed` set, never sees the step, and Today shows no flash or redirect loop.
- [x] A5: The share step shows the smaller "few moments" ask with examples and no plan-limit line (owner, 2026-10-22).
- [x] A6: When a Free user's selection exceeds the remaining capacity, the reveal shows "Choose up to N to save free" and "Save all with Pro" with the localized annual price, styled as an offer, not a warning.
- [ ] A7 (moved to T0034, 2026-10-28): After a confirmed Pro purchase from that offer (web via redirect, or native in-app), the user is back in the same review with the selection intact and can save all. A cancelled purchase changes nothing. A save rejected for quota shows the offer again.
- [x] A8: The Pro screen leads with what Pro unlocks; usage limits appear below as supporting detail.
- [x] A9: After the first Life Setup save, the user lands on the Story timeline and sees one brief dismissible tip that photos can be added to its moments, shown once per account (owner, 2026-10-27).
- [x] A10: An app closed mid-draft lands on Today next time, and the Story invitation offers to resume the draft.
- [ ] A12 (on-screen line moved to T0034, 2026-10-28; helper tested): The annual offer shows the annual total, the monthly equivalent and the saving, worked out from the offers' amounts (about 48% in USD and 44% in INR). The saving is hidden when either offer is missing.
- [x] A11: `life_setup_offered` and `life_setup_started` carry `surface: 'first_run'` or `'story'`.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1–A6, A8–A10 | Runtime browser check (re-run on `/app/welcome`) (`./agent pw-open`), no console errors:<br>• a new web account: signup → step → Skip → Today;<br>• a second new account: share → over-limit offer → save 8 free → Story with the next-step prompt;<br>• an account with Story items: Today, no redirect;<br>• the Pro screen opened from a habit limit leads with benefits | Done 2026-10-22 on web and `?mobileShell=1` for the Story-hosted version (dev server w5, preview D1/Supabase, disposable account): A1, A2, A4–A6, A8–A10 passed. The `/app/welcome` rework is not browser-checked yet (owner: none this pass). A3 by inspection (endpoint returns ineligible when Life Setup is off). |
| A7 (web) | Cashfree sandbox: purchase from the offer → return → same review → save all; cancel path leaves the review unchanged | Blocked: preview has web purchases disabled (Pro screen says subscriptions are not available). Code: review flushed, return bound to account + draft, cancelled return re-shows the offer. |
| A7 (native) | Apple/Google sandbox purchase from the offer. BLOCKED until T0046 sandbox access; until then, inspect the purchase-success → billing refresh → save path | Pending |
| A1 (native) | iOS TestFlight or simulator: a new account sees the step after signup | Owner on iPhone (2026-10-22–28): signup → welcome → Life Setup, voice recording verified 2026-10-28. |
| A2, A4, A9 | Focused unit tests of the eligibility and marker rules (marker set only when shown; dismissed or non-empty accounts excluded; next step once) | Done: `tests/story-life-setup.test.ts` (rule, sticky markers, hasStoryItems, welcome admission, checkout return page); 81/81. |
| A12 | Unit test of the price-framing helper (USD and INR, missing offer) plus the runtime check of the Pro screen | Unit test done (USD 48%, INR 44%, no monthly offer, currency mismatch). Runtime line pending purchasable offers. |
| A11 | Unit test or inspection of the analytics schema and both call sites | Done by inspection: `lib/domain/analytics.ts` allowlist; `useLifeSetupSession` (started) and the Story and welcome pages (offered) send `surface`. |

### Development plan

1. Add the preference markers and the analytics `surface` property. Write the eligibility unit tests.
2. Build the first-run redirect and Story auto-open with Skip.
3. Update the share-step copy and add the Free-limit line.
4. Build the reveal offer and the purchase-return path. Reorder the Pro screen.
5. Add the next-step card. Add the annual framing helper and its test.
6. Runtime browser check, the Cashfree sandbox purchase, then iOS signup on TestFlight. Record the native purchase check as blocked if sandbox access is still missing.
