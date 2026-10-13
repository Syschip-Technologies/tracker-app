# Ticket T0019 — Journal status/tags system and composer redesign

Type: ui+api
Created: 2026-04-07 16:39

## User Summary

- Restructure `/app/journal` so the default card treatment is neutral cards with right-aligned colored metadata dots in the header instead of fully tinted cards.
- Move the current full-card color treatment behind a user setting named `Tint Journal Cards`, default off.
- Replace the current mood-only journal model with a configurable system of **Statuses** (multi-series, single select per series) and **Tags** (multi-select labels), with user management in Settings.
- Redesign the home journal surface as well so it can neatly display and edit all active status series, not just Mood.
- Redesign `JournalModal` into a shorter, wider composer with:
  - compact date header
  - two equal columns for summary and status/tag input
  - two large footer tiles (`Journal`, `Capture`)
  - rich text editor below for journal body
  - media grid below for capture
- Keep the experience fast, low-friction, and compatible with the existing home quick-journal and legacy day-entry data.

## Worker Instructions

### Acceptance criteria

- [ ] `/app/journal` day cards default to a neutral card surface and show metadata dots on the right side of the card header.
- [ ] Header dots represent selected status values and tags for the day, with tooltip labels on hover.
- [ ] Dot rendering uses a fixed cap of `4` visible dots and then a `+N` overflow indicator with tooltip for the hidden items.
- [ ] A new setting named `Tint Journal Cards` exists in Settings, defaults to off, and when enabled restores mood-based full-card tinting.
- [ ] Full-card tinting is driven only by the `Mood` status series; tags never tint the full card.
- [ ] Journal metadata moves from legacy mood-only state to:
  - `statusSelections` = one selected option per enabled status series
  - `tagIds` = multi-select tags
- [ ] Existing day entries with legacy `color` values automatically map into the default `Mood` series.
- [ ] Settings allows the user to manage:
  - status series presets
  - enabled status series
  - custom status series with at least two options
  - tag library with default tags plus custom tags
- [ ] Default status series templates are available:
  - `Mood`: Great / Okay / Challenging
  - `Energy`: High / Medium / Low
  - `Focus`: Deep / Normal / Diffuse
  - `Social`: Alone / Mixed / Social
- [ ] Only `Mood` is enabled by default for new users.
- [ ] Default tag library is available:
  - `Work`, `Health`, `Family`, `Friends`, `Exercise`, `Win`, `Challenge`, `Travel`, `Reflection`
- [ ] `JournalModal` is restructured into:
  - shorter header
  - two equal columns for summary and status/tags
  - bottom tiles for `Journal` and `Capture`
  - panel below that switches between rich-text journal editing and media grid
- [ ] `Journal` uses Nuxt UI `UEditor` with markdown string storage and debounced autosave.
- [ ] `Capture` shows a media grid where the add-media tile always remains last as new media is added.
- [ ] The add-media tile uses a split design with a vertical divider, centered `+`, `From Phone` on the left, and `From Computer` on the right.
- [ ] The `Capture` footer tile shows a circular media count badge when media exists.
- [ ] The `Journal` footer tile shows a presence indicator when long-form journal content is non-empty.
- [ ] Existing day save/load flows continue to work for:
  - summary
  - long-form journal entry
  - media
  - home journal compatibility
- [ ] The home journal card is redesigned to support the active status model:
  - all enabled status series are visible in a compact, readable layout
  - each active series can be selected/changed directly from home
  - the home card remains low-height and does not become a second full journal modal
- [ ] Home journal save state and optimistic updates continue to work with the new status payload.
- [ ] UI: verify in Playwright MCP (headed `1536×768`) on `/app/journal` that:
  - cards render with dots by default
  - setting toggle switches between dots and tint
  - modal layout matches the new structure
  - status/tag selection persists and reflects on cards
  - media add tile stays last after uploads

### Development Plan

1. Extend day-entry and preferences domain schemas to support journal status/tag configuration and day-level selections.
2. Add DB support for day-level status/tag selections on `days`, and wire repository/API reads/writes with legacy `color` compatibility preserved.
3. Add Settings support for:
   - `Tint Journal Cards`
   - a Journal metadata management flow for status series and tags
4. Redesign journal card rendering to support default dot mode, overflow handling, and tint-mode fallback.
5. Rebuild `JournalModal` into the new wide composer structure with separate summary and status/tag columns.
6. Replace the journal body textarea with `UEditor` using markdown content and debounced autosave.
7. Rework the media section into the new `Capture` panel while reusing the existing upload pipeline and keeping the add-media tile last.
8. Redesign the home journal card so it can show and edit all enabled status series cleanly.
9. Update legacy consumers and compatibility surfaces so the rollout stays coherent.

### Critical Notes

- This ticket is **decision complete**. Do not redesign the feature shape during implementation.

- **Setting name**
  - Use `Tint Journal Cards`.

- **Journal card default visual model**
  - Default card style remains neutral.
  - Right-aligned header dots are the primary day-level metadata signal.
  - Dot ordering:
    1. enabled status series in configured order
    2. tags in tag-library order
  - Dot cap = `4`.
  - Overflow = `+N`.
  - Each dot gets a tooltip with the label.
  - `+N` gets a tooltip listing the hidden labels.

