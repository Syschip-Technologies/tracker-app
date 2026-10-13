# Ticket T0023 — Landing page reference redesign

Type: ui
Created: 2026-06-17 00:00

## User Summary

- Redesign the public root landing page (`/`) to replicate the reference landing page as closely as possible inside the Nuxt app.
- Use both references:
  - visual target: `LLM/references/all-my-days-v10.png`
  - structural/source target: `LLM/references/all-my-days-v10.html`
- Preserve the reference’s dark editorial mood: fixed nav, full-viewport hero, star-field canvas, hub-and-spoke story section, timeline block, feature rows, persona list, final CTA, and footer.
- Adapt only where needed for app correctness: Nuxt routing, existing fonts/assets, SSR safety, accessibility, and responsive behavior.
- This is a visual conversion ticket, not a product/app redesign ticket.

## Worker Instructions

### Acceptance criteria

- [ ] `/` visually matches `LLM/references/all-my-days-v10.png` closely at desktop width `1536×768`: section order, copy, spacing, colors, typography, rounded shapes, badges, dividers, placeholders, and overall dark tone.
- [ ] The HTML reference (`LLM/references/all-my-days-v10.html`) is used as the implementation source for exact markup, copy, CSS values, and script behavior, but the PNG is used as the final visual authority when there is a mismatch.
- [ ] `/` is implemented as Nuxt/Vue, not iframe/raw HTML injection, and does not break `/login`, `/pricing`, `/privacy`, `/terms`, or authenticated `/app` routes.
- [ ] The root page owns the reference-style nav and footer without double-rendering the existing shared `landing.vue` header/footer.
- [ ] CTA/link targets are app-correct: primary “Start Free” links go to `/login?tab=signup`, “Sign in” goes to `/login`, footer legal links go to `/privacy` and `/terms`, internal nav anchors scroll to page sections.
- [ ] Star-field canvas, nav scrolled state, reveal animations, and hub-spoke connector lines are implemented with browser-only Vue lifecycle code and cleaned up on unmount.
- [ ] Page is hydration-safe: no `window`, `document`, `canvas`, `IntersectionObserver`, `requestAnimationFrame`, layout measurement, random values, timers, or current-time values are used directly in the SSR render path.
- [ ] The page remains responsive and usable at common widths: desktop `1536×768`, tablet-ish `900px`, and mobile `390×844`.
- [ ] Reduced-motion users are respected: reveal/float/star motion should be disabled or substantially reduced under `prefers-reduced-motion: reduce`.
- [ ] UI verification: use Playwright CLI headed at `1536×768` with `./scripts/agent pw-open <slot> /`, then capture screenshots for `/` at desktop and mobile widths if the slot tooling supports viewport changes. At minimum, inspect desktop screenshot and console warnings.

### Scope

#### In scope

- Replace the current root landing page implementation in `app/pages/index.vue`.
- Use page-scoped components/functions inside `index.vue`, or extract small landing-only components if the page becomes hard to maintain.
- Add page-scoped CSS in `index.vue` for the reference-specific art direction.
- Use existing Nuxt Fonts setup for `IBM Plex Sans`, `Source Sans 3`, and `Outfit`; do not add Google `<link>` tags manually.
- Use existing public icon/logo assets only where they improve app fit; otherwise replicate the reference’s simple four-dot logo mark in CSS/HTML for visual fidelity.
- Add metadata with `useHead` if needed: title, description, and basic social preview fields.

#### Out of scope

- Do not redesign authenticated app pages.
- Do not redesign `/pricing`, `/privacy`, `/terms`, or the shared `app/layouts/landing.vue` layout unless a tiny compatibility fix is unavoidable.
- Do not add real app screenshots unless the user provides them. Keep the reference’s placeholder preview blocks unless replacing them is explicitly requested.
- Do not add analytics events, signup-flow changes, backend changes, or pricing changes.
- Do not introduce a new animation library for this ticket.

### Required implementation strategy

#### 1. Start from the reference, not the current page

- Treat `LLM/references/all-my-days-v10.png` as the visual source of truth.
- Treat `LLM/references/all-my-days-v10.html` as the conversion source of truth for copy, section structure, CSS values, SVG icons, and interaction behavior.
- The current `app/pages/index.vue` is structurally different and should not be incrementally tweaked into the new design.
- Convert the HTML into Vue template deliberately:
  - static repeated content can be literal markup where that preserves fidelity;
  - repeated data such as story nodes, feature rows, persona rows, and footer links may be arrays only if it reduces noise without changing output.

#### 2. Use a standalone root landing page

- Set the root page to avoid the shared landing layout:
  - `definePageMeta({ layout: false, ssr: true })`
