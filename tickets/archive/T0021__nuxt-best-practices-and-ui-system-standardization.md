# T0021 — Nuxt best-practices alignment and UI system standardization

## Summary

Run a full corrective pass across the app to align the codebase with the Nuxt best-practice guidance reviewed on 2026-04-17, while also standardizing the UI system so styling is token-driven, structurally consistent, and easier for future agents to maintain.

This is not a narrow bugfix ticket. It is a repo-wide cleanup and consistency pass with four linked outcomes:

1. align key app surfaces with Nuxt SSR/data-fetching/hydration/navigation guidance
2. modularize and simplify code where current structure works against those patterns
3. normalize styling around `main.css` design tokens and a smaller set of reusable UI conventions
4. leave behind a concise reference `.md` file describing the UI review/process standards that future agents can use

## Background

Nuxt guidance has already been reviewed and summarized in:

- `LLM/nuxt-best-practices-review-2026-04-17.md`

The repo `AGENTS.override.md` now includes a lean Nuxt-specific instruction section derived from that review. This ticket is the implementation pass that brings the app into alignment.

This work must stay pragmatic:

- fix patterns that materially improve SSR correctness, hydration stability, perceived performance, maintainability, or UI consistency
- do not churn files only to match style preferences with negligible product value

## Goals

### A. Nuxt best-practice compliance

Review the app against the Nuxt guidance already captured and bring it into alignment where doing so creates real gains.

Primary focus areas:

- initial route data loading
- hydration safety
- internal navigation semantics
- shared state ownership
- plugin/composable boundaries
- route-level metadata / middleware usage

### B. UI system standardization

Audit and normalize styling so that:

- existing design tokens in `app/assets/css/main.css` are reused first
- new tokens are added only when the value is truly reusable or semantically needed
- redundant color/value aliases are removed or consolidated
- styling decisions are more uniform across pages, modals, buttons, status treatments, cards, pills, etc.

### C. Structural cleanup / modularization

Where current files are too coupled or too large to support these patterns cleanly, modularize them. The goal is not arbitrary file splitting; it is clearer ownership and easier maintenance.

### D. Reusable standards document

Create a short reference markdown file that future agents can use when doing UI work or consistency reviews.

Recommended output file:

- `LLM/ui-system-standards-and-review-process.md`

This file should be concise, practical, and repo-specific.

## Scope

### In scope

- `app/pages/**`
- `app/components/**`
- `app/composables/**`
- `app/assets/css/main.css`
- `app.config.ts`
- any directly supporting `lib/domain/**` or `server/**` code needed to support SSR-safe data loading or cleaner ownership

### Out of scope

- changing product requirements unrelated to Nuxt alignment or UI consistency
- broad visual redesigns unless needed to make the system coherent
- backend/data model rewrites unless directly required for the page-data architecture

## Required workstreams

## 1) Nuxt page/data architecture audit and fixes

Audit all major routes and convert incorrect initial data-loading patterns to Nuxt-friendly ones where appropriate.

Target guidance:

- initial page data should generally use `useFetch` / `useAsyncData`
- `$fetch` should remain for user-triggered actions, mutations, and post-render refreshes

Known pages likely needing review:

- `/app` → `app/pages/app/index.vue`
- `/app/journal` → `app/pages/app/journal.vue`
- `/app/habits` → `app/pages/app/habits.vue`
- `/app/story` → `app/pages/app/story.vue`
- any related composables that currently wrap manual `$fetch` in `onMounted`

Expected result:

- initial page content becomes SSR-friendly where practical
- loading state and refresh behavior remain clear
- no unnecessary double-fetching patterns

Do not force everything into `useFetch` if the page needs more careful orchestration; `useAsyncData` is fine where control is needed.

## 2) Hydration-safety audit

Review the app for patterns that are likely to cause or risk hydration mismatches, including:

- browser-only APIs in render/setup paths
- time-dependent rendering in SSR paths
- random / non-deterministic values in render paths
- layout measurement or DOM-dependent logic evaluated too early
- side effects in root setup that should live in `onMounted`

Expected result:

- remove or isolate hydration-risk patterns
- prefer CSS/media-query solutions over client-only DOM branching when practical
- keep client-only work in the correct lifecycle

## 3) Internal navigation semantics audit

Audit internal navigation across the app and align to:

- `NuxtLink` or Nuxt UI `to="..."` for normal internal navigation
- `navigateTo()` only when navigation is imperative, event-driven, or middleware/redirect logic

Focus especially on:

