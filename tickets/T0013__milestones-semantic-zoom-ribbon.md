# T0013 — Milestones: Semantic Zoom + Ribbon Stripes

## Goal

Implement a “Semantic Zoom” interactive Milestones timeline that:

- Renders a **continuous serpentine ribbon** (non-hierarchical) across years.
- Dynamically **compresses/expands each year node** based on narrative density.
- Supports **parallel phase overlaps** by splitting the ribbon into up to **3 stripes** with smooth split/merge transitions.

This ticket focuses on **strict rendering rules** + the data/schema additions required to support them (event categories + default “Born” event).

## Context (existing code)

- Route: `/app/milestones` → `app/pages/app/milestones.vue`
- Canvas: `app/components/milestones/MilestonesCanvas.vue`
- Data types: `lib/domain/milestones.ts` (currently no `category` field on events)
- Milestones DB repo: `server/db/repositories/milestones.ts`

## Clarifications Needed (answer before implementation)

1) **Phase End Boundary**
   - Spec mentions: State A/B require “no phase starts/ends in this year”, but State C triggers on “Phase Start boundary”.
   - Question: Should a **phase end** in a year also force **State C** (expanded micro-timeline) for that year?

### Clarification Resolved (user decision)

- Phase **starts and ends** both force **State C** for that year.

## Planner Recommendation (defaults if not specified)

### Phase starts vs ends

- Recommend: **Any boundary (phase start OR phase end) triggers State C** for that year.
  - Reason: boundaries are “semantic transitions”; month-level context is where the user understands *when* a phase began/ended.
  - UX: add **Start** signpost as specified, and optionally add a symmetric **End of [Phase]** signpost (or a smaller “end marker” variant) so end boundaries aren’t “invisible”.
  - If this creates too many expanded years: allow a narrow exception (optional) where an end that lands on **Dec** may be treated as “no boundary inside the year”, but only if you explicitly want fewer expansions.

## Rendering Rules (must match spec)

### 1) Ribbon Architecture (the track)

- Base: constant-height neutral grey ribbon with tight smooth curves.
- Active phases: phases are non-hierarchical; when active they color the ribbon.
- Overlaps: if **N phases overlap**, split ribbon height into **N parallel horizontal stripes** (equal thickness), with **max N = 3**.
- Separators: stripes separated by **1–2px neutral gap**.
- Transitions: **smooth split/merge**; no right-angle cuts (prefer bezier/SVG path continuity).

### 2) Year Node States (“Semantic Zoom”)

Every year must render in **exactly one** of:

**State A — Empty (Transit)**
- Condition: `events.length === 0` AND no phase starts/ends in this year.
- Render: a **vertical line marker** (“tick”) centered on the ribbon.
  - Height: **exactly the ribbon height** (the full constant-height ribbon, even when split into stripes).
  - Style: neutral grey so it reads cleanly even when stripes are present.
- Hover: minimal tooltip showing Year / Age.

**State B — Single Event (Compact Pill)**
- Condition: `events.length === 1` AND no phase starts/ends in this year.
- Render: compact event pill anchored to a **pin marker** at the year position:
  - Base marker: the same **vertical tick** as State A.
  - Pin head: add a small dot on top of the tick so it reads like a “pin”.
- Content: ONLY `[Emoji] [Title]`.
- Constraint: do NOT render internal 12 months.

**State C — Expanded View (12-Month Micro-Timeline)**
- Condition: `events.length >= 2` OR year contains a phase start boundary (plus clarification above re: phase end).
- Render: large pill/container visualizing full 12-month span.
- Internal rendering:
  - Plot the 12 months evenly as **vertical tick markers** (same visual language as State A).
    - Tick height equals the ribbon height.
  - For any month containing events: keep the tick and add a small dot on top (a “pin head”).
  - Render the event label `[Emoji] [Title]` as a compact pill offset vertically from that pin, connected via a thin line to the pin head/tick.
  - If multiple events share a month: arrange shoulder-to-shoulder horizontally in ascending date order.

#### Label placement + truncation (updated)

- Each month node uses **exactly one** of these vertical space modes:
  1) **Dot-only**: empty month → dot (and optional thin connector line if the design uses it)
  2) **Dot + labels below**: default for months with events
  3) **Dot + labels above and below**: use when needed to reduce collisions; alternate labels between above/below while preserving ascending date order (stable + deterministic)
- Long labels must truncate with an **ellipsis suffix** (`…` / `...`) and never overflow their allocated lane.

#### Visual placement (planner intent)

- The year segment always remains part of the same continuous serpentine ribbon; “State C” does **not** create a separate sub-track.
- In State C, the “12-month micro-timeline” is a single expanded container centered on the ribbon for that year, with:
  - month ticks aligned horizontally across the year span
  - event labels rendered as compact pills offset vertically (below by default; above+below when needed) and connected down/up to the month dot via a thin vertical line

#### Visual distinction: phases vs events

- **Events**:
  - Use emoji-prefixed compact pills (`[Emoji] Title`) anchored to **pin markers** (tick + dot head).
  - Default placement below the ribbon; use above+below only when collision rules require it.
- **Phase signposts**:
  - Use “Start of …” / “End of …” signpost pills that are **not emoji-prefixed** and not styled like event pills.
  - Include a small stripe-color cue (e.g., a tiny color swatch/left border matching the phase stripe) so users can associate the signpost with the correct ribbon stripe at a glance.