- Reason: the reference already includes its own fixed nav and footer. Using `layout: 'landing'` will cause duplicate/global chrome and prevent close replication.
- Keep this decision local to `/`; do not alter the shared landing layout for other public pages.

#### 3. Preserve the reference section architecture

Implement these sections in this order, matching the PNG’s vertical rhythm and large editorial spacing:

1. `nav`
   - fixed top bar, transparent until scroll, blurred/dark after scroll.
   - logo text: `All My Days`.
   - nav links: `Why it's different`, `Timeline`, `Features`, `Who it's for`.
   - right actions: `Sign in`, `Start Free →`.
2. `hero`
   - full-height dark hero with star-field canvas.
   - headline: `Your life, visualized through time.`
   - body copy from the reference.
   - primary CTA, app download buttons, coming-soon note.
   - app preview placeholder and two floating badges.
   - match the PNG’s first viewport: the hero has substantial empty dark space, a left-aligned text block, and a large soft-edged preview panel on the right.
3. `story`
   - hub-and-spoke layout with six feature nodes around the central story statement.
   - dashed connector lines on desktop.
   - stacked/mobile fallback below `860px`.
   - in the PNG, the section reads as sparse and atmospheric: the central story headline is dominant; spoke cards are small and far apart; dashed connector lines are subtle.
4. `timeline`
   - two-column header/copy and large timeline placeholder.
   - match the PNG’s wide, low-contrast placeholder panel: this should feel like a calm visual block, not a bright product screenshot.
5. `features`
   - three alternating feature rows.
   - match the PNG’s staggered editorial composition: feature copy and preview blocks alternate, with generous vertical gaps and dark low-contrast preview panels.
6. `for`
   - three persona rows.
   - match the PNG’s single large rounded list container with three horizontal rows, left accent markers, small icons, and right-aligned tags.
7. `final CTA`
   - centered final conversion block.
8. `footer`
   - reference-style footer with logo, links, copyright, privacy line.

Do not reorder these sections during implementation. If something cannot be replicated cleanly, keep the reference structure and simplify the local detail, not the whole section.

#### 4. Map reference behavior into Vue safely

- Nav scroll:
  - use `ref(false)` for scrolled state.
  - add/remove `scroll` listener in `onMounted` / `onBeforeUnmount`.
- Reveal animations:
  - use `IntersectionObserver` in `onMounted`.
  - apply a class such as `.in` to `ref`-queried `.reveal` nodes.
  - disconnect observer on unmount.
- Hub-spoke connectors:
  - measure DOM only in `onMounted` and on `resize`.
  - update SVG line coordinates after the first render using `nextTick()` plus one `requestAnimationFrame`.
  - hide connector SVG on mobile as in the reference.
- Star-field:
  - initialize the canvas only in `onMounted`.
  - store the animation frame id and cancel it in `onBeforeUnmount`.
  - rebuild stars on resize.
  - for reduced motion, render either no animation or a static low-opacity star field.

#### 5. Typography and styling

- The reference uses:
  - display: `IBM Plex Sans`
  - sans: `Source Sans 3`
  - body: `Outfit`
- These fonts are already configured in `nuxt.config.ts`, so use CSS variables/classes instead of adding external font links.
- Keep reference-specific CSS page-scoped where possible:
  - CSS custom props like `--lp-bg`, `--lp-card`, `--lp-text`, `--lp-primary` are acceptable inside `index.vue`.
  - Do not move a large landing-only token system into `app/assets/css/main.css`.
- Keep the primary accent aligned with the reference’s current blue (`#3B82F6`) unless the app’s `--ui-primary` provides an equivalent. Fidelity to the reference is more important than reusing every app token here.
- Avoid Nuxt UI card/button defaults if they make the result less like the HTML. Plain `NuxtLink`, `button`, `div`, and inline SVG are acceptable for this landing page.

#### 6. App-context adaptations

- Link mapping:
  - `Start Free`, `Start Free →`, and final CTA primary: `/login?tab=signup`
  - `Sign in`: `/login`
  - `Privacy`: `/privacy`
  - `Terms`: `/terms`
  - `Features`, `Timeline`, `Who it's for`, `Why it's different`: same-page hash anchors.
- Keep app store buttons visually present, but do not imply live downloads if there are no launch links:
  - use non-navigating buttons/links with `aria-disabled="true"` or `href="#"` plus clear coming-soon copy.
  - Do not add fake App Store / Play Store URLs.
- Product name in this ticket should be `All My Days`, matching the reference.
- If there is a conflict between exact reference copy and current app naming, prefer the reference unless the route/action would become incorrect.

#### 7. Visual matching workflow

