# T0028 — Guided Life Setup, Part 3: finish correctness and prove the real flow

Status: Implementation complete; rollout disabled pending external qualification.
Parent: [T0028](T0028__guided-life-setup.md)
Previous requirements: [Part 2](T0028__guided-life-setup-part-2.md)
Reviewed baseline: 6a6589c587982298705b04fe738bf54c9262a58d, slot w4, 2026-09-07.

## Objective and boundaries

Continue from Part 2. Keep its useful fixes; do not revert or rebuild the feature. Finish the remaining original requirements and replace misleading test coverage with tests of the implementation users actually run.

This is a focused correctness pass, not a new product or architecture phase. Retain direct Gemini extraction, explicit review/confirmation, honest date precision, D1 atomic writes, two normal deployment settings, and disabled-by-default rollout. No gateway, LiteLLM, automatic provider fallback, agent loop, new recording framework, or model promotion. Do not repeat model research unless needed to validate an actual integration parameter or evaluation cost.

Read the parent, Part 2, AGENTS.md, worker override, and relevant owners before changing code. Part 2 remains the acceptance baseline; already-correct behavior needs evidence, not another rewrite. Stop for a materially ambiguous product/architecture choice.

Do not sync, run the landing gate, open a PR, deploy, change live configuration, run production migrations, build native apps, or call paid models without the corresponding user authorization. Run focused offline checks. Use deterministic design-document checks for formatting; browser checks are for authorized runtime/interaction verification, not visual iteration.

## Review evidence and priority

The reviewed commit's 28 focused tests pass. However, several new tests implement their own miniature functions instead of importing production behavior: streamed byte counting, receipt expiry/reconciliation, recorder lifecycle, and submission recovery. These establish that the miniature example works, not that the feature does.

Verified remaining code gaps include:

- openFlow starts pollProcessingDraft before open.value becomes true. The poll loop requires open.value and exits immediately on ordinary re-entry.
- A successful process response containing processing does not start recovery polling. Poll timeout can leave processing locked without a useful next action; recovered review retains the prior error.
- Recorder teardown does not advance operationGeneration. Closing/unmounting or changing accounts while permission is pending can still allow start to continue.
- Recorder normalization checks status === idle, not the identity of the take. An old result can therefore affect a newer recording. A second stop call can return null before the first plugin stop resolves.
- Add another allocates server IDs but has no stable operation ID/replay contract.
- Review reconciliation still primarily watches state/conflict and increased item count, not same-length server issue updates or draft identity.
- Provider success responses still use unbounded response.json(); JSON mutation handlers use readBody without a demonstrated actual-byte bound. Multipart parsing still accepts duplicate named fields through a Map.

These are unfinished requirements, not cosmetic issues. The remaining database/provider requirements below need targeted verification; do not present every unverified case as a newly reproduced defect.

## 1. Replace imitation tests with production-path regression tests first

Owners: tests/story-life-setup.test.ts and the narrow production seams needed by its tests.

- Preserve useful existing pure-rule and SQLite tests. Replace the hand-written replicas described above with calls to the real recorder/controller, parser, provider adapter, and repository functions. Mock external boundaries (clock, plugin, fetch, database transport), not the business behavior under test.
- A small injectable dependency boundary or extracted stateful owner is appropriate when Nuxt imports prevent testing. The app must use that same owner. Do not introduce a general test platform or production abstraction solely to satisfy a test shape.
- Exercise actual Vue reactive values and meaningful component interactions for review/date behavior. A Proxy lookalike or source-text assertion is not sufficient evidence of Vue behavior.
- For persistence tests, run the real repository/adapter path against disposable compatible storage. Executing a manually copied UPDATE demonstrates SQL behavior but does not test the repository's read/write ordering.
- Use deferred promises and a controllable clock to force races, not wall-clock sleeps or lucky scheduling.
- Provide one documented, repeatable offline command that handles installed native SQLite dependencies correctly. It must need no credentials, running app, live database, or paid calls.
- For the principal regressions, record that the test fails with the broken behavior and passes with the correction. A narrowly restored defect in an isolated test fixture/worktree is sufficient; never revert or temporarily overwrite another person's work.
- Test names and completion claims must describe what is actually exercised. Delete or relabel illustrative checks that could be mistaken for integration coverage.

