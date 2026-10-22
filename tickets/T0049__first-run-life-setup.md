# Ticket T0049 — First-run Life Setup and the day-0 Pro offer

Type: ui+api
Created: 2026-10-21 23:40

## Status

_As of 2026-10-21._ Ready for a worker. This is the only product change for v1 from the 2026-10-21 MRR review (Astra consulted; the owner approved every item below).

The aim: new users reach My Story in minutes and get a fair Pro offer at that moment. About half of paid conversions across subscription apps happen on install day (RevenueCat SOSA 2026). Today Life Setup is offered only on an empty Story page, and its reveal leads with "Deselect N items to fit your Free plan".

- 2026-10-21 follow-up (Astra consulted again; owner approved): added annual-price framing on the Pro screen and a small set of guided memory prompts. Free limits stay as they are and are measured after launch.
- No implementation yet. No open decisions.
- Purchase-return checks on iOS and Android wait for store sandbox access (T0046, KIM K21). Web can be checked in the Cashfree sandbox.
- Story-led landing and store copy is in T0044. The other review ideas are deferred (tickets/README.md K29). The trial stays a post-launch experiment (T0041).

## User Summary

- A new account goes straight into Life Setup after signup, on web, iOS and Android, once, with a clear Skip.
- The first ask is small: a few moments that shaped you. Free users see the 8-item limit before they share.
- The reveal offers two choices, "save up to 8 free" or "save all with Pro" at the real price, instead of a warning. The Pro screen everywhere leads with what Pro unlocks.
- After saving, one suggested next step (add today's memory or answer a guided prompt, then optionally a reminder), then the user is left alone.
- The Pro screen shows what the annual plan costs per month and how much it saves.

## Worker Instructions

### Scope

- In:
  - the one-time first-run step with its skip and finish routing, plus a cross-device "offered" marker;
  - Life Setup share-step copy and the Free-limit line;
  - the reveal's over-limit offer;
  - the Pro screen's content order;
  - a one-time next-step prompt after a Life Setup save;
  - annual-price framing on the Pro screen;
  - 4–6 static guided memory prompts that open the existing Story editor;
  - a `surface` property on the existing Life Setup analytics events.
- Out:
  - prices, plan limits and trials (T0034/T0041); limits stay 3 habits / 8 Story items / 250 MB / unlimited journal (owner, 2026-10-21) and are re-judged on post-launch quota data;
  - AI-generated or personalised prompts, and prompt notifications;
  - the AI extraction pipeline and prompt;
  - the iOS AI caption;
  - landing page and store copy (T0044);
  - a full-timeline share poster and the other ideas in K29;
  - any onboarding tour, or required habit or reminder setup.

### Decisions and dependencies

All settled by the owner on 2026-10-21 unless marked otherwise. Astra was consulted (`_ops/astra/mrr-reshape-2026-10-21.out`).

- **First run:** full screen right after signup, skippable, shown once, on web, iOS and Android. The Story page invitation stays as the fallback.
- **Smaller first ask:** the share step invites "a few moments that shaped you", with concrete examples (a move, a school, a first job, a person), instead of the whole life story. It applies to every Life Setup entry, so there is one flow.
- **Free limit up front:** Free users see one line before sharing, in substance "Free keeps 8 memories and phases combined; Pro keeps your whole story". Phases count toward the limit, so the line must say so. It reads the number from `PLAN_LIMITS`. Pro users don't see it.
- **Offer at the reveal:** when the selection exceeds the remaining Free capacity, offer two equal choices instead of the warning. "Choose up to N to save free" keeps the existing selection review. "Save all with Pro", with the localized annual price, starts the purchase. The offer is not styled as a warning or `role="alert"`. Rejected: blurring or view-only overflow, and exempting the setup from the limit.
- **Pro screen** (`PaywallModal`): leads with what Pro unlocks (the whole story, unlimited habits, more storage), with usage limits below as supporting detail. This applies everywhere it opens.
- **Next step:** after a Life Setup save, one dismissible prompt: add today's memory or answer a guided prompt, then optionally turn on the check-in reminder. Shown once per account.
- **Annual-price framing:** the annual offer shows the annual total first, then the monthly equivalent and the saving against 12 monthly payments. Both are worked out from the offers' numeric `amount`, never hard-coded: about 48% in USD and 44% in INR. Keep "Best value". Hide the saving if either offer is missing.
- **Guided memory prompts:** 4–6 static prompts kept in code (for example "A place that changed you", "Someone you learned from", "A risk you took", "A day you'd relive"). Each opens the existing new-memory editor with the prompt as a hint; the prompt text is never saved as content. They show in the next step and on Story near the add-memory entry point (one at a time, rotating), and a user can dismiss them. Saves started from a prompt are identifiable in analytics by prompt ID only, with no text. This is a small experiment: no AI, no notifications.
- **Unchanged:** $7.99/$49.99 (₹299/₹1,999), annual default, no trial at launch, limits 3 habits / 8 Story items / 250 MB.
- **Planner default:** finishing lands on the Story timeline.
- Settled (ui tickets, required): Browser verification — runtime — developer, 2026-10-21.
- Prerequisite: store sandbox purchases (T0046; Play waits on D-U-N-S, K21; owner: human). The web path and all other criteria can proceed meanwhile.

### Owners and contracts

- `app/pages/app/story.vue` (`Invariants:` line 3, `openLifeSetup`, `storySetupCandidate`, `canResumeLifeSetup`): already wires the flow, birth date, quota, billing and commit. Preferred route: send the first-run user to Story with a first-run query flag, and have Story auto-open the flow. Skip goes to `/app`; finishing stays on Story. Extract the wiring into a new page only if this route cannot meet the criteria.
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
- `app/middleware/prefs.global.ts`, `app/utils/authRouting.ts` (`DEFAULT_AUTH_REDIRECT`): the first-run redirect applies only on entry to the default `/app`. Explicit redirect targets (deep links, notifications, `redirect=`) are honoured.
- `lib/domain/analytics.ts`: allow `surface: 'first_run' | 'story'` on `life_setup_offered` and `life_setup_started`, plus a prompt-ID property for prompt-started Story saves (IDs only, per the event rules in `docs/lean-analytics.md`).
- `lib/domain/billingClient.ts` `BillingOffer.amount`, `PaywallModal.vue` offer rows: the annual framing.
- Story's new-memory entry points (web `story.vue`/`EventModal`, mobile `MobileStoryEditor`): open with a prompt hint. The prompt list lives in `lib/domain`.

### Acceptance criteria

- [ ] A1: Given a new account with no saved Story items and Life Setup available, when it first enters `/app` after signup (web, iOS or Android), then Life Setup opens full screen with a visible Skip.
- [ ] A2: Skip lands on Today. The step never shows again for that account on any device; the Story invitation follows its existing rules.
- [ ] A3: If Life Setup is unavailable (capabilities unavailable or failing to load), the user lands on Today with no error or visible redirect, and the marker is not set.
- [ ] A4: An account with saved Story items, or with `lifeSetupDismissed` set, never sees the step, and Today shows no flash or redirect loop.
- [ ] A5: The share step shows the smaller "few moments" ask with examples. Free users also see the limit line with the number from `PLAN_LIMITS`; Pro users don't.
- [ ] A6: When a Free user's selection exceeds the remaining capacity, the reveal shows "Choose up to N to save free" and "Save all with Pro" with the localized annual price, styled as an offer, not a warning.
- [ ] A7: After a confirmed Pro purchase from that offer (web via redirect, or native in-app), the user is back in the same review with the selection intact and can save all. A cancelled purchase changes nothing. A save rejected for quota shows the offer again.
- [ ] A8: The Pro screen leads with what Pro unlocks; usage limits appear below as supporting detail.
- [ ] A9: After the first Life Setup save, the user lands on the Story timeline and sees one dismissible next-step prompt (add today's memory, then an optional reminder), shown once per account.
- [ ] A10: An app closed mid-draft lands on Today next time, and the Story invitation offers to resume the draft.
- [ ] A12: The annual offer shows the annual total, the monthly equivalent and the saving, worked out from the offers' amounts (about 48% in USD and 44% in INR). The saving is hidden when either offer is missing.
- [ ] A13: Guided prompts appear in the next step and on Story (one at a time, dismissible). Choosing one opens the new-memory editor with the prompt as a hint, and saving it records the prompt ID in analytics. Prompt text is never saved as content.
- [ ] A11: `life_setup_offered` and `life_setup_started` carry `surface: 'first_run'` or `'story'`.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1–A6, A8–A10 | Runtime browser check (`./agent pw-open`), no console errors:<br>• a new web account: signup → step → Skip → Today;<br>• a second new account: share → over-limit offer → save 8 free → Story with the next-step prompt;<br>• an account with Story items: Today, no redirect;<br>• the Pro screen opened from a habit limit leads with benefits | Pending |
| A7 (web) | Cashfree sandbox: purchase from the offer → return → same review → save all; cancel path leaves the review unchanged | Pending |
| A7 (native) | Apple/Google sandbox purchase from the offer. BLOCKED until T0046 sandbox access; until then, inspect the purchase-success → billing refresh → save path | Pending |
| A1 (native) | iOS TestFlight or simulator: a new account sees the step after signup | Pending |
| A2, A4, A9 | Focused unit tests of the eligibility and marker rules (marker set only when shown; dismissed or non-empty accounts excluded; next step once) | Pending |
| A12 | Unit test of the price-framing helper (USD and INR, missing offer) plus the runtime check of the Pro screen | Pending |
| A13 | Runtime check: prompt → editor with hint → save → no prompt text in content; inspect the analytics payload | Pending |
| A11 | Unit test or inspection of the analytics schema and both call sites | Pending |

### Development plan

1. Add the preference markers and the analytics `surface` property. Write the eligibility unit tests.
2. Build the first-run redirect and Story auto-open with Skip.
3. Update the share-step copy and add the Free-limit line.
4. Build the reveal offer and the purchase-return path. Reorder the Pro screen.
5. Add the guided prompts, then the next-step prompt that uses them. Add the annual framing helper and its test.
6. Runtime browser check, the Cashfree sandbox purchase, then iOS signup on TestFlight. Record the native purchase check as blocked if sandbox access is still missing.