- Open `LLM/references/all-my-days-v10.png` before coding and keep it as the visual checklist.
- Use the screenshot to match:
  - dark background values and subtle section alternation;
  - the small fixed nav scale;
  - hero left/right balance;
  - blue italic headline treatment;
  - subdued placeholder preview panels;
  - large vertical spacing between sections;
  - narrow centered final CTA;
  - footer scale and muted contrast.
- Do not over-brighten the page. The PNG is intentionally low-contrast and atmospheric; only CTA blue and small accent tags should stand out strongly.
- Do not compress sections to fit more content above the fold. The screenshot shows a long landing page with generous breathing room.
- If the HTML produces a layout that technically works but does not match the screenshot’s proportions, adjust CSS toward the PNG.

### Development Plan

1. Open and study `LLM/references/all-my-days-v10.png`; note first-viewport proportions, section spacing, contrast, and major layout blocks.
2. Read `LLM/references/all-my-days-v10.html` fully enough to understand its CSS, section markup, and script behavior before editing.
3. Inspect current `app/pages/index.vue` and `app/layouts/landing.vue`; confirm the root page can be standalone with `layout: false`.
4. Replace `app/pages/index.vue` with a Vue/Nuxt implementation of the reference:
   - script setup for data arrays, DOM refs, lifecycle behavior, and metadata;
   - template for all sections;
   - scoped CSS for reference styling.
5. Convert the reference scripts into Vue lifecycle code:
   - nav scroll;
   - reveal observer;
   - connector line measurement;
   - star-field canvas.
6. Do a first visual pass in browser:
   - root page loads;
   - no duplicate landing header/footer;
   - first viewport resembles reference;
   - console has no hydration/runtime errors.
7. Tighten desktop fidelity against `LLM/references/all-my-days-v10.png`:
   - nav height/padding;
   - hero scale and gap;
   - preview card and floating badges;
   - section backgrounds and borders;
   - hub-spoke tile positions and connector line endpoints.
8. Tighten responsive behavior:
   - nav links hide on mobile;
   - hero becomes one column;
   - story nodes stack;
   - feature/persona rows become single column;
   - CTA buttons wrap cleanly.
9. Run the required checks and capture visual evidence.

### Visual thesis for the worker

The page should feel like a dark, refined life-archive product: quiet black/ink surfaces, sparse blue highlights, editorial type, a full-canvas first impression, and restrained motion that makes the page feel alive without becoming decorative clutter.

### Interaction thesis for the worker

- The hero star field gives the first viewport atmosphere.
- Sections reveal gently on scroll to add polish.
- The story hub-spoke connector lines should make the product feel integrated: journal, habits, mood, media, milestones, and timeline all converge into a life story.

### Critical Notes

- This ticket is primarily a high-fidelity screenshot-guided HTML-to-Vue conversion. Avoid “improving” the design with new sections, extra cards, alternative copy, or different information architecture.
- The PNG is the final design reference. The HTML is still critical because it contains the exact CSS/script implementation, but if the worker’s live page and the PNG diverge, correct toward the PNG.
- The reference currently contains placeholder preview blocks. Preserve those placeholders unless real screenshots are already clearly available and easy to use without scope creep.
- Be careful with SSR/hydration:
  - no random star generation during SSR;
  - no direct DOM measurement in setup;
  - no current-time-dependent rendered text.
- Do not use `setTimeout` as the main layout synchronization mechanism for connector lines. Prefer `nextTick`, `requestAnimationFrame`, and resize handling. A tiny backup pass is acceptable only if needed.
- If the reference has inline SVG icons, copy them into Vue markup rather than adding new icon package dependencies.
- Keep accessibility reasonable:
  - semantic `nav`, `section`, `footer`;
  - meaningful link text;
  - decorative SVG/canvas marked `aria-hidden`;
  - focus-visible states for CTAs and nav links;
  - sufficient color contrast.
- If exact animation causes performance issues, preserve visual layout fidelity first and reduce animation complexity second.

### Commands and Recursive Development

- Do not run `pnpm dev`; the slot/dev server is managed by the agent workflow.
- During development, use the slot dev server and Playwright CLI:
  - `./scripts/agent dev <slot>`
  - `./scripts/agent pw-open <slot> /`
  - `./scripts/agent pw <slot> snapshot`
  - `./scripts/agent pw <slot> console warning`
  - `./scripts/agent pw <slot> screenshot --filename=T0023-landing-desktop.png`
- Default gate before landing: `pnpm -s gate`. If failed, iterate until it passes. Only stop after 2 serious unsuccessful loops with a precise blocker report.
- Optional UI quick-check if useful for final confidence:
  - `pnpm -s gate T0023 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running for user review: `./scripts/agent dev <slot>`
  - Run `pnpm -s gate`
  - Use Playwright CLI screenshots/console checks and iterate until accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary, screenshot artifact paths, important implementation notes, and PR link.
