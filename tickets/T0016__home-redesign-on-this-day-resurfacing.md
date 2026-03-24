# Ticket T0016 — Home redesign + deterministic On This Day resurfacing

Type: ui+api
Created: 2026-03-09 22:35

## User Summary

- Redesign `/app` from a placeholder card into a proper desktop home screen that acts as a calm daily command center: quick journal capture on the left, resurfacing/reward on the right, with habits and active-phase context.
- Implement a deterministic `On This Day` backend first. Do **not** depend on AI for candidate selection or card rendering in v1.
- Show **one** resurfacing card at most per day. There are **no fallback cards**. If nothing clears the score threshold, render no resurfacing card and let the journal area expand.
- Preserve exact anniversaries. If a source has an exact resurfacing date within the next 7 days, broader-family resurfacing (for example `this week, N years ago`) must not consume/show it early.

### Design references and product intent

- Primary home layout reference: `LLM/screenshots/home_layout.excalidraw (1).png`
- Background philosophy / earlier strategy notes: `LLM/home-page-design-plan.md`
- The intended mental model is:
  - Left side = **Do today**
  - Right side = **Reflect / reward**
- Home should feel useful even when sparse, but it should not become a general dashboard. It is a command center, not an analytics screen.

### Current implementation (repo orientation)

- Current Home page is still a placeholder:
  - `app/pages/app/index.vue`
- Existing Journal data + save flow already exists and should be reused:
  - client data/cache: `app/composables/useDiaryData.ts`
  - modal: `app/components/journal/JournalModal.vue`
  - day write endpoint: `server/api/day/[date].put.ts`
  - journal/media fetch: `server/api/day/[date]/media.get.ts`
- Existing Milestones data + event creation already exists and should be reused:
  - client data/cache: `app/composables/useMilestonesData.ts`
  - modal: `app/components/milestones/EventModal.vue`
  - phases/events/plans API: `server/api/milestones/index.get.ts`
  - repo: `server/db/repositories/milestones.ts`
- Existing Habits logic exists, but a lot of the classification/streak logic currently lives inside the page component and should not be copy-pasted into Home:
  - `app/pages/app/habits.vue`
  - `app/components/habits/HabitSummaryCard.vue`
  - `app/composables/useHabitsApi.ts`
  - `app/composables/useHabitEntries.ts`
  - shared domain progress helpers already exist in `lib/domain/habitProgress.ts`
- DB schema sources that will need coordinated updates for new resurfacing persistence:
  - `server/db/schema.ts`
  - `lib/database/schemaDefinition.ts`
  - `server/db/migrations/*`

## Worker Instructions

### Scope

- Build the new desktop Home UI at `/app`.
- Build a deterministic backend for Home resurfacing (`On This Day`) with persistence and daily caching.
- Reuse existing Journal / Habits / Milestones flows where possible. Do not create a separate parallel editing system if an existing modal/flow can be mounted or triggered cleanly.
- Keep the implementation modular. Do **not** bury Home-specific selection logic inside `app/pages/app/index.vue`.

### Required product decisions for this ticket

#### 1) Home layout and interaction model

- Implement Home as 2 desktop columns:
  - **Left / primary**
    - greeting + active phase chip (only if an active phase exists)
    - Journal card
    - Habits card
  - **Right / secondary**
    - On This Day card (optional, only when a candidate clears threshold)
    - Add Memory card (creates a milestone event; date defaults to today)
- If no resurfacing card is available for the day, Journal should expand horizontally and use the freed space cleanly.

#### 2) Journal card behavior

- Journal card is the dominant action surface.
- Reuse `JournalModal.vue` for deeper editing and media management.
- Home card itself should stay light:
  - mood chips
  - day summary preview/input
  - photo CTA
  - journal entry CTA
  - arrow CTA to full Journal view
- Text priority rules for resurfacing source extraction:
  - prefer `days.summary`
  - fall back to `days.journalEntry` only when summary is absent/weak

#### 3) Habits card behavior

- The Home habits card is a **summary launcher**, not a full second habits page.
- It should reuse the existing classification logic rather than re-implementing different rules.
- Recommended approach:
  - extract the minimal reusable classification / streak / “due today vs on track vs behind” helpers out of `app/pages/app/habits.vue`
  - let Home render a smaller subset of the same data model
- If there are no habits yet, show the small empty-state card from the design.
- If there are no `Due Today` habits, collapse that emphasis and use the space for `On Track` items as described in the design sketch.

#### 4) Add Memory card behavior

- `Add Memory` means **create a milestone event**.
- Reuse `EventModal.vue` if practical; if not, extract the event-creation flow so both Milestones page and Home share the same modal component/logic.
- Default event date to today.
- Do **not** include bucket-list / future-plan resurfacing logic in this ticket. Home may later gain a separate `Add Plan` shortcut, but that is not required here.

