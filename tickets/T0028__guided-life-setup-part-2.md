# T0028 — Guided Life Setup, Part 2: correctness and production readiness

Status: Ready for worker correction pass. Implementation completion claimed by Part 1 is superseded by this review.
Parent: /home/myuser/projects/tracker-app/tickets/T0028__guided-life-setup.md
Reviewed: 2026-09-07, slot w4, implementation commit 4214be7c4.

## Purpose and boundaries
Follow-up: [Part 3 — finish correctness and prove the real flow](T0028__guided-life-setup-part-3.md) records the remaining work after implementation commit 6a6589c587982298705b04fe738bf54c9262a58d. This document remains the requirements baseline; Part 3 does not require repeating already-correct changes.


Keep the useful foundation: Share → Review, direct audio/text extraction, honest date metadata, user-owned drafts, D1 atomic batches, explicit confirmation, and off-by-default rollout. Correct the failures below; do not rewrite the feature or build a generic AI platform.

This Part 2 overrides Part 1 only where explicitly stated (configuration simplification and model qualification). All other product requirements remain, including Add another, three-phase maximum, source privacy, and manual alternatives. Some platform file names in Part 1 do not exist in this checkout; follow actual route/component callers, not imagined owners.

Implement the corrections, add meaningful repeatable tests, and commit with ./agent-commit.sh. Preserve unrelated work. Do not sync, run the landing gate, open a PR, deploy, change live settings, migrate production, call paid models, or build native apps without the corresponding authorization. Use deterministic design checks, not a browser polish loop. External qualification is a separate rollout step and must be reported honestly.

## Assessment and evidence

The current feature is not ready to enable. The existing nine Node tests pass, but mostly exercise pure helpers and response shapes. They do not certify the repository/API lifecycle, actual review interaction, or recorder lifecycle. Previous compilation checks establish syntax, not working behavior. The reported disposable SQLite checks were one-off commands, not a saved repeatable test suite.

A review-time Node check using the installed Vue reproduced DataCloneError from structuredClone(ref([{ title: 'Example' }]).value). That exact pattern appears in LifeSetupFlow.vue review saves and confirmation. Other findings below are from tracing current code and installed library behavior, not physical-device or paid-provider tests. Do not repeat the earlier claim that the nine tests directly discovered every issue.

## 1. Restore a working review and date editing flow — highest priority

Owners: app/components/story/setup/LifeSetupFlow.vue, StorySetupDateField.vue, app/composables/useStoryLifeSetup.ts, ordinary EventModal.vue/PhaseModal.vue, and shared ingestion validation.

- Replace structuredClone calls on reactive arrays/objects with one reliable plain-data snapshot boundary. It must work for nested edited dates as well as the top-level array. The current deep watcher and button expressions clone Vue proxies and can fail on the first edit or confirmation. Test real Vue reactive state; compilation alone cannot catch this.
- The installed Nuxt UI Input converts type=number values to numbers. StorySetupDateField assumes its year setter receives a string. Normalize input deliberately and keep incomplete text local to the field. Entering 2, 20, 202, 2020, clearing a date, or typing an invalid date must never send invalid data into projectStoryDate/computed rendering or throw. Show a field issue, retain the entered text, and disable saving until valid. Preserve exact-date calendar behavior using the established picker where appropriate.
- Keep finer precision explicit: switching year to month/day must ask for missing information, while reducing precision preserves what is known. Approximate remains a separate flag. Validate ongoing/ended metadata after merging ordinary PATCH requests with current records; metadata-only edits must not silently lose information or create contradictory ranges.
- Restore the required Add another action. Server-owned IDs are not a reason to remove a required feature. Add a small expected-revision, idempotent draft-item creation operation that allocates stable item/canonical IDs server-side, enforces the 40-item limit, creates an excluded unresolved row, and never writes canonical Story records. Retain identity/source-reference protection for existing items.
- Consolidate semantic validation used by provider normalization, review PATCH, client display, and commit. Do not build four subtly different rule sets. Preserve unresolved provider uncertainty until the relevant date/end-state is explicitly corrected; changing a title or checkbox must not erase a relative-date warning.
- Fix duplicate behavior: normalization currently retains duplicate rows, and subsequent client/server validation marks both copies blocking even if only one is selected. Collapse exact proposal duplicates while retaining bounded source evidence as specified, or provide an equally clear single selectable survivor. Excluding the duplicate must allow saving the intended entry. Existing-record matches remain an explicit user override, never an automatic merge.
- Server-derived issues must reach the UI without overwriting newer local edits. Reconcile by draft identity/revision and local save sequence; the current component only replaces items when state/conflict changes. Show affected titles/dates for overlap conflicts and make a new explicit confirmation possible after refreshed validation.
- Separate save, process, and commit errors. A committed-response network error must offer receipt recovery/retry, not only Retry save. Verify actual H3/ofetch error nesting so item IDs and status codes reach the UI.
- Check repeated entry, resume after dismissal, missing birth-date prerequisite, and disabled-provider review/discard through actual small-screen and web callers. The lazy useAsyncData capability fetch currently relies on a side effect rather than applying hydrated returned data; make SSR/client hydration and account changes reliable. Reuse the mobile header/Back/scroll owners rather than bypassing them with a hand-built parallel shell.
- Mark the whole sensitive flow with the actual recording-exclusion class/attribute recognized by the installed analytics/session-capture tooling, not an arbitrary data-private marker alone. Keep recording/autocapture disabled.

