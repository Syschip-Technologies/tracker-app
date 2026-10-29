# Ticket T0045 — Production beta and public release (sequence owner)

Type: operations
Created: 2026-10-14 18:30

## Status

_As of 2026-10-15._
- **Plan agreed in shape (owner, Astra-reviewed):** one external testing stage, on production. Starting the beta **is the first production release**: T0035 (production bring-up), T0046 (signed builds and stores) and T0047 (release gate) complete before it. Fixes during the beta ship as new production builds to the same testers. The last verified build goes public.
- **Supabase stays on Free** (owner, 2026-10-14): keep-alive (T0035), auth backups (T0037) and Google brand verification instead of a paid custom domain.
- **Next:** Stage 1 work in parallel (below). 2026-10-15: agent-side stage 1 and decided stage 2–3 repo prep done locally (T0040 drafts, pre-Mac review, keep-alive, auth-backup prep, sandbox policy, refund-status fix, release attestation); the rest is owner work (T0039 Mac day and store accounts, T0040 counsel review).
- **Decided 2026-10-14 (owner):** T0033 voice dictation is not in v1. T0044 moves to stage 5 in full, because the landing page will use real screenshots of the post-beta app.
- **Decided 2026-10-14 (owner):** sandbox purchases count on production only for approved accounts (review demo account, owner, accepted beta testers); details in T0034.

## User Summary

- Get from today's preview-only state to a public App Store, Play and web release in the fewest steps, with one closed beta on production in between.
- Testers' accounts and data survive into the public release.

## Worker Instructions

### Sequence

Each stage lists its owners; work within a stage runs in parallel.

1. **Now: long-lead and owner work.**
   - T0039: done 2026-10-16 (Mac build host, personal testing, internal TestFlight). Still owner work: Apple Paid Apps agreement, banking and tax (T0046 item 1); D-U-N-S number, then the Apple organisation membership and the Play organisation account (KIM K20, K21).
   - T0043: owner visual checks; A9 email after a deploy.
   - T0040: done 2026-10-16; legal pages live on production. Remaining: the EU withdrawal button (T0041) and the auth audit-log purge (T0035). Counsel review is not a launch blocker (KIM K22).
   - The current homepage stays as is until stage 5; it only needs T0040's policy links in its footer for Google brand verification.
2. **Production bring-up.** T0035 A1–A4 (new production Supabase project on Free, keep-alive, Google brand verification, provider callbacks, fresh D1, secrets, email hook) and T0037 (backups including auth, deletion intents, timed restore rehearsal). The owner account move can happen here for dogfooding, or later; it does not block testers.
3. **Release candidate.**
   - T0034 with T0041: sandbox-on-production policy, then purchase, restore and cancellation qualification per channel.
   - [T0046](T0046__store-candidates-and-signed-build-qualification.md): signed production builds pass the packaged checklist (incl. T0036 device checks); store setup, disclosures and Play listing basics; external TestFlight group and Play closed track.
   - [T0047](T0047__first-production-release-gate.md): security, telemetry and performance checks, then the release gate; deploy production and run an operator smoke test.
4. **One external beta (this ticket).**
   - iOS external TestFlight from a **Production** Xcode Cloud workflow (`AMD_MOBILE_ENV=production`); Preview builds stay internal. Play closed testing track. Production web.
   - Feedback channel: TestFlight feedback plus a support email. Triage weekly.
   - Every fix goes through Part B and a new build; retest only the affected behaviour.
5. **Public release (this ticket).**
   - T0044 in full: landing refresh with real screenshots, final store screenshots and text, Cashfree branding. Social work is T0048 (not in v1).
   - Submit the last verified build for App Store review; promote the Play build; observe production per `docs/releasing.md`.

### Acceptance criteria

- [ ] A1: Before the first external invitation, T0035, T0046 and T0047 have evidence for the A1 scope, and T0037's restore rehearsal passed.
- [ ] A2: External testers use production builds only; at least one full fix cycle (report, fix, new build, retest) is recorded.
- [ ] A3: The public release is the last build that passed Part B; testers' accounts still sign in afterwards with their data intact.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Links to T0035, T0037, T0046 and T0047 evidence | Pending |
| A2 | TestFlight and Play track build list; fix-cycle notes | Pending |
| A3 | Release record in `release/qualification.json`; a tester account checked after release | Pending |