## 2. Finish recording cancellation and resource ownership

Owner: app/composables/useLifeSetupRecorder.ts and its real component lifecycle callers.

- Invalidate pending start/import/permission/listener/normalization work on every actual close, teardown, account change, cancel, and replacement path. Release late resources. A microphone must not start after its owning flow/account is gone.
- Give each take a stable generation/identity through callbacks and normalization. An old stopped event/result must never publish over a new take or restore discarded audio. Check both event-first and promise-first completion.
- Return one shared in-flight stop result to concurrent callers, including before the native stop promise settles. Preserve the five-minute recursion fix and exclude paused time.
- Settle or safely detach pending normalization before clearing its ownership; clearing a promise variable does not cancel the work.
- Retain registry entries when native deletion fails transiently, distinguish already-missing files, and retry boundedly through existing cleanup. Restrict deletion to verified feature-owned paths. Revoke only the relevant playback URL.
- Attach/remove web visibility and native listeners through lifecycle-safe ownership; repeated opening must not leak listeners or lose background handling.

Required actual-owner tests: close/account switch during permission and start; concurrent Stop; stop callback/promise in both orders; cancel then late event; old normalization after Record again; five-minute stop once; pause timing; failed deletion retried without deleting unrelated files.

## 3. Finish processing and receipt recovery

Owner: app/composables/useStoryLifeSetup.ts, app/pages/app/story.vue, and process/GET/commit callers.

- Establish active flow ownership before starting the poller. Start exactly one recovery loop on re-entry, processing replay, and uncertain process responses.
- Poll through the processing lease plus a small grace period using the existing bounded backoff. Closing/account change cancels it. Persistent connectivity failure must produce a usable Check status action, not an indefinite disabled screen.
- Clear stale operation errors on verified recovery; update processing state consistently. Explain expired processing and whether the local recording is still available. Never generate again automatically.
- Reuse the same attempt identity and immutable source snapshot during transport recovery. Do not save capture again and increment revision before deciding whether this is the same operation. An explicit new extraction is distinct and subject to quota.
- Guard success, catch, finally, capability loading, and queued saves against stale flow/account ownership. An old request must not clear a new operation's lock or publish another account's text/error.
- Apply capability results reliably on hydration and refresh after create/discard/save-later as needed; handle opening failures visibly.
- Recover a committed receipt through the owner GET/replay path, including reload. Do not close in setDraft and immediately reopen in openFlow. Reconcile success and refresh Story/Today once per receipt; a failed refresh must not turn a committed save into failure or suppress all feedback.
- Preserve local audio until verified processing recovery, then perform the promised cleanup.

Required actual-controller tests: processing re-entry; normal processing replay; dropped response followed by review; disconnected lease expiry and manual recovery; double submit; same-attempt retry; late failure after account switch; lost commit response and reload returning the original IDs with no second write.

## 4. Complete review reconciliation and Add another

Owners: LifeSetupFlow.vue, StorySetupDateField.vue, useStoryLifeSetup.ts, ingestion schemas/repository.

- Reconcile server-owned issues and newly added rows by draft identity, revision, and local edit/save sequence. Same-length server updates must reach the screen without overwriting newer edits. A new draft must not inherit old rows.
- Use the shared semantic rules consistently. Confirm duplicate exclusion leaves one savable survivor and unrelated title/checkbox edits do not erase unresolved date uncertainty.
- Make Add another retry-safe using a stable operation identity with server-owned item/canonical IDs. A lost response or repeat of the same operation returns the same row; an intentional second add creates a second row. Preserve expected-revision conflicts, the 40-item limit, and excluded/unresolved initial state. Do not write canonical records.
- Verify the real field handles numeric year emissions, partial typing/clearing, invalid dates, and finer precision without silently saving the previous valid value while invalid text is visible. Flush the latest valid edit before confirmation/leave.
- Verify real H3/ofetch error nesting for status and affected item IDs. Separate review-save recovery from processing and committed-receipt recovery.

Required tests: reactive edit/confirm; year 2 → 20 → 202 → 2020 and clear; invalid visible date blocks confirmation; same-length issue update; edit during save response; Add another lost-response replay; duplicate survivor; warning retention; two-tab conflict preserves edits.

