# Ticket T0027 - Dev view for 31 July 2026 resurfacing card

Type: ui
Created: 2026-08-01

## User Summary

- Add a small development-only page for inspecting the real resurfacing card selected for 31 July 2026.
- Reuse the production resurfacing selection and card component so the page tests actual behavior rather than a second fixture implementation.
- Keep the route unavailable outside development and avoid changing seen/history state while inspecting it.

## Worker Instructions

### Acceptance criteria

- [ ] `/dev/resurfacing-yesterday` is available only when `import.meta.dev` is true.
- [ ] The page loads the authenticated user's home payload through the existing `/api/home?forDate=2026-07-31` contract.
- [ ] When a resurfacing card exists, the page renders that exact payload with `HomeResurfacingCard` and its download control remains usable.
- [ ] Viewing the page does not call `/api/home/resurfacing/seen` or otherwise mark the card as seen.
- [ ] Loading, fetch failure, unauthenticated, and no-card states are explicit and compact.
- [ ] The page identifies the target date as `31 July 2026` and provides a link back to `/dev/resurfacing` for the fixture gallery.
- [ ] UI: verify the route and exported image with Playwright CLI only when requested by the user; launch through `./scripts/agent pw-open <slot>`.

### Development Plan

1. Add `app/pages/dev/resurfacing-yesterday.vue` with `ssr: false` and the same development-only `validate` guard used by `app/pages/dev/resurfacing.vue`.
2. Use `useFetch('/api/home', { query: { forDate: '2026-07-31' } })` for initial page data. Do not create another server API route because the existing endpoint already accepts and validates `forDate` before calling `fetchHomePayload`.
3. Render `payload.resurfacing` through `HomeResurfacingCard` without wiring its `seen` event to persistence. Keep source-opening behavior absent unless it can reuse an existing shared handler without adding page-specific complexity.
4. Add restrained development-page framing consistent with `/dev/resurfacing`: title, fixed target date, refresh action, gallery link, and compact loading/error/empty states.
5. Confirm production builds cannot enter the page through its route validation and that no production resurfacing logic is forked or modified.

### Critical Notes

- The requested date is deliberately fixed to `2026-07-31`, not computed from the browser clock. This keeps the test deterministic after 1 August 2026.
- `server/api/home/index.get.ts` already accepts `forDate` in `YYYY-MM-DD` form and passes it to `fetchHomePayload`; reuse it.
- This page uses the signed-in user's real data and daily resurfacing cache. A valid empty result should be shown as `No resurfacing card was selected for 31 July 2026`, not replaced with a fabricated fixture.
- Do not alter the existing `/dev/resurfacing` variant gallery or the resurfacing ranking/cache behavior for this ticket.
- Do not mark the card as seen merely by loading or scrolling this diagnostic page.

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. If it fails, continue resolving failures for up to two complete loops before reporting a blocker.
- Do not run Playwright unless the user explicitly requests UI verification.

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Keep the slot server available with `./scripts/agent dev <slot>`.
  - Run `pnpm -s gate` and resolve failures.
  - Sync again, resolve conflicts, then run `./scripts/agent pr <slot>`.
  - Report the PR link and concise verification summary.
