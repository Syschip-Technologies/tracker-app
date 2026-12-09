# Ticket plan

Owner-maintained. Tickets in a section run in parallel; the ⛔ line must be done before the section starts.

## Now
- T0051 7-day trial: lands after preview migrations 0058/0059 (other slot)
- T0036 iOS checks: TestFlight push + cold-start taps + opt-out and account switch
- T0044 prep: landing copy approval + demo account + iOS screenshots
- T0029, T0029_part2: archive them; their remaining checks live in T0034

## Billing
⛔ Provider answers (Cashfree, PayGlocal, Stripe) + Apple paid apps agreement
- T0041 web billing: sandbox purchases + RevenueCat bridge + cancel and refund
- T0034 activation: store products + offerings + sandbox qualification per channel

## Bring-up (alongside Billing)
⛔ None; billing secrets and switches wait for Billing
- T0035 production: billing secrets + D1 gates + email hook + account move
- T0037 backups: enable workflows once on main + auth backup check

## Candidate
⛔ Billing + Bring-up + D-U-N-S (Apple organisation, Play account)
- T0046 store candidates: signed builds + packaged checklist + store setup and tracks
- T0036 Android: binary default + packaged device checks
- T0047 release gate: B3 on the release branch after T0034 and T0046

## Beta
⛔ Owner's release instruction + K24 (GitHub Pro, then main protection)
- T0045 stage 4: external TestFlight + Play closed track + production web

## Public
⛔ Beta build verified
- T0044 brand: landing refresh + store screenshots and text + checkout branding
- T0054 comparison pages: search basics + /compare (Day One, Apple Journal) from beta objections; more only on evidence at K29
- T0045 stage 5: App Store submission + Play promotion + observe production

## Later (not v1)
- T0063 Day One importer pilot: after public release; 3 qualified switchers, 10-day cap
- T0062 user feedback: decision-moment questions, in-app support, hosted voting board (parked; revisit at K29)
- T0050 journal to Story: save a journal moment + show it in Story
- T0033 voice dictation: revisit the unlanded w4 branch
- T0048 social: profiles + avatar and banner kit