- Home cards
- Sidebar and app shell
- auth flows
- any clickable headers/cards that are effectively links

Expected result:

- normal internal links use link semantics and get Nuxt prefetch benefits
- imperative navigation remains where it is actually warranted

## 4) Shared state and composable ownership

Audit shared UI/data state patterns and enforce cleaner ownership:

- `useState` / composables / stores for shared SSR-safe state
- no module-scope `ref()` singletons unless clearly safe and justified
- composables should be called in valid Nuxt/Vue contexts
- app plugins should only be used for true app-wide infrastructure concerns

Expected result:

- remove avoidable context misuse
- reduce accidental state leakage patterns
- simplify plugin usage where composables or utilities are enough

## 5) Design token audit and `main.css` cleanup

Perform a structured cleanup of `app/assets/css/main.css`.

Goals:

- consolidate redundant values and aliases
- prefer semantically meaningful token families
- keep token naming uniform
- separate token definitions from utility/shell classes cleanly
- remove stale or duplicate tokens that no longer serve a purpose

This should be done carefully. Do not break working surfaces by aggressively renaming tokens without updating all call sites.

Expected result:

- a more organized `main.css`
- reduced duplication
- clearer token families for surfaces, text, borders, states, and component-specific systems

## 6) Styling consistency audit across the app

Do a full UI consistency review for shared patterns such as:

- primary buttons
- secondary buttons
- modal shells
- modal footer action patterns
- card radii
- status pills
- selected tab states
- secondary action buttons
- inline chips / counters / mini-pills
- hover behavior
- shadows and borders

This should not be treated as “make everything identical.” It should produce a deliberate system:

- same class/variant language where components are intended to feel like the same family
- documented exceptions where a surface intentionally differs

Key requirement:

- standardize and verify obvious consistency pairs such as:
  - primary buttons match across routes unless intentionally scoped
  - secondary buttons follow one clear variant rule
  - modal shells share rounding / border / shadow rules
  - selected-state treatments are coherent across tabs and similar controls

## 7) Create the reusable standards/process markdown

Create:

- `LLM/ui-system-standards-and-review-process.md`

This file should include:

- the small set of UI conventions we want to preserve
- how to decide when to reuse an existing token vs add a new one
- how to decide when to use Tailwind classes vs `app.config.ts` vs `main.css`
- a practical UI consistency checklist for future reviews
- a short “common consistency pairs” list, e.g. primary/secondary buttons, modal shells, selected tabs, pills, mini cards

This should be concise and operational, not a design essay.

## Implementation guidance

### Prioritization

Do the work in this order:

1. establish the target standards
2. fix the architecture-level Nuxt issues
3. clean up token structure
4. standardize shared UI patterns
5. do a final review pass to catch drift and exceptions

### Modularity

Split logic when it materially improves the system. Examples:

- route-data composables with `useAsyncData` ownership
- shared button/pill/modal style helpers where repetition is currently error-prone
- moving repeated token selection logic out of large components

Do not split aggressively if it just creates indirection.

### Verification process

This ticket should include a deliberate UI verification pass across representative routes:

- `/app`
- `/app/journal`
- `/app/habits`
- `/app/story`
- `/login`
- major modal surfaces reachable from those routes

Use headed Playwright MCP and inspect consistency intentionally, not just for regressions.

## Deliverables

1. code changes aligning the app with the selected Nuxt best practices
2. a cleaned-up, better-structured `app/assets/css/main.css`
3. standardized shared UI patterns across buttons/modals/cards/selected states where appropriate
4. `LLM/ui-system-standards-and-review-process.md`
5. a concise summary of:
   - what patterns were changed
   - what was intentionally left alone
   - any follow-up work that should be handled separately

## Acceptance criteria

### Nuxt / architecture

- major app pages no longer rely on avoidable `onMounted` initial fetches for primary page data
- obvious hydration-risk patterns are removed or isolated correctly
- internal navigation uses link semantics where appropriate
- shared state and plugin/composable ownership is cleaner and SSR-safe

### UI system

- token usage is more consistent and redundant token drift is reduced
- `main.css` is more structured and semantically clearer
- shared UI families look intentionally aligned across the app
- obvious consistency mismatches are resolved

### Documentation

- `LLM/ui-system-standards-and-review-process.md` exists and is practical enough to guide future agents

## Notes

- Use `LLM/nuxt-best-practices-review-2026-04-17.md` as the source Nuxt guidance summary.
- This ticket is expected to involve meaningful repo-wide changes. Be systematic.
- Avoid cosmetic churn without product or maintenance value.
