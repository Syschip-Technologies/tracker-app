# Ticket T____ — <title>

Type: ui|api|ui+api
Created: YYYY-MM-DD HH:MM

## Status

<≤200 words, kept current: outcome so far · verified evidence · remaining risks · decisions needed from the human>

## User Summary

- <1–4 bullets: intent and expected behavior>

## Worker Instructions

### Acceptance criteria

- [ ] <objective, observable behavior check>
- [ ] <objective, observable behavior check>

### Minimal tests

- <the focused check(s) that prove the critical behavior, or "inspection only" with the reason>
- Browser checks only for runtime errors or interaction behavior, or when the user asks (`./agent pw-open <slot>`).

### Development Plan

- <step 1>
- <step 2>

### Critical Notes

- <owners, contracts, invariants, traps; link docs/ or `Invariants:` comments instead of restating them>

Landing (sync, `pnpm -s gate --dev`, PR) runs only when the user asks; the worker override defines it.
