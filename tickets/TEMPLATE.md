# Ticket T____ — <title>

Type: ui|api|ui+api
Created: YYYY-MM-DD HH:MM

## User Summary

- <1–4 bullets describing intent and expected UX/behavior>

## Worker Instructions

### Acceptance criteria

- [ ] <objective behavior check>
- [ ] <objective behavior check>
- [ ] UI: interactivity checks to perform via Playwright CLI (if UI; launch headed at 1536×768 with `./scripts/agent pw-open <slot>`; if the slot lands on `/login`, authenticate it once with `./scripts/agent pw-login <slot>`)
- [ ] Optional: automated UI quick-check to run (only if explicitly required)

### Development Plan

- <step 1>
- <step 2>

### Critical Notes

- Add any information here that can save time and guide the worker agent. You can be detailed here. 

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. If failed, ENSURE that you work on the solution till the command passes. ONLY give up if you've failed after 2 loops and share a detailed bug report.
- Optional (only if explicitly required by the ticket): `pnpm -s gate T____ --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running (for user review): `./scripts/agent dev <slot>` (do not close dev terminal)
  - Run `pnpm -s gate` (optional quick UI check when needed: `pnpm -s gate T____ --ui-check --base-url http://127.0.0.1:31XX`)
  - Use Playwright CLI + dev logs/console checks and iterate until resolved/accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary + important updates + PR link, and ask user to review/merge