Required regression evidence: editing and selecting a reactive draft; typing/changing/clearing a year; Add another replay; duplicate survivor; unresolved warning retention; flush latest edit before confirm/leave; 409 preserves edits; a fresh draft opened after a prior draft does not show stale rows.

## 2. Make recording a bounded, cancellable operation

Owner: app/composables/useLifeSetupRecorder.ts and the installed recorder implementation.

- Fix the five-minute recursion: tick() calls stop(), and stop() sets paused then calls tick(), which immediately calls stop() again at the limit. Separate elapsed-time calculation from stop scheduling, with one in-flight stop promise and an explicit stopping state.
- Protect asynchronous start/permission/import/listener setup with an operation generation. Closing or switching accounts while permission/start is pending must prevent a later microphone start; dispose any late resources.
- Reconcile stop promise and recordingStopped once per take. A late callback after cancel, discard, teardown, or Record again must not resurrect a take or replace the new recording. The installed web plugin can emit recordingStopped after cancelRecording; account for that behavior, not just successful Stop.
- Stop/pause on web visibility/page exit as well as native app state and interruptions. Do not auto-resume. A paused recording needs an accessible Stop action; current UI only offers Resume.
- Preserve real MIME/container values and validate supported bytes. Do not guess WebM for an unknown native extension or re-label arbitrary data as audio. Verify native bitrate units from installed native code, and keep the five-minute/6MiB limits.
- Clean native paths only from this feature's registry and verified location. Do not remove a registry entry when deletion failed transiently; retry later, distinguish already-missing files, and keep cleanup bounded. Teardown/discard must settle pending normalization before revoking URLs/deleting paths. Retain the accurate app-launch/24-hour eligibility wording.

Required regression evidence with fake clock/plugin: five-minute auto-stop calls native Stop once; stop-event/promise in either order; cancel followed by stopped event; close during permission/start; late result after new take/account switch; pause duration excluded; failure retains playable take; cleanup failure retried. Physical-device behavior remains a separate smoke check.

## 3. Repair resume, submission, and lost-response recovery

Owner: app/composables/useStoryLifeSetup.ts and API lifecycle.

- Poll processing drafts on re-entry, on a replay response, and after an uncertain response. Current polling runs only in catch and stops after 15 seconds despite a 120-second lease; a normal response of state=processing or a resumed draft never starts polling. Use one bounded visible polling loop, back off to five seconds, and cover lease expiry plus a small grace period. Cancel on close/account change; offer a manual status check if connectivity remains unavailable.
- Clear stale errors after verified review recovery and delete the local take only then. Expose a useful explanation for processing_expired and lost audio.
- Lock submission before awaiting saveCapture, capture an immutable source snapshot, and avoid a fresh capture revision/attempt UUID during transport recovery. Current concurrent clicks can both enter saveCapture, and a repeated submission changes revision before deciding whether to reuse the attempt. Network recovery reuses the same operation; an explicit new extraction uses a new attempt.
- Apply generation/account checks in error/finally paths and capability requests too. Clear typedText, source selection, queued saves, and previous draft state on account change/new draft as appropriate; current account reset leaves typedText behind. Never let a stale response or error repopulate another account's screen.
- Refresh capability/resume state after create, save-later, expiry, and discard. Show load failures in the flow rather than an unhandled rejected openFlow call.
- Recover committed receipts across lost responses and reloads. Re-entry with state=committed must reconcile success, not show an empty review. Preserve a confirmation ID safely for its draft or recover through owner GET; do not require the user to recreate entries.