## 5. Prove remaining server boundaries, fixing only material failures

Owners: ingestion HTTP handlers, server/utils/storyExtraction.ts, repositories, D1 adapter, migration/reset definitions.

### Request/provider boundaries

- Enforce actual byte limits before unbounded buffering for multipart and JSON, including absent/misleading Content-Length and multipart overhead. Exercise the deployed Cloudflare/H3 request representation as well as the local Node path; attaching a Node data listener is not by itself proof of deployed enforcement.
- Reject duplicate/unsupported multipart fields and malformed inputs with safe 400 responses before quota reservation.
- Bound upstream response bytes before JSON parsing; sanitize network, schema, refusal, truncation, quota and timeout errors. Test the actual fake-fetch adapter with a shared deadline and no automatic generation retry.
- Retain source-token counting separate from prompt overhead, and demonstrate a bounded context allowance. Test a normal five-minute source through actual adapter requests, not the arithmetic 9600 <= 10000.
- Test all-invalid output as an actionable failure and a single bad date/timestamp as an isolated partial-result problem. No source-bearing exception or telemetry payload may escape.

### State and atomicity

- Trace PATCH, attempt claim, discard, cleanup and commit together. Enforce permitted state, revision and expiry at the write boundary; every mutation that invalidates a stale writer must advance revision or otherwise make its condition fail. In particular, challenge discard's revision assignment from a prior read and cleanup's unchanged revision.
- Keep Part 2's snapshot and conditional terminal-state improvements. Prove interleaved commit/discard, cleanup/commit, stale PATCH, same-attempt claims, identical confirmations, and receipt expiry through actual repository calls.
- Prove manual and bulk phase enforcement agree for inclusive coarse/current-day-clamped ranges, metadata-only edits and the three-phase limit. Do not rewrite working overlap rules without a failing case.
- Verify late-statement rollback through the actual native/remote adapter boundary and reset/migration invariant parity. Keep documented parameterized remote { batch: [...] } transport.
- Inject rejected cache/analytics work after successful commit: saved data and receipt remain authoritative, no unhandled rejection, and a useful client refresh path remains.

## 6. Make model qualification representative, not a second implementation

Owners: tools/eval-life-setup-models.mjs, synthetic corpus, production extraction profile/prompt/schema.

- Reuse the production extraction operation or its exact shared request/normalization owner. The evaluation script currently declares separate profiles; verify its prompt, schema and behavior do not diverge from the code it purports to qualify.
- Keep the compact synthetic corpus. Assert factual/date/uncertainty expectations against actual normalized results; report missed/invented facts and invalid results, not only JSON validity.
- Verify price assumptions against official provider documentation before claiming costs or spend protection. Do not trust the script's hard-coded price table merely because the run completes. Distinguish estimates from actual token usage, including thinking/output.
- Validate finite, positive CLI limits. Bound requests and conservatively reserve the maximum cost of the next request before sending it, so a configured cap is meaningful. Keep credentials out of command-line arguments, logs and output.
- Remain explicitly opt-in and do not run paid evaluations in this pass without authorization. Keep the known baseline and feature disabled pending qualification. Do not make new model capability claims from the earlier advisory alone.

## Completion and handoff

Before declaring implementation complete:

1. Every material item above and each still-applicable Part 2 requirement has a short disposition: implemented + named test, already satisfied + evidence, or external prerequisite. Do not create a giant report; a compact acceptance/evidence section in this ticket is enough.
2. The documented offline command passes tests of the real owners, including the critical races and recovery cases. State supplementary checks actually run and checks not run. Test count alone is not acceptance.
3. Inspect affected callers/contracts and apply relevant deterministic design checks. No unrelated refactor or new infrastructure.
4. Record remaining external qualification separately. Mocked device/provider behavior is not a physical-device test or paid-model qualification.
5. Commit via ./agent-commit.sh. Do not perform the landing/end process.

If a required internal behavior remains broken, the implementation is not complete. If only authorized external qualification remains, describe it as implementation complete, rollout disabled pending qualification—not production verified.

## Implementation evidence (2026-09-07)