### 3) Phase Signposts & Labels

- Phase titles are NOT event pills.
- Phase start signpost:
  - When a phase starts (and triggers State C), render floating pill label near that exact month: `Start of [Phase Name]`.
  - Anchor: connect signpost visually to the **newly created colored stripe** on the ribbon.
- Must handle up to 3 simultaneous starts.

#### Multiple phase starts (design decision)

- Render phase start signposts **stacked on one consistent side** (recommend above the ribbon), with small vertical offsets.
- Keep event labels defaulting **below** so signposts and event labels don’t compete for the same space.
- For 2–3 simultaneous starts in the same month:
  - stack signposts in stable order (by `phase.sortOrder`, then startDate, then title)
  - draw individual anchors to the correct stripe lane

#### Phase ends (mirroring starts)

- When a phase ends in a month, render an “End of [Phase Name]” marker/signpost variant anchored to the stripe that terminates.
- End markers may be visually lighter/subtle than Start markers, but must be unambiguous and not styled like event pills.

## Data Schema & Defaults

### Event Categories + Emoji

- Add optional `category` to milestone events (e.g., `career`, `relationship`, `health`, `milestone`, `none`).
- Map `category -> emoji`; emoji always prefixes event title in UI.
- If category missing: render with “no category” default (define emoji + styling).

### Event Photos (new requirement)

Events can have 0..N attached photos.

- Modal UX: add photo attachment UI to `app/components/milestones/EventModal.vue`:
  - “Add photos” uses the **same upload style/pattern** as `app/components/journal/JournalModal.vue` (prepare original + JPEG thumb, queue with progress, retry, and attach step).
  - Add an “Add from journal” option that lists the user’s existing photos already in R2/DB (journal media library) and attaches selected items to the event without re-uploading.
- Canvas UX: display attached photos on **hover** of an event label (small hovercard/popover with thumbnails; allow opening the full image).
- Cache: reuse the existing approach (journal already does this):
  - serve endpoints set `Cache-Control: private, max-age=31536000, immutable`
  - append `?v=<createdAt>` (version tag) to URLs when rendering thumbs/originals so updates bust cache

Planner proposal for persistence:
- Reuse existing user-scoped `media` objects and attach them to milestone events by reference.
- Add a join table, e.g. `milestone_event_media(user_id, event_id, media_id, sort_order, created_at)`.
- Add endpoints parallel to journal:
  - `GET /api/milestones/events/[id]/media`
  - `POST /api/milestones/events/[id]/media` (attach existing `mediaId` OR attach newly uploaded `(mediaId, originalPathname, thumbPathname)` after validating blob heads)
  - `DELETE /api/milestones/events/[id]/media/[mediaId]`
- Add a library endpoint for “Add from journal”, e.g.:
  - `GET /api/media/library?source=journal&limit=...` (paginate, most-recent-first)

### Default “Born” Event

On new user timeline initialization, create:

- Title: `Born`
- Age: `0`
- Month: `1` (Jan)
- Category: `milestone` (or equivalent)

Implementation detail to decide:
- Seed at “first milestones load” (server-side if empty), or
- Seed at “user creation/demo creation” (preferred if a user bootstrap step exists).

## Implementation Plan (high-level)

1) **Define spec-level helpers**
   - Year → state (A/B/C) evaluation.
   - Month bucketing of events and stable ordering rules.
   - Phase overlap computation per month segment with stable stripe ordering (likely by `phase.sortOrder`, then startDate).

2) **Canvas rendering changes**
   - Represent ribbon as SVG (or equivalent) supporting split/merge via bezier paths.
   - Render year nodes with strict state selection.
   - Implement month micro-timeline (State C) + collision layout for same-month events.

3) **Phase signposts**
   - Render start signposts anchored to stripe segment at the correct month position.
   - Handle 2–3 simultaneous starts via stacked signposts + per-stripe anchors.

4) **Data model + persistence**
   - Extend `lib/domain/milestones.ts` + DB schema + API payloads to include `event.category`.
   - Add milestone-event media attachments (schema + endpoints) and wire `EventModal.vue` to upload/select photos.
   - Add/confirm seeding of default `Born` event when a timeline is empty.

5) **UX/QA**
   - Hover tooltips for State A (Year/Age) and month nodes.
   - Verify behavior for:
     - no events, one event, many events
     - phase overlaps (1/2/3)
     - multiple events in a single month
     - multiple phase starts in same month

## Acceptance Criteria

- Each year renders in **exactly one** of the three states; no ambiguous blends.
- Ribbon correctly splits into 1–3 stripes with visible neutral separators and **smooth** transitions.
- State C shows 12 months; State A/B never show months.
- Multiple events in same month are horizontally ordered by date and remain readable (with truncation rules if needed).
- Phase start signposts render for phase starts and anchor to the correct stripe.
- Event category + emoji mapping works everywhere event labels appear.
- Event modal supports attaching photos (upload + “add from journal”), and timeline hover shows attached photos via cached thumb/original URLs.
- New timelines automatically include a “Born” event.

## Non-goals (explicitly out of scope unless discovered necessary)

- Redesigning the right panel UI (`app/components/milestones/MilestonesRightPanel.vue`) beyond what’s required to support categories.
- Adding heavy styling/formatting lint rules unrelated to Milestones.
