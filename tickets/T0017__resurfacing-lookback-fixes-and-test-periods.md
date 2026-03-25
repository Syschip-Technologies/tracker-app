# Ticket T0017 — Resurfacing lookback fixes + temporary test periods

Type: api+ui
Created: 2026-03-24

## User Summary

- Review the current resurfacing implementation and plan a follow-up ticket focused on the resurfacing card selection logic.
- Briefly explain the current logic.
- Fix the current bug where `This week, N years ago` can incorrectly resurface items from the current year/current week.
- Add temporary, easily-removable lookback periods for:
  - `1 week ago`
  - `1 month ago`
  - `3 months ago`

## Current implementation summary

The current resurfacing flow is implemented in `server/db/repositories/home.ts` and returned through `server/api/home/index.get.ts`.

Current selection flow:

1. Build source pools from past data:
   - journal/media days
   - milestone events
   - phase boundaries
   - habit milestones
2. Build candidate cards from those sources using the current lookback families:
   - `exact-year`
   - `exact-half-year`
   - `week-year`
   - `elapsed-anniversary`
3. Apply a 7-day future reservation pass via `isFutureExactReservation(...)` so broader `week-year` candidates do not consume an upcoming exact anniversary early.
4. Apply history penalties for non-exact candidates only.
5. Sort by score and return at most one card if the top candidate clears `HOME_RESURFACING.scoreThreshold`.
6. Cache the selected daily result in `home_resurfacing_daily_cache` and record the shown result in `home_resurfacing_history`.

Relevant files:

- `server/db/repositories/home.ts`
- `server/api/home/index.get.ts`
- `lib/domain/home.ts`
- `app/components/home/HomeResurfacingCard.vue`
- `server/db/schema.ts`
- `lib/database/schemaDefinition.ts`

## Confirmed bug

### Bug: `week-year` currently allows current-year sources

The problem is in `shouldBuildWeekYearCandidate(sourceDate, forDate)` in `server/db/repositories/home.ts`.

Current logic:

- computes `exactDate = anniversaryInYear(sourceDate, currentYear)`
- rejects only when `exactDate === forDate`
- otherwise allows the candidate when `exactDate` falls inside the current week

That is insufficient because it does **not** require the source to be from a prior year.

Example failure:

- `forDate = 2026-03-24`
- `sourceDate = 2026-03-20`
- `anniversaryInYear(sourceDate, 2026) = 2026-03-20`
- that date is inside the current week, so the source can qualify for `week-year`
- `lookbackBadge(...)` then renders `This week, 1 year ago` because it clamps the year delta with `Math.max(1, ...)`

This produces a false resurfacing of the current week/current year as if it were a prior-year memory.

## Ticket scope

### 1) Fix `week-year` eligibility so it only matches prior-year sources

Required behavior:

- `week-year` must only be generated when the source year is strictly earlier than the current year.
- It must never use current-year sources.
- The badge text must reflect the actual year delta, not a clamped fake minimum of 1.

Implementation guidance:

- Add an explicit year-delta helper near the existing date helpers.
- Use that helper in both:
  - `shouldBuildWeekYearCandidate(...)`
  - `lookbackBadge(...)`
- `shouldBuildWeekYearCandidate(...)` should return `false` when `yearsAgo < 1`.
- `lookbackBadge(...)` should stop using `Math.max(1, ...)` for `week-year`.

Acceptance criteria:

- A source from the current year can never produce `This week, 1 year ago`.
- A source from 1+ years back can still produce `week-year` when its anniversary date falls within the current week and is not the exact current day.

### 2) Add temporary exact-offset test lookbacks

Add three temporary exact-offset lookbacks:

- `exact-week-test`
- `exact-month-test`
- `exact-quarter-test`

These are intentionally temporary and should be implemented so they are easy to remove later.

Required behavior:

- `exact-week-test` matches when `sourceDate === addDays(forDate, -7)`
- `exact-month-test` matches when `sourceDate === addMonths(forDate, -1)`
- `exact-quarter-test` matches when `sourceDate === addMonths(forDate, -3)`

Badge text:

- `1 week ago`
- `1 month ago`
- `3 months ago`

Scoring guidance:

- Keep these above threshold so they are visible during testing.
- Keep them below `exact-year` and roughly around `exact-half-year`.
- Put the constants in one obvious place inside `HOME_RESURFACING.score`.

### 3) Make the temporary test lookbacks easy to remove

