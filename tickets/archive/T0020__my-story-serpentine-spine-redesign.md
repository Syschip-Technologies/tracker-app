# Ticket T0020 — My Story serpentine spine redesign

Type: ui+api
Created: 2026-04-08 10:15

## User Summary

- Redesign `/app/story` to match the vertical center-spine reference in `LLM/screenshots/Gemini-–-direct-access-to-Google-AI-04-06-2026_04_25_PM.png`.
- Retain the existing right-side panel shell, but rebuild the main canvas around a vertical life spine with alternating event cards and phase ribbons that can overlap, branch, merge, collapse near event markers, and re-expand cleanly.
- Remove expected lifespan/expected age from the My Story setup and Settings; DOB is the only required setup input.
- Support two sectioning modes:
  - calendar decades like `2020s` (**default**)
  - age brackets like `20s`, `30s`
- Update event/phase flows so events support title, description, category, and media/capture; phases remain structural.
- Remove Plans from My Story in this ticket.

## Worker Instructions

### Acceptance criteria

- [ ] `/app/story` main canvas is redesigned around a vertical center spine, with today at the top and older periods below.
- [ ] The right-side My Story panel shell and resizing behavior are retained, but its content is updated for the new canvas and no longer includes Plans.
- [ ] My Story setup requires only DOB; expected lifespan / expected age is removed from:
  - setup screen on `/app/story`
  - Options modal
  - preferences schema and related UI
- [ ] Default sectioning mode is calendar decades (`2020s`, `2010s`, etc.).
- [ ] A user-selectable alternate sectioning mode exists for age brackets (`20s`, `30s`, etc.), derived entirely from DOB.
- [ ] Section headers are collapsible and visually read as dividers/accordions, with clear horizontal continuation lines or an equally strong divider treatment.
- [ ] A compact right-edge quick-nav dial/menu exists for section jumping; navigating to a collapsed section auto-expands it.
- [ ] Events render on alternating sides of the spine, but use staggered vertical placement for better space efficiency while preserving clear chronological order.
- [ ] Event cards support media-first layouts:
  - single image
  - multiple-image collage
  - text-only
- [ ] Clicking event media opens a fullscreen slideshow/lightbox.
- [ ] Phase start is indicated by a centered tag-like marker near the start boundary.
- [ ] Phase ribbons/rails support multiple simultaneous active phases with elegant split/merge behavior.
- [ ] Hovering a phase ribbon shows a tooltip with phase title and date range.
- [ ] Phase ribbons visually collapse and re-expand around event markers so the spine remains legible.
- [ ] Event cards do not use the old top pills; phase-start tags carry that role instead.
- [ ] Event modal supports:
  - title
  - description
  - category
  - media/capture attachment
- [ ] Phase modal remains structural and supports the new view requirements without adding event-like media behavior.
- [ ] Plans are removed from the My Story route, right panel, data loading, and modal entry points.
- [ ] Existing home / deep-link entry points into My Story continue to work for create-phase and create-event flows.
- [ ] UI: verify in Playwright MCP (headed `1536×768`) on `/app/story` that:
  - the vertical spine matches the intended reference direction and density
  - alternating event layout remains chronologically readable
  - overlapping phases render as coherent branching ribbons
  - section collapse / quick-nav works
  - event media slideshow opens and closes correctly

### Development Plan

1. Remove lifespan/expected-age assumptions from My Story preferences, setup UI, Options modal, and story page state; keep DOB as the only setup requirement.
2. Remove Plans from the My Story domain flow:
   - right panel tabs/sections
   - story page loading/wiring
   - plan modal entry points
   - any canvas interactions specific to plans
3. Study and port the archived ribbon continuity logic from `origin/archive/serpentine-milestones-view`, especially:
   - `app/components/milestones/MilestonesCanvas.vue`
   - `lib/domain/milestones.ts`
   - milestone media handling patterns where relevant
4. Replace the current year-row canvas model with a vertical spine layout model and corresponding story layout helpers.
5. Implement decade/age section grouping, collapse state, and the right-edge quick-nav dial/menu.
6. Rebuild event rendering for alternating/staggered cards and media collage handling, including fullscreen slideshow behavior.
7. Rework phase rendering into vertical ribbons/rails with split/merge transitions, centered phase-start tags, and hover tooltips.
8. Update event and phase modals plus story API/domain types to support the new category/media requirements and the removed Plans flow.
9. Rewire the retained right-side panel to the new story model and validate all creation/edit entry points.

### Critical Notes

- This ticket is decision complete. Do not redesign the feature shape during implementation.