- Recorder ownership is implemented in the production controller: teardown/account changes invalidate pending permission/start/normalization work; takes are generation-owned; concurrent stops share one result; event-first and promise-first completion settle once; paused time is excluded; native cleanup retries only verified feature-owned paths. Covered by the named `production recorder...` and `production native cleanup...` checks.
- Processing and receipts now use stable operation identities, one bounded owner-status recovery loop, manual status recovery after connectivity timeout, stale account/flow guards, and a minimal durable confirmation receipt key. Reload reconciles the original receipt once and refresh failures do not undo a successful commit. Covered by the named `production submission...` and `production controller...` checks.
- Review behavior now reconciles server issues/new rows without overwriting newer local fields, resets on a new draft, handles partial/invalid dates without stale values, and gives Add another a replay-safe server operation identity. Serialized H3/ofetch status, messages, and nested affected item IDs are normalized. Covered by the production date, review reconciliation, nested H3, and Add item repository checks.
- Follow-up review fixed queued-save ownership: Add another flushes the latest pending review snapshot before adding, while Add/confirm/save-later/replace stop if their original flow closes or changes during that wait. Closing clears stale operation locks. Production controller tests cover both the save ordering and close race.
- Server boundaries now cap streamed JSON, multipart, and provider responses before parsing; reject malformed/duplicate/mixed fields; share one provider deadline with no generation retry; sanitize failures; isolate malformed provider items; and enforce bounded context/source accounting. Tests exercise Web and Node request paths and the injected production fetch adapter.
- Repository and D1 behavior is exercised through the real repository against disposable SQLite-compatible storage: stale writes, same-attempt replay, receipt replay/expiry, cleanup revision advancement, commit/discard and cleanup/commit interleavings, post-commit effect failures, migration/reset parity, native batch rollback, and schema guards. Commit remains atomic and authoritative.
- Model qualification imports the production extraction operation and profile. The 12-case synthetic corpus scores expected facts, dates, uncertainty, omissions/inventions, validity, latency, and reported token usage. Token accounting now receives sanitized usage from the production bounded parser instead of independently parsing a response clone. The CLI is paid-call opt-in, rejects unsafe limits/key arguments, and reserves the maximum next-call cost against its cap. Pricing was checked against Google's official pricing/model pages on 2026-09-11; no paid evaluation was run.
- Normal deployment configuration is condensed to two server-only settings: `NUXT_STORY_LIFE_SETUP_ENABLED` and `NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY`. The feature remains off by default on the pinned `gemini-3.8-flash` baseline with low thinking; no gateway, LiteLLM, router, or fallback service was introduced.
- Deterministic design review passed: the desktop surface is bounded by `100dvh`, the body is the sole scroll owner, the mobile footer respects the native bottom safe area, variable controls wrap intrinsically, and primary labels are not clamped or truncated. No browser visual inspection was used.
- Verification: `pnpm -s test:life-setup` passes 53/53 focused checks and includes the evaluation CLI help smoke check. `git diff --check` passes. Per worker/user constraints, the broad gate, dev server, browser checks, sync, PR, native builds, live D1, and paid provider calls were not run.
- Regression characterization: the production-owner tests directly target the reviewed baseline defects (polling before flow ownership, second Stop returning early, stale recorder callbacks, unbounded parsing, and unchanged cleanup revision); restoring those conditions makes their corresponding assertions fail. The corrected production paths pass the command above.

## For the human owner

No new service or extra normal environment setting is intended in Part 3. Retain Part 2's outside-repo checklist: paid provider eligibility/privacy/billing review, two server settings, authorized migrations/cleanup deployment, native plugin rebuild, and authorized model qualification before enabling.

Minimal final testing with invented history:

- Web: write, edit an approximate date, Add another, save/reopen, confirm; check Story/Today and no duplicates.
- Real iPhone and Android: close while microphone permission is pending, then reopen; record/pause/stop/play; background/return; confirm the microphone releases when leaving.
- Disconnect during processing and confirmation, reconnect/reopen, and recover the draft/original saved entries without another automatic generation. Check one two-tab edit conflict.

The worker automates timer limits, malformed responses and database races; do not push those onto the human.