- **Status model**
  - Use **multi-series** day status, not a single global status.
  - A day stores at most one selected option for each enabled series.
  - Series shape in preferences:
    - `id`
    - `label`
    - `source`: `preset` | `custom`
    - `enabled`
    - `options[]`
  - Option shape:
    - `id`
    - `label`
    - `swatch`
    - `sortOrder`
  - `swatch` must come from a **curated app palette**, not free-form hex entry. This keeps UI consistent and avoids unreadable custom colors.

- **Tag model**
  - Tags live in user preferences as a reusable library.
  - Tag shape:
    - `id`
    - `label`
    - `swatch`
    - `enabled`
    - `sortOrder`
  - Day entries store selected `tagIds[]`.
  - Tags are selected in the modal as quick-toggle chips, not dropdowns.

- **Default templates**
  - Status series presets:
    - `Mood`: Great / Okay / Challenging
    - `Energy`: High / Medium / Low
    - `Focus`: Deep / Normal / Diffuse
    - `Social`: Alone / Mixed / Social
  - Only `Mood` starts enabled by default.
  - Default tag library:
    - `Work`, `Health`, `Family`, `Friends`, `Exercise`, `Win`, `Challenge`, `Travel`, `Reflection`

- **Migration and compatibility**
- Existing legacy `color` must map to `Mood` automatically:
  - `green` → `Mood: Great`
  - `yellow` → `Mood: Okay`
    - `red` → `Mood: Challenging`
    - `neutral` → no mood selected
  - Do not leave old entries half-migrated in the UI.
  - Keep legacy `color` alive as a compatibility field during this ticket.
  - On save:
    - if `Mood` is selected, derive legacy `color` from Mood
    - if `Mood` is unset, set legacy `color = neutral`
  - This is required so home journal and other existing consumers do not break in this ticket.

- **Storage model**
  - Add two columns to `days`:
    - `status_selections_json TEXT`
    - `tag_ids_json TEXT`
  - Store compact JSON, not a new normalized relation layer.
  - `journalEntry` remains a string column and now stores markdown from `UEditor`.
  - Update:
    - `lib/domain/appData.ts`
    - `server/api/day/[date].put.ts`
    - `server/db/repositories/appData.ts`
    - any affected home/demo journal domain types
  - Use the SQL helper workflow if direct DB verification is needed; migrations will not auto-apply.

- **Settings UX**
  - Do not overcrowd the main settings pane with full inline builders.
  - In `OptionsModal`, add the journal controls under the existing `View` / Journal area:
    - `Tint Journal Cards` toggle
    - `Manage Statuses & Tags` action
  - `Manage Statuses & Tags` opens a dedicated nested modal or slideover.
  - That manager must support:
    - enabling/disabling preset status series
    - creating custom status series
    - editing option labels and swatches
    - creating/editing tags

- **Journal card tint behavior**
  - Tint mode is based **only on Mood**.
  - If `Mood` is missing, cards stay neutral even when other statuses/tags exist.
  - Month accordion counters remain mood-based in this ticket, sourced from Mood/derived color only.

- **Journal modal layout**
  - Keep the current date header concept, but reduce vertical height.
  - Main body above the footer becomes two equal columns:
    - left = day summary
    - right = active statuses + tags
  - Summary remains a standard text area.
  - Status series are rendered as compact dropdown/select rows, one row per enabled series.
  - Tags are rendered as selectable chip rows under statuses.

- **Footer tiles and panels**
  - Replace existing footer actions with two equal width tiles:
    - `Journal`
    - `Capture`
  - Default selected tile when modal opens: `Journal`
  - Selected tile uses primary styling.
  - `Journal` tile shows a small non-text icon/presence indicator when long-form content exists.
  - `Capture` tile shows a circular count badge when media count > 0.

- **Rich text editor**
  - Use Nuxt UI `UEditor` with `content-type=\"markdown\"`.
  - Store markdown back into `journalEntry`.
  - Autosave on debounce and flush on modal close.
  - Keep the editor background visually distinct from the upper summary/status region.
  - If ProseMirror duplicate-plugin issues appear, follow Nuxt UI guidance and add the required `vite.optimizeDeps.include` entries in `nuxt.config.ts`.

- **Capture panel**
  - Reuse the existing journal media upload pipeline and caching logic.
  - The add-media tile stays **last**, not first.
  - Existing media cards render before it.
  - The add tile uses:
    - left action label `From Phone`
    - right action label `From Computer`
    - vertical divider
    - centered plus icon

- **Cross-surface constraints**
  - Home journal must be upgraded in this ticket to support the active status series.
  - Home should support **statuses only**, not full tag editing. Tags remain journal-modal/page level to avoid overloading the home surface.
  - Home should display all enabled status series in a compact stacked control area below the summary field.
  - Home control type should stay fast and low-friction:
    - segmented chips for short 3-option series such as Mood / Energy / Focus / Social
    - no dropdown menus on the home card
  - If more than 3 status series are enabled, home shows the first 3 inline and an `Edit all` / `Add Details` path opens the full journal modal for the rest.
  - Existing journal search behavior should remain intact unless the new data shape requires additive indexing only.

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. If failed, ENSURE that you work on the solution till the command passes. ONLY give up if you've failed after 2 loops and share a detailed bug report.
- Optional UI check if needed during iteration: `pnpm -s gate T0019 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running (for user review): `./scripts/agent dev <slot>` (do not close dev terminal)
  - Run `pnpm -s gate` (optional quick UI check when needed: `pnpm -s gate T0019 --ui-check --base-url http://127.0.0.1:31XX`)
  - Use Playwright MCP + dev logs/console checks and iterate until resolved/accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary + important updates + PR link, and ask user to review/merge