- **Reference target**
  - Use `LLM/screenshots/Gemini-–-direct-access-to-Google-AI-04-06-2026_04_25_PM.png` as the visual reference for:
    - central vertical spine
    - alternating event layout
    - centered phase-start markers
    - section title/divider rhythm

- **Archived implementation reference**
  - The worker should reference `origin/archive/serpentine-milestones-view` thoroughly.
  - Treat the archived `MilestonesCanvas` implementation as the primary source for:
    - phase continuity logic
    - overlap split/merge behavior
    - stripe/ribbon routing
    - event density handling ideas
  - Do **not** copy the old horizontal serpentine layout directly. Reuse the geometry principles, but rebuild the layout around a **vertical** spine.

- **High-leverage product decisions already made**
  - Remove Plans from My Story in this ticket.
    - Reason: Plans dilute the timeline’s narrative clarity and do not help the user reach the intended “life archive” value.
  - Do **not** allow media directly on phases without an event.
    - Reason: phases should stay structural.
    - Important memories should remain events, which keeps the model cleaner and more intuitive.
  - Keep calendar decades as default.
    - Reason: it is more broadly legible than age bands on first use.
    - Age bands remain available as a deliberate alternate mode.

- **DOB-only setup**
  - Remove expected lifespan / expected age from:
    - preferences schema
    - `/app/story` setup card
    - `OptionsModal`
    - any right-panel “life progress” logic that depends on expected lifespan
  - If any life-progress visualization currently depends on expected lifespan, remove it in this ticket rather than inventing a replacement.

- **Sectioning model**
  - Two sectioning modes:
    - `calendar` → decade sections such as `2020s`
    - `age` → age-bracket sections such as `20s`
  - Calendar mode remains default for new and existing users.
  - Section labels appear at the top of each section block and act as accordion headers.
  - Section dividers should feel editorial and structural, not glassmorphic badges.

- **Events**
  - Events support:
    - `title`
    - `description`
    - `category`
    - `media`
  - Event categories should remain explicit and structured. Reuse the milestone-category approach from the archived branch where useful, but rename/re-scope for My Story if needed.
  - Event cards should aggressively manage information load:
    - prefer larger media when available
    - support compact collage layouts for multiple images
    - do not align every alternating card to a strict mirrored baseline
    - vertical staggering is allowed as long as chronological reading remains obvious

- **Phases**
  - Phases remain structural ribbons:
    - `title`
    - `description`
    - `startDate`
    - `endDate`
    - `colorKey`
  - A centered phase-start label/tag appears just before the ribbon begins.
  - There are no event-style pills on top of event cards.
  - Hovering the ribbon itself must show:
    - phase title
    - start date
    - end date or ongoing state
    - optional short description if it fits cleanly
  - Multiple active phases must be supported with clear branching and joining behavior.
  - Ribbon collapse/re-expand near event markers should read as intentional geometry, not accidental clipping.

- **Right panel**
  - Retain the existing right-side shell and resizing behavior already present on `/app/story`.
  - Remove plan-specific tabs/sections/actions.
  - Keep the right panel focused on:
    - current section / current year context
    - phases
    - events

- **Modal scope**
  - `EventModal` must be extended for category + media/capture support.
  - `PhaseModal` should stay simpler and structural.
  - There is no new “phase media” or “phase cover” concept in this ticket.

- **Data / schema expectations**
  - Current story domain uses:
    - phases
    - events
    - plans
  - This ticket should remove plan usage from the live My Story flow.
  - Update DB/domain/repository naming and payload shaping only as far as needed to support:
    - phase ribbons
    - event category
    - event media
    - DOB-only setup
  - If archived milestone media support is still missing from current story schema/repo, add the equivalent story-event media relation and endpoints in this ticket.

- **Suggested implementation split**
  - Layout math and routing logic should live in a dedicated story layout/domain helper, not inline in the page.
  - Event-card/media rendering should be separated from spine/ribbon geometry.
  - Section collapse/jump state should be view state, not a persisted server preference unless already justified by current patterns.

- **Compatibility**
  - `/app/milestones` legacy route should continue to land on the My Story experience if that redirect currently exists.
  - Home entry points that open My Story composers must still work after plans are removed.

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. If failed, ENSURE that you work on the solution till the command passes. ONLY give up if you've failed after 2 loops and share a detailed bug report.
- Optional UI check if needed during iteration: `pnpm -s gate T0020 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running (for user review): `./scripts/agent dev <slot>` (do not close dev terminal)
  - Run `pnpm -s gate` (optional quick UI check when needed: `pnpm -s gate T0020 --ui-check --base-url http://127.0.0.1:31XX`)
  - Use Playwright MCP + dev logs/console checks and iterate until resolved/accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary + important updates + PR link, and ask user to review/merge