Required regression evidence: dropped process response with later success; open an already-processing draft; 120-second expiry enables explicit retry; double submit reserves one attempt; delayed errors after account switch are ignored; lost commit response/reload returns the original saved IDs.

## 4. Close the database races and make success reliable

Owner: server/db/repositories/storyIngestion.ts, story.ts, D1 helper, migrations, and affected cache owners.

- Fix commit versus discard. discardStoryIngestionDraft reads a nonterminal state, then updates by id/user only. If commit wins between those calls, discard overwrites committed with discarded and breaks receipt recovery while canonical entries already exist. Make terminal transitions conditional/atomic and return the authoritative winner. Apply the same discipline to expiry cleanup and stale updates; cleanup must not turn a committed draft into expired.
- Enforce expiry directly on access/commit replay even before scheduled cleanup. commit currently returns receiptJson without checking receiptExpiresAt. PATCH must assert state and expiry at the write boundary, not rely only on a prior read/revision. Use the injected clock consistently.
- Fix the validation snapshot: existing records and their version are currently read concurrently in Promise.all. Old records plus a newer version can pass the commit guard. Read the version before loading the authoritative data, validate that version again with bounded restart of read-only validation if needed, and assert it inside the atomic write. Do not silently retry a changed write/selection. Preferences must be the exact snapshot used for validation.
- Same-ID concurrent processing claims/confirmations must reconcile the winning attempt/receipt after unique/guard conflicts, not leak a generic error. A genuinely different operation/content remains a conflict.
- Derive one canonical phase range contract for ordinary writes, bulk validation, and DB enforcement. Current domain rules expand coarse end bounds to month/year end while the trigger uses the stored, sometimes current-day-clamped end. Test these together and enforce matching inclusive intervals. Keep the hard three-phase and exact-boundary rules at the DB boundary for every writer.
- Scope legacy-overlap detection to the candidate's affected interval. The domain helper can reject a candidate because overlapping long phases have an illegal overlap elsewhere outside that candidate. Allow unaffected edits while reporting relevant old problems.
- Preserve parameterized native DB.batch and the documented remote { batch: [...] } transport. Test a late failing statement through the actual adapter harness; checking {success:false} alone does not prove rollback. Preserve safe constraint codes for remote errors without returning SQL/parameters/provider content.
- Await or explicitly attach protected background work for cache invalidation. invalidateHomeResurfacingCache returns a Promise, but both commit and replay currently call it inside synchronous try/catch without awaiting; rejected promises escape. Refresh existing client Today/home state as well as Story. If reconciliation fails after commit, still show saved success and a safe refresh path. Do not swallow the whole onCommitted callback and leave an unchanged timeline without feedback.
- Ensure development schema reset cannot recreate the new tables without required unique indexes/guards/triggers, yielding a seemingly valid but unsafe database. Reuse a canonical migration/reset mechanism or install and test the necessary invariants; avoid hand-maintained divergent SQL.
- Keep database/analytics failure handling content-free. Measure safe operation completion once, preserve first-memory semantics, and emit useful cleanup failure telemetry. Exact elapsed duration and safe token usage can be measured server-side without life-history content.

Required regression evidence: interleaved discard/commit and cleanup/commit; old-data/new-version snapshot; two confirms; same attempt replay; expired receipt with cleanup not run; native/remote rollback; manual and bulk overlap interleavings; rejected cache Promise after successful commit; valid reset schema invariants. Use synthetic disposable records only.

## 5. Bound the actual request and validate provider failure paths

Owner: server/api/story/ingestions/[id]/process.post.ts, shared request parsing, server/utils/storyExtraction.ts.