#### 5) On This Day backend design

- Implement deterministic resurfacing only.
- No AI dependency for candidate selection, scoring, or final card rendering in v1.
- Allowed source families:
  - Journal days
  - Saved photo/media days
  - Milestone events
  - Phase starts / ends
  - Habit milestones
- Allowed lookback families only:
  - exact day, N years ago
  - exact day, 6 months ago
  - this week, N years ago
  - anniversary / elapsed time since event / phase / habit milestone
- Explicitly **exclude** “last week” / “last month” style review cards from this system.

### Resurfacing architecture (implement this structure explicitly)

#### A. Add a dedicated domain contract

- Create a dedicated domain module for Home / resurfacing payloads. Example acceptable names:
  - `lib/domain/home.ts`
  - or `lib/domain/resurfacing.ts`
- Define typed schemas for:
  - `HomePayload`
  - `HomeJournalCard`
  - `HomeHabitsSummary`
  - `HomeActivePhase`
  - `ResurfacingSourceKind`
  - `ResurfacingLookbackKind`
  - `ResurfacingCandidate`
  - `ResurfacingCardPayload`

#### B. Add dedicated persistence tables

- Add two new tables (names can vary slightly, but responsibility must match):

1. Daily cache table
- keyed by `user_id + for_date`
- stores:
  - selected source type
  - selected source id / stable candidate key
  - selected lookback kind
  - selected score
  - payload json
  - source hash / cache hash
  - `empty` marker when no candidate cleared threshold
  - created/updated timestamps

2. History table
- tracks what was actually surfaced
- stores:
  - `user_id`
  - `shown_date`
  - source type
  - source id / stable candidate key
  - lookback kind
  - score
  - created timestamp

- Update:
  - `server/db/schema.ts`
  - `lib/database/schemaDefinition.ts`
  - add a new migration

#### C. Add a dedicated repository

- Add a dedicated server repository for Home aggregation + resurfacing selection. Example:
  - `server/db/repositories/home.ts`
- Keep selection logic there, not in the API handler.
- Repository responsibilities:
  - fetch today’s journal/day/media context
  - fetch active phase
  - fetch minimal Home habits summary
  - build resurfacing candidates
  - apply exact-day reservation logic
  - score + threshold + select one candidate
  - persist daily cache/history
  - return one aggregated Home payload

#### D. Add a dedicated Home endpoint

- Add a single Home endpoint, for example:
  - `server/api/home/index.get.ts`
- Prefer one aggregated payload over several new Home-only endpoints. This keeps Home fast and avoids UI stitching/caching drift.

### Exact resurfacing rules (these are mandatory)

#### 1) One card max

- Return **at most one** resurfacing card for a given user/day.

#### 2) Thresholded selection only

- There are no fallback cards.
- If the top candidate does not clear the threshold, return `null`/empty resurfacing and cache that result for the day.

#### 3) Exact-anniversary holdback

- Exact anniversaries must be protected from being shown earlier in the same week via broader families.
- The implementation must do a 7-day lookahead reservation pass before final selection.
- If a source has an exact resurfacing date within the next 7 days, then broader-family candidates for the same source must be suppressed until the exact day arrives.
- This especially applies to collisions between:
  - `exact day, N years ago`
  - `exact day, 6 months ago`
  - `this week, N years ago`
  - anniversary/elapsed variants for the same source

#### 4) History suppression behavior

- Recent-history suppression may penalize **non-exact** candidates.
- Exact-day anniversaries must **not** be blocked by “shown recently” rules on their exact day.
- Keep history logic explicit and easy to tune via constants in one place.

### Candidate scoring and selection rules

- Keep scoring constants centralized and named. Do not scatter magic numbers.
- The worker should implement the first pass with explicit weights and comments.
- Relative ranking must be:
  - exact anniversaries > strong milestone anniversaries > this-week candidates
  - summary-backed journal days > journal-body-only days
  - media-backed items score higher than text-only items
  - meaningful habit milestones score high, but not so high that habits drown out richer journal/media/milestone memories
- Recent repeated surfacing should reduce score for non-exact candidates.

#### Text-source preference

- Journal resurfacing text preference:
  1. `days.summary`
  2. `days.journalEntry`
- Milestone/phase resurfacing:
  - snippet = event title or `Start of [Phase]` / `End of [Phase]`
  - long text = event description if present, otherwise short fixed template copy
- Habit resurfacing:
  - primary content should be the milestone fact
  - supporting measure can be shown only when the unit/metric is safe and factual

#### Habit milestone scope

- Support only meaningful milestones in v1.
- Round-number rule is the accepted `1, 2, 5` family:
  - `10, 20, 50, 100, 200, 500, ...`
- Good examples:
  - 50-day streak
  - 100 completions
  - 1000 km total
  - 10,000 pages total
