# Ticket T0027 — Mobile My Story

Type: ui+api
Created: 2026-09-05

## User Summary

- Build the mobile My Story experience from Variant A's left-axis timeline, with compact and expanded density, parallel rails for overlapping phases, compressed empty periods, details, editors, Life Arc, and image-card sharing.
- Reuse the app's established mobile headers, fullscreen surfaces, sheets, controls, safe areas, typography, spacing, and semantic story colors; minor mockup geometry may change to preserve responsive behavior.
- Keep memories independent from phases, make explicit Save reliable across retries, preserve long content, and apply shared correctness fixes to web where required.
- Keep the desktop canvas design. Do not add the ribbon layout, public sharing, offline infrastructure, or a phase-memory ownership model.

## Worker Instructions

### Acceptance criteria

- [x] Mobile `/app/story` uses a newest-first, normal-flow left-axis timeline. It supports compact/expanded density, up to three parallel phase rails, stable same-date ordering, independent memory dots, named phase boundaries, and session-only expandable gap markers for two or more empty years.
- [x] Compact items show full wrapping titles and dates/ranges. Expanded items add bounded description and media previews without layout collisions. Density persists per account/device and preserves the visible item.
- [x] The root header, actions, Add sheet, loading/error/empty/example states, scrolling, bottom-tab clearance, status bar, and all responsive behavior use existing mobile owners and semantic tokens.
- [x] Memory and phase details use parent-preserving fullscreen surfaces. Back, Android Back, Edit, Delete confirmation, direct entry, resurfacing entry, Today compose, and return paths preserve the exact launching context without route replacement.
- [x] Shared mobile editors use explicit Save, no autofocus, 120-character titles, 2,000-character descriptions, safe-area footers, date/category controls, media selection/reorder/removal, unsaved-change confirmation, progress, retry, and partial-success recovery.
- [x] Ongoing phases may start on any past/current date on web and mobile. Date order, overlap, and boundary-density rules are enforced consistently.
- [x] Life Arc uses shared web/mobile calculations and existing birth-date/lifespan preferences, clearly labels estimated remaining life, supports year selection, and shows overlapping phases without implying exclusivity.
- [x] Share previews and sends a branded PNG card using the existing export and Capacitor/native sharing path. Cancellation is silent and failures are retryable.
- [x] Create retries cannot duplicate records; stale writes cannot overwrite newer records; optimistic rollback affects only the target record; category deletion and media attachment/order/cleanup preserve references and blob lifecycle.
- [x] Shared API changes remain backward compatible. No separate mobile storage, cover field, public URL, or phase-memory relationship is introduced.
- [x] Focused domain and component compilation checks cover timeline construction, overlap/gaps, Life Arc calculations, and the new mobile surfaces.
- [x] Playwright was intentionally skipped under the approved bounded-verification exception; native-only keyboard, Android Back, system bars, and Share remain device-verification items when requested.

### Development Plan

1. Establish shared story types, date/life calculations, mutation ownership, and pure mobile timeline construction. Keep route files as orchestration and retain the web canvas.
2. Stabilize account-scoped story loading, stale-response handling, targeted optimistic reconciliation, cache invalidation, and loading/empty/error separation.
3. Add compatible idempotent-create and revision-aware update contracts; make category deletion/reference clearing and relational multi-write operations atomic at the strongest supported database layer.
4. Correct shared phase semantics: any past/current start can be ongoing; ongoing synthetic “today” is not a persisted boundary; preserve the maximum-three-overlap and boundary-density policies.
5. Build the mobile root timeline, gap disclosure, density/search/year controls, Add sheet, loading/example/empty states, and responsive rail/card composition.
6. Build route-backed or parent-preserving memory/phase detail surfaces with media gallery, description, Edit, Share, Delete, and precise Back behavior.
7. Build shared explicit-save mobile editors, category management, media staging/reorder/upload progress, idempotent retry, partial-success recovery, and discard confirmation. Extend description preservation and ongoing semantics to web.
8. Build Life Arc from shared calculations and build branded image-card export/share from the existing export utilities.
9. Add focused tests, inspect changed contracts and themes, run the mechanical design detector, and perform one bounded visual correction pass only if useful.

### Critical Notes

- Visual authority: `design/screenshots/my-story.png` and Variant A in `design/mockups/story.html`. `design/mockups/story.md` describes an older layout and must be reconciled.
- Timeline spacing is content-sized, not proportional to elapsed time. Cards stay in document flow; rails occupy a separate gutter so text/media loading cannot collide.
- Two or more complete years without memory records or real phase boundaries collapse to one vertical-dots row. Crossing phases retain thin continuation rails. Jumping into a collapsed range expands it.
- Memories remain independent even when their date falls inside a phase. Rail geometry must never communicate ownership.
- Use the first ordered media item as the visual cover. Preserve selection order regardless of upload completion order.
- A Save runs as record persistence, media attachment, removals/order, then authoritative reconciliation. Retain the generated client UUID and created record ID across retries.
- If the record saves but media does not, say so and offer Retry or continue to the saved detail. Never create the record again.
- Cached data renders immediately and refreshes when stale. Older reads cannot replace newer mutation state. Timeline rows render progressively for large histories and search/year jumps reveal their target.
- Existing examples remain distinct from persisted records and retain irreversible cross-device dismissal behavior.

### Commands and Recursive Development

- Do not run the broad gate, production build, or an iterative browser loop during implementation unless explicitly requested.
- Use focused tests/checks for shared domain and API behavior. One final Playwright pass is optional and bounded.

### Verification record

- `node_modules/.bin/jiti tests/story-mobile-domain.test.ts` — 6/6 focused timeline, gap, overlap, phase-date, and Life Arc checks passed.
- Vue compiler parse/compile — all seven new mobile story components and `app/pages/app/story.vue` passed.
- Targeted TypeScript transpile — shared story domain/composables, repository, cache helper, and affected API handlers passed syntax diagnostics.
- `impeccable detect` — completed in degraded regex mode because optional HTML parser modules are absent; it reported no finding in the new My Story source. Existing generated assets and unrelated legacy files account for its findings.
- Playwright intentionally skipped under the approved bounded-verification exception.

### Landing process (PR-only)

- When explicitly asked to land, follow the repository slot/PR workflow and its required gates.
