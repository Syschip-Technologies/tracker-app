# Ticket T0047 — First production release gate (stage 3)

Type: api+operations; UI fixes only for demonstrated release blockers.
Created: 2026-10-14 18:40 · Split from [T0035](T0035__launch-readiness-and-production-release.md) (A5–A9, Part B)
Policy: [release-standard.md](../docs/release-standard.md) · Sequence owner: [releasing.md](../docs/releasing.md)

## Status

_As of 2026-10-14._
- **Outcome so far:** split from T0035; nothing run yet. The external beta on production is the first production release ([T0045](T0045__production-beta-and-public-release.md) stage 3), so this gate passes before testers are invited.
- **B1/B2 done locally 2026-10-15:** `pnpm release:attest-preview` records the active preview version (read before and after) and the commit it serves, and fails unless that commit's source tree is the candidate's; `release:verify` rejects an unattested preview; `docs/releasing.md` freezes `dev`, attests before and after qualification, and has the B2 table. Release tests 7/7; attestation dry-run against live preview passed and rejected a wrong tree. Remaining for B2: a scripted live secret-name check (`release:config --live`) needs a feature-to-secret map verified against preview, whose secret list differs from a first reading of the code.
- **Needs first:** T0035 A1–A4 (production environment), T0037 (backups), T0034 (billing), T0046 (signed-build checks), T0040 (legal).
- **Owner decision recorded:** A8 analytics may stay off for the beta.
- **Remaining:** everything below. Starting this ticket never authorizes a merge to `main`, a production deploy or migration, destructive operations, new paid services or real transactions; those need an explicit release instruction.

## Part A (continued) - Release checks

- **A5 Security baseline.**
  - Run the `codex-security` standard workflow once (`~/.agents/skills/codex-security/SKILL.md`), seeded with the T0032 and T0038 findings and coverage. Spend fresh effort on code changed since those reviews and on gaps they name.
  - Run one full-history secret scan; rotate anything found.
- **A6 Telemetry privacy.**
  - On preview, push one synthetic canary through each capture path: a server error (Sentry Cloudflare plugin), the client Sentry bridge, and PostHog with consent allowed, denied and revoked.
  - Preview has analytics off and the only PostHog project is production's ("All My Days"; `docs/lean-analytics.md`). For the PostHog canary, point preview temporarily at a separate throwaway PostHog project, then turn preview analytics back off and delete that project. Preview traffic never goes to the production project.
  - Confirm the provider events carry no content, names, media/capability URLs or tokens, and that denied/revoked consent sends nothing.
- **A7 Performance baseline.**
  - Run the one-time k6 baseline defined in `releasing.md` Minimum Qualification on preview with synthetic multi-year accounts. Record the achieved rate, p95, errors and CPU/D1 work.
  - Take one desktop and mobile cold-load snapshot (route load, layout shift, long tasks).
  - Fix demonstrated blockers only.
- **A8 Product analytics on.** After A6 passes and the privacy policy's analytics wording is final (T0040), set `NUXT_PUBLIC_ANALYTICS_ENABLED` to `"true"` in `wrangler.jsonc` in the launch PR. The production PostHog key and project settings are already in place; collection still needs each user's consent.
- **A9 Launch dependencies.** For the A1 scope, record the evidence or the blocking status of T0037 (always required), T0040 (always required), T0041 and T0034 (paid only) and T0046 (native only).

## Part B - Pre-main gate (every release)

`docs/releasing.md` (Agent Sequence and Minimum Qualification) is the executable gate. This ticket makes it complete:

- **B1 A stable candidate.** Workers Builds redeploys preview on every `dev` push, so `releasing.md` must:
  - Freeze the candidate SHA and hold `dev` pushes during qualification.
  - Verify that preview's active version was built from that SHA before and after the checks; requalify if it changed.
  - Use a version-specific preview URL instead if one is available.
  - Have `release:verify` require that the recorded preview version is attested as built from the candidate SHA, so a non-empty ID alone no longer passes.
- **B2 Gate contents.** Make the Minimum Qualification table say this, and no more:
  - `pnpm release:check` (the security umbrella, media and Cloudflare suites, plus the dependency audit).
  - A Codex Security diff review against `main`.
  - `release:config --live` for both environments.
  - A migration plan and backup bookmark, with schema applied before the Worker.
  - On the pinned preview, the compact journey set: sign in and reopen; journal and habit write and reload; My Story; media upload, read and delete; second-account isolation; export and deletion where enabled; sign out; plus the changed failure path and production-off behaviour.
  - A k6 rerun only when queries, limits or jobs change.
  - Native, billing and telemetry checks only when their scope changed.
- **B3 First run.** Execute the gate on the first launch candidate and record it in `release/qualification.json` and here. The merge and production release follow only on an explicit instruction (releasing.md steps 7–10).

## Minimal verification

- Release-helper changes: extend `tests/release.test.mjs`. Cover wrong or missing identity, unexpected public inputs, required secret names per enabled feature, a preview version not tied to the SHA, and secret-free output.
- Everything else reuses the suites `release:check` already runs. Live checks are evidence, not new test suites.

## Acceptance Criteria

- [ ] A5–A7: the full security workflow, secret scan, telemetry canaries and k6/cold-load baseline have recorded results, with no launch-blocking finding open.
- [ ] A8: production analytics is enabled in the launch PR only after the A6 PostHog canary passes and T0040's analytics wording is final.
- [ ] A9: the dependencies for the chosen scope (T0037, T0040, and T0041/T0034/T0046 when in scope) are passed or explicitly block launch.
- [ ] B1/B2: `docs/releasing.md` defines a pinned-candidate gate that another agent can run with no inferred owner, secret copying or ordering; `release:verify` rejects an unattested preview version; release tests pass.
- [ ] B3: the first candidate's gate is recorded. No merge to `main` or production deploy happens without an explicit release instruction.
