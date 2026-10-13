# Ticket T____ — <title>

Type: ui|api|ui+api
Created: YYYY-MM-DD HH:MM

<!-- Planner: delete guidance comments and unused optional sections. Lifecycle, splitting and
blocker rules are in tickets/README.md; engineering and testing rules are in AGENTS.override.md.
Do not restate them here. -->

## Status

<≤200 words, for the human: outcome so far; current phase and next action; evidence summary;
remaining risks; BLOCKED: affected work, owner and unblock condition; decisions needed>

## User Summary

- <1–4 bullets: the problem and the intended observable outcome>

## Worker Instructions

### Scope

- In: <bounded deliverable>
- Out: <adjacent work a worker might reasonably drift into, explicitly excluded>

### Decisions and dependencies

<!-- Required for ui tickets (browser verification); otherwise optional. Ask the developer
before writing the ticket. Settled decisions are not reopened unless new evidence invalidates their
reason; escalate that conflict instead. -->
- Settled: <decision — reason — approver/source>
- Settled (ui tickets, required): Browser verification — <none | runtime | visual> — developer, <date>
- Open: <question — decision owner — affected criterion/phase>
- Prerequisite: <required input — owner — how readiness is shown — work that can proceed meanwhile>

### Owners and contracts

- <path + symbol/heading — responsibility; invariant to preserve or intended contract change>
<!-- Link existing contracts (docs, `Invariants:` comments) instead of restating them. For backend
work, list the concrete scenarios found by tracing AGENTS.override.md §Backend reliability
(the specific race, retry or partial failure), not the generic checklist. -->

### Acceptance criteria

- [ ] A1: Given <condition>, when <action>, then <observable result>.
- [ ] A2: Under <relevant failure or boundary>, <required outcome>.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | <focused command or inspection target; why it is sufficient> | Pending |

<!-- Worker: record the result, revision/environment and evidence location. For inspection,
cite paths/symbols and reasoning. Mark each as passed, failed, blocked or not run, with the
reason; "implemented, external verification pending" is not done. -->

### Development plan

1. <small coherent implementation step>
2. <verification and handoff>

<!-- Phased tickets: name the current phase, each phase's dependencies, criterion IDs and exit
condition; keep future phases brief or link their tickets. -->
