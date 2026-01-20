# Ticket T____ — <title>

Type: ui|api|ui+api
Created: YYYY-MM-DD HH:MM

## User Summary

- <1–4 bullets describing intent and expected UX/behavior>

## Worker Instructions

### First read (once)

- Read `STRUCTURE.md` once to find the right files quickly (don’t reread every turn).

### Scope

- Things that need to be done:
  - <concrete task>
  - <concrete task>

### Acceptance criteria

- [ ] <objective behavior check>
- [ ] <objective behavior check>
- [ ] UI: interactivity checks to perform via Playwright MCP (if UI)
- [ ] Optional: Playwright tests to run (only if explicitly required)

### Plan

- <step 1>
- <step 2>

### Commands

- Always: `pnpm -s gate`
- If Playwright tests are required: `RUN_PW_TESTS=1 pnpm -s gate:ui T____`

### Notes / unknowns

- Assumptions that must be confirmed (max 3):
  - <…>