- Do **not** rely on AI to interpret arbitrary custom metrics.
- Safe rule:
  - streak / completion-count milestones are first-class candidates
  - measured totals are only allowed when the unit is already explicit and human-readable
  - measured totals should usually appear as a supporting factual line, not as a freeform AI-style statement
- Example acceptable fixed-template style:
  - `You hit a 50-day Running streak`
  - supporting line: `178 km over that stretch`

### Allowed resurfacing card layouts

- The selected resurfacing card must map deterministically into one of these UI families:
  - `landscape photo + snippet`
  - `portrait photo + snippet`
  - `portrait photo + long text`
  - `long text only`
- Layout choice should be driven by content shape, not by random styling.
- Use the design sketch to guide this:
  - `LLM/screenshots/home_layout.excalidraw (1).png`

### Implementation guidance for Home UI

- Recommended file structure:
  - `app/pages/app/index.vue`
  - `app/components/home/HomeJournalCard.vue`
  - `app/components/home/HomeResurfacingCard.vue`
  - `app/components/home/HomeHabitsCard.vue`
  - `app/components/home/HomeAddMemoryCard.vue`
  - `app/composables/useHomeData.ts`
- Keep components small and data-driven.
- Use existing modals/components rather than cloning behavior.
- Avoid large blocks of ad-hoc page logic.

### Acceptance criteria

- [ ] `/app` no longer shows the placeholder card and instead renders the new desktop Home layout.
- [ ] Home follows the command-center hierarchy from the design:
  - Journal is dominant
  - On This Day is the main reward card
  - Habits and active phase stay secondary/supporting
- [ ] If an active phase exists, the phase pill renders near the greeting; if no active phase exists, it is omitted cleanly.
- [ ] Journal card reuses existing journal save/edit flows and does not create a parallel storage path.
- [ ] Add Memory on Home creates a milestone event with today as the default date.
- [ ] Home resurfacing returns at most one card per day.
- [ ] If no candidate clears threshold, no resurfacing card is shown and the Home layout still looks intentional.
- [ ] Exact anniversaries are preserved:
  - a source that should appear on an exact day is not surfaced earlier in the same 7-day window by a broader-family candidate
- [ ] Journal resurfacing text prefers `summary` over `journalEntry`, but can fall back to journal text when summary is absent/weak.
- [ ] Habit milestones only surface meaningful round-number milestones and do not produce awkward custom-metric copy.
- [ ] Daily cache + history persistence work correctly; repeated requests on the same day reuse cached output.
- [ ] UI verification in Playwright MCP (headed, `1536x768`):
  - open `/app`
  - verify with and without a resurfacing card
  - verify journal CTA opens the expected flow
  - verify Add Memory opens/saves through milestone-event flow
  - verify no layout breakage in light and dark themes

### Step plan

1. Add a dedicated Home/resurfacing domain contract and decide final payload shapes.
2. Add DB schema + migration for resurfacing cache/history.
3. Implement a dedicated Home repository + aggregated `/api/home` endpoint.
4. Build source collectors for:
   - journal days
   - media days
   - milestone events
   - phase boundaries
   - habit milestones
5. Implement reservation pass, scoring constants, thresholding, and one-card selection.
6. Build modular Home UI components and replace `app/pages/app/index.vue`.
7. Reuse/extract existing modal flows for Journal and milestone-event creation.
8. Extract minimal shared habit summary/classification logic if needed so Home and Habits use the same rules.
9. Verify via Playwright MCP screenshots + console checks; do not run gate unless the user explicitly asks for end process / gates.

### Critical notes

- Do **not** gate this implementation on AI. Any AI-style enhancement is a later layer, not part of the core feature.
- Prefer robust deterministic template copy over clever generated copy.
- Keep scoring constants easy to tune after user review.
- Do not build a separate “review system” under the `On This Day` name. This ticket is resurfacing-only.
- Do not let Home become a second full editor for every view. Reuse existing modals and routes wherever practical.

### Commands and recursive development

- Read first:
  - `tickets/T0016__home-redesign-on-this-day-resurfacing.md`
- Before coding, explicitly open and review the wireframe/reference image:
  - `LLM/screenshots/home_layout.excalidraw (1).png`
- Keep the slot dev server and a headed Playwright MCP session live while iterating.
- Use Playwright MCP for screenshot/console verification against `/app`.
- Do **not** run `pnpm -s gate` during normal turns for this ticket.
- Only run end-process commands when the user explicitly asks to land the ticket or explicitly asks to run gates:
  - `./scripts/agent sync <slot>`
  - `pnpm -s gate`
  - optional only if later requested: `pnpm -s gate T0016 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - keep slot dev server running for review: `./scripts/agent dev <slot>`
  - run `pnpm -s gate`
  - use Playwright MCP + dev logs/console checks, iterate until accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - report concise summary + important updates + PR link