Do not scatter the temporary behavior.

Required structure:

- Add the three temporary lookback kinds to `lib/domain/home.ts`
- Add one clearly named constant in `server/db/repositories/home.ts` for temporary testing support, for example:
  - `HOME_RESURFACING_TEMPORARY_TEST_LOOKBACKS`
  - or `ENABLE_TEMPORARY_TEST_LOOKBACKS`
- Route all generation of the three temporary lookbacks through one helper, for example:
  - `temporaryTestLookbacksForSource(...)`

Removal expectation:

- A future cleanup should be able to remove the feature by deleting:
  - the three enum values in `lib/domain/home.ts`
  - the badge handling
  - the single helper / constant block
- The worker should avoid mixing these temporary lookbacks into unrelated logic paths any more than necessary.

### 4) Keep exact-anniversary reservation logic coherent

The existing 7-day holdback behavior should remain intact for exact anniversaries.

For this ticket:

- Preserve the current reservation behavior for:
  - `exact-year`
  - `exact-half-year`
- The temporary testing lookbacks do **not** need a 7-day reservation window.
- They are exact-offset test cards only; they should either match on that day or not exist.

This keeps the temporary logic simple and removable.

### 5) Keep cache/history behavior compatible

No schema change is required unless the worker finds a real compatibility issue.

Current DB columns store `lookback_kind` as text, so this should remain compatible after adding new enum values in the domain layer.

Worker should still verify:

- cached daily payloads parse correctly with the expanded enum
- history writes still succeed for the new temporary kinds

## Implementation plan

### A. Tighten the date/lookback helpers

In `server/db/repositories/home.ts`:

- add `yearsAgoBetween(sourceDate, forDate)` helper
- add `temporaryTestLookbacksForSource(sourceDate, forDate)` helper
- update `lookbackBadge(...)`
- update `exactLookbacksForSource(...)` only if needed for shared structure; otherwise keep yearly/half-year exact logic separate and let the new temporary helper handle test offsets
- update `shouldBuildWeekYearCandidate(...)` so it rejects current-year sources

### B. Extend the domain contract

In `lib/domain/home.ts`:

- extend `resurfacingLookbackKindSchema` with:
  - `exact-week-test`
  - `exact-month-test`
  - `exact-quarter-test`

No card-layout changes are required for this ticket.

### C. Update candidate generation

In `selectResurfacingCard(...)`:

- for each source family, generate candidates in this order:
  1. existing exact lookbacks
  2. temporary exact test lookbacks
  3. `week-year` if eligible and not reserved

Important:

- temporary lookbacks are exact candidates, not non-exact candidates
- they should therefore bypass history penalties in the same way other exact candidates do

### D. Keep scoring centralized

In `HOME_RESURFACING.score`:

- add explicit named values for:
  - `exactWeekTest`
  - `exactMonthTest`
  - `exactQuarterTest`

The worker should keep the relative ordering easy to reason about and avoid magic numbers in candidate builders.

### E. Verify behavior with focused checks

The worker should verify the logic with local targeted checks before handing off:

1. current-year source does not produce `week-year`
2. prior-year source in the current week can still produce `week-year`
3. `sourceDate === addDays(forDate, -7)` produces `1 week ago`
4. `sourceDate === addMonths(forDate, -1)` produces `1 month ago`
5. `sourceDate === addMonths(forDate, -3)` produces `3 months ago`
6. exact anniversaries still suppress broader `week-year` candidates when within the reservation window

Use small targeted tests if there is already a suitable pattern. If there is no nearby test pattern, keep verification minimal and focused rather than introducing a large new test harness.

## Acceptance criteria

- `This week, N years ago` never appears for a current-year source.
- `week-year` still works for valid prior-year sources in the current week.
- The resurfacing engine can surface exact-offset test candidates for:
  - 1 week ago
  - 1 month ago
  - 3 months ago
- The temporary test lookbacks are centralized and easy to delete later.
- Existing exact-anniversary holdback logic remains intact for yearly / half-year exact resurfacing.
- Cache/history persistence continues to work with the expanded lookback kinds.

## Notes for the worker

- Keep this ticket scoped to resurfacing logic only. Do not expand it into broader Home layout/UI redesign work.
- Read `server/db/repositories/home.ts` carefully before editing; most of the behavior is already centralized there.
- The bug is a logic bug, not a rendering bug. Fix the date-family rules first.