- The installed nuxt-security 2.5.1 limiter checks Content-Length only (and skips PATCH). process.post.ts checks part sizes only after readMultipartFormData has buffered the entire body. Enforce actual streamed bytes before unbounded buffering/parsing, include multipart overhead, and reject above 7MiB even without Content-Length. Bound review/create JSON too. Keep the larger route exception limited to process.
- Strictly validate one expected audio part OR text, reject duplicate/unknown relevant fields, and map invalid schemas to safe 400. Validate the source before quota reservation. Keep conservative attempt reservations before provider work; explicitly explain that token-count rejection consumes a reserved attempt because counting already contacted the provider.
- Count source tokens separately from bounded prompt/category overhead, or otherwise prove the full five-minute input is accepted. Audio is about 9,600 tokens at five minutes; current full-prompt counting against 10,000 can reject recordings the UI allows. Keep source limits 10,000 audio / 6,000 text and a separate modest tested context allowance; do not raise everything arbitrarily.
- Bound upstream response bytes, validate the envelope/finish reason and known issue values, and isolate invalid items. An all-malformed response must be a recoverable failure, not a review full of blank placeholders. One invalid timestamp/date must not destroy all otherwise usable proposals. Preserve omission counts and actionable partial-result explanations.
- Use one deadline for counting and generation, with a bounded client transport/status-recovery path. Sanitize network, malformed JSON, schema, refusal, quota, and timeout failures at the adapter boundary. Never expose raw provider bodies, source-bearing validation errors, or exception context.
- Prompt explicitly for at most 40 concise items, allowed issue values, no inferred details, source-language preservation, and distinction between unknown and ongoing. Validate facts/uncertainty through application rules and user review; JSON validity is not factual accuracy.

Required regression evidence using fake fetch: oversize/chunked request; duplicate multipart fields; normal five-minute token budget; malformed/refused/truncated/all-invalid/partial responses; one invalid source timestamp; deadline; provider 429/5xx; exactly one generate call and no source in error telemetry.

## 6. Keep the AI architecture small and configuration practical

### Approved direction for this correction pass

Use authenticated backend → thin extractLifeHistory/extractStoryDraft operation → one Gemini adapter → normalized draft → semantic validation → review → atomic commit. Keep provider-specific wire schema/config in the adapter and pure shared rules outside it. Inject fetch/clock/recorder/database dependencies narrowly for tests; no registry, agent loop, queue, LiteLLM service, or provider-routing framework.

Recommend Gemini 3.8 Flash with low thinking as the model to qualify for rollout. Google documents stable gemini-3.8-flash, native audio, structured output, and low/medium/high thinking. This is a justified candidate, not evidence that it already outperforms 2.5 on this app's histories. Make the model and its supported generation settings one versioned code profile; do not simply change the current env model while still sending thinkingBudget:0. Verify generateContent parameters against the chosen model and retain stateless inline requests. The newer docs also show Interactions examples: do not accidentally introduce stored sessions by copying them. [Model capabilities](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash), [migration guidance](https://ai.google.dev/gemini-api/docs/latest-model).

Keep 2.5 Flash as the known implementation baseline until the authorized comparison passes; it has no announced shutdown in the reviewed documentation. Do not add runtime automatic fallback. Flash-Lite is an optional offline comparison candidate if quality and latency justify it. GPT-5.6 Luna's documented lack of audio input would add transcription and break the intended single-pass architecture. OpenRouter Auto changes model selection with market usage; even with its privacy restrictions, that variability is unnecessary here. [Deprecations](https://ai.google.dev/gemini-api/docs/deprecations), [Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite), [Luna modalities](https://developers.openai.com/api/docs/models/gpt-5.6-luna), [Auto routing](https://openrouter.ai/openrouter/auto/overview).

Do not add Cloudflare AI Gateway in this pass. Direct Google plus D1 limits and content-free telemetry is adequate for one bounded feature. Gateway is a reasonable later operational addition when there is a concrete need for central spend/usage controls. If later adopted, use a fixed provider/model, BYOK, cache disabled, cf-aig-collect-log-payload:false, and no automatic generation retries/fallback. Verify both counting and generation and privacy settings before routing data. Metadata-only logging exists, but does not solve application races. LiteLLM's proxy adds an unnecessary service for this scope. [Gateway logging](https://developers.cloudflare.com/ai-gateway/observability/logging/), [LiteLLM](https://docs.litellm.ai/).

Override the supplied advisory's generic retry/repair suggestion: keep Part 1's no automatic generation retries and no model repair pass. A timeout/5xx may have incurred provider work. Status/database recovery may retry boundedly with stable IDs; a new generation requires explicit user action and quota.

### Configuration change

Reduce eight documented setup values to two normal deployment inputs: one server-only API key and one off-by-default feature switch. Use runtime-safe Nuxt/Cloudflare binding names and resolution, not unrelated process.env names evaluated only in nuxt.config.ts at build time. For example, NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY and NUXT_STORY_LIFE_SETUP_ENABLED, with correct boolean parsing and no public exposure. Verify runtime secret injection with a mocked deployed binding/environment and an empty build-time environment.

