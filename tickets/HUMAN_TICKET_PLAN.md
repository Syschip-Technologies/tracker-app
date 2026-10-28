# Ticket plan (human-maintained)

Agents seeded this file on 2026-10-28. Edit it freely; it is the plan, and each ticket's Status block holds the details.

**How to read it**
- A **phase** is a set of tickets that can run in parallel. It starts when everything on its `after:` line is done,
  so phases without a shared `after:` run side by side.
- A **⛔ blocker** is human or external work that gates phases.
- Each line is one ticket: `[ ] T00xx short name: part + part + part`.
- Marks: `[ ]` open · `[~]` in progress · `[x]` done · `(other slot)` being worked elsewhere.

```
NOW ────────────────────────────────┐
BILLING ──(⛔ providers, ⛔ Apple paid)┤
BRING-UP ───────────────────────────┴─(⛔ D-U-N-S)─▶ CANDIDATE ─(⛔ release + K24)─▶ BETA ─▶ PUBLIC ─▶ LATER
```

## Blockers

- ⛔ **D-U-N-S**: number arrives, then Apple organisation membership (K20) and the Play organisation account (K21)
- ⛔ **Apple paid**: Paid Apps agreement, banking and tax in App Store Connect
- ⛔ **Providers**: written answers from Cashfree, PayGlocal and Stripe India (T0041 provider re-evaluation)
- ⛔ **Release**: explicit owner instruction to release, plus K24 (GitHub Pro, then `main` protection)

## NOW (after: nothing)

- [~] T0050 journal moment to Story: save from journal + show in Story (other slot)
- [~] T0051 7-day free trial: lands after T0050 + preview migrations 0058/0059 (other slot)
- [ ] T0036 device checks: iOS TestFlight push + cold-start/signed-out taps + opt-out/account switch
- [ ] Media faststart (no ticket yet): faststart on upload + backfill of 8 videos (needs owner go)
- [ ] T0044 early prep (optional): landing copy approval + demo account + iOS screenshots
- [ ] Housekeeping: archive T0029 and T0029_part2 (done locally; their remaining checks live in T0034)

## BILLING (after: ⛔ Providers for web, ⛔ Apple paid for iOS)

- [ ] T0041 web billing: sandbox purchases + RevenueCat bridge/webhooks + cancel/refund
- [ ] T0034 activation: store products + RevenueCat offerings + sandbox qualification per channel

## BRING-UP (after: nothing; billing switches wait for BILLING)

- [ ] T0035 production: billing secrets/switches + D1 gates + email hook + rate limit + account move
- [ ] T0037 backups: enable workflows once on `main` + auth backup data check + billing reconcile

## CANDIDATE (after: BILLING, BRING-UP, ⛔ D-U-N-S)

- [ ] T0046 store candidates: signed prod builds + packaged checklist + store setup + TestFlight/Play tracks
- [ ] T0036 Android: binary default + packaged checks
- [ ] T0047 release gate: B3 on the release branch (after T0034 and T0046)

## BETA (after: CANDIDATE, ⛔ Release)

- [ ] T0045 stage 4: external TestFlight + Play closed track + production web + weekly triage

## PUBLIC (after: BETA)

- [ ] T0044 brand surfaces: landing refresh + store screenshots/text + Cashfree checkout branding
- [ ] T0045 stage 5: App Store submission + Play promotion + observe production

## LATER (after: PUBLIC; not in v1)

- [ ] T0033 voice dictation: revisit the unlanded w4 branch
- [ ] T0048 social: profiles + avatar/banner kit