Remove PAID_SERVICE_CONFIRMED and PROVIDER_LOGGING_DISABLED_CONFIRMED as separate switches. They do not verify Google's account settings. The single enable switch means the owner completed the short rollout checklist below; document that meaning. Keep model/thinking profile, 90-second deadline, 120-second lease, three user attempts/day, 100 global attempts/day, and byte/token limits as centralized tested code defaults. A global quota override is acceptable only if needed operationally; do not expose every constant as a mandatory env variable or allow untested arbitrary models.

Keep configuration errors fail-closed, with a content-free operational explanation. Review/discard of existing drafts must remain available while extraction is disabled. Update both environment templates and README consistently.

## 7. Save a useful test suite and a small model evaluation set

Fixes above should come with focused repeatable tests that fail on the current defects. Reuse Node/Vue and disposable SQLite/D1-compatible tooling already available. A small injection seam is appropriate; a new test framework/platform is not required.

Provide one documented local command for pure rules, repository/API fake-extractor/clock tests, recorder/controller tests, and meaningful component interactions. Include the existing nine tests, saved migration/reset checks, and the named regressions above. No live database or credentials required. Compilation remains supplementary.

Add a compact versioned evaluation corpus: start with roughly 12 synthetic narratives and expected factual/uncertainty rules, plus a few short licensed/synthetic/explicitly consented audio samples when available. Include year/month dates, age-relative ambiguity, unknown ends, contradictions, duplicate mentions, multiple jobs/places, sparse/long input, and instruction-like narration. Avoid demanding 30–50 human recordings before the feature can ship.

Provide an explicitly opt-in paid evaluation command with per-run request/spend bounds, exact model/prompt/schema/thinking profile, latency and actual input/output/thinking token usage. Judge invented facts/dates, missed facts, phase boundaries, invalid output, and language preservation; do not require byte-identical titles. Compare 3.8 low with the 2.5 baseline before promoting the profile; try medium only if low has a specific failure. Never run paid evals by default or record real user content.

Completion means the important regressions pass, the original required product behavior is restored, and actual evidence/remaining external qualification is recorded. Do not mark physical-device or paid-model behavior verified by mocks, syntax checks, or static reading.

## For the human owner: outside-repo setup and minimal testing

Before enabling:

1. Configure a dedicated paid Google project/key and billing alerts. Confirm the app's intended audience and regions satisfy the current Gemini Developer API terms. The reviewed terms restrict API clients directed at or likely accessed by under-18s; paid billing alone does not resolve this. If that conflicts with All My Days, keep this feature disabled and resolve the provider/eligibility decision explicitly rather than making the whole app adults-only.
2. Disable optional provider request logging/data sharing. Paid prompts are not used for product improvement, but abuse monitoring and implicit in-memory caching can still retain data. Do not promise zero provider retention; obtain the required project approval if that is a business requirement. [Terms](https://ai.google.dev/gemini-api/terms), [retention](https://ai.google.dev/gemini-api/docs/zdr).
3. Add the two documented server runtime settings to staging/production; no key in the mobile/web bundle. Through the normal authorized release process, apply migrations, deploy the hourly cleanup trigger, and run Capacitor sync/rebuild for the new native plugin. Check safe cleanup/error telemetry and verify the off switch works. No gateway or additional AI service account is needed.
4. Authorize the small synthetic model comparison and choose the qualified profile before enabling production. Budget conservatively: 9,600 audio input tokens plus 2,000 output/thinking tokens at the reviewed 3.8 introductory rates is about $0.015; the full 8,192 output cap is about $0.038 before prompt overhead. These are estimates, not measured app costs; rates rise January 2027. [Audio tokenization](https://ai.google.dev/gemini-api/docs/audio), [pricing](https://ai.google.dev/gemini-api/docs/pricing).

Minimal human smoke test, on a test account with invented history:

- Web: enter two memories and one approximate phase, add a missed item, exclude one, save/reopen, confirm, and verify the timeline/Today and ordinary editor preserve dates and create no duplicates.
- One real iPhone and one real Android: deny then allow microphone permission; record a short sample, pause/stop/play it, background/return and use Back. Process/review/confirm and verify microphone release and usable controls with the keyboard. These devices exercise native permissions/files/MIME that mocks cannot certify.
- One recovery check: disconnect during processing or confirmation, reconnect/reopen, and verify the saved draft/receipt returns without duplicate entries or another automatic paid request. One two-tab review conflict should preserve local edits and offer a clear recovery action.

The worker should automate boundary/race cases; the human does not need to hand-test every quota, five-minute timer edge, or malformed provider response.
