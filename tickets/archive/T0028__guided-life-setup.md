# Ticket T0028 — Guided Life Setup

Type: ui+api
Created: 2026-09-06
Status: Complete — user flow tests accepted; final review and 75/75 focused tests passed on 2026-09-22. Release operations are separate.

Current acceptance update (2026-09-22): The user reports that user tests pass and the experience is accepted. The three bounded date/editor/selection corrections and the final reviewer fixes are complete; the explicitly authorized `pnpm -s test:life-setup` suite passed 75/75. See [Final corrections and completion record](T0028__guided-life-setup-final-corrections.md) for evidence and verification limits. Later user decisions supersede historical requirements below: dates support day/month only, approximate flags and source excerpts are removed, recording allows ten minutes, and birth date is required context for extraction. Historical verification records and checklists below remain dated evidence, not new requirements or proof of checks on the current revision.

Review follow-up (2026-09-07): [Part 2 — correctness and production readiness](T0028__guided-life-setup-part-2.md) is required before implementation is considered complete. It records verified review findings, worker corrections, simplified configuration, model qualification, and human rollout/testing steps. The earlier completion claim is not production acceptance.

## Objective
Part 3 follow-up (2026-09-07): [Finish correctness and prove the real flow](T0028__guided-life-setup-part-3.md) is required after review of commit 6a6589c587982298705b04fe738bf54c9262a58d. Preserve Part 2's fixes; complete remaining lifecycle/recovery requirements and test the actual implementation before acceptance.

An authenticated new user can make My Story recognizably theirs in roughly 5–10 minutes: optionally describe a few defining periods/memories by typing or recording, receive editable proposals, and explicitly add their chosen proposals to their timeline. No generated item becomes canonical before confirmation. A single useful memory counts as success; filling out a biography is never required.

## Scope and non-scope

In scope: web/iOS/Android capture and review; server-side multimodal extraction; versioned, resumable drafts; honest year/month/day precision; atomic, retry-safe confirmation; privacy, bounded cost, cleanup, and targeted verification. Extend existing Story editors/displays and derived reads where partial dates require it.

Not in scope: conversational agents, streaming transcription/STT, exhaustive questionnaires, permanent voice archives, automatic history updates, photos during setup, import parsers, a generic workflow platform, or unrelated timeline/connector redesign. Future imports should reuse the draft/review/commit contract; do not implement Day One/CSV adapters now. Do not change habit/journal semantics or exact-date datepicker behavior app-wide.

This ticket specifies implementation; do not repeat UX discovery or ask the user to choose architecture already settled below. Escalate only a concrete incompatibility that cannot be resolved within these contracts. Preserve concurrent work. Follow AGENTS.override.md; do not use the broad gates or mandatory browser clauses from older ticket templates.

## Resolved decisions

| Decision | Required behavior / reason |
| --- | --- |
| Input | Guided freeform: one input area, a few optional topic prompts, and one short example. Lower the effort of starting without making users complete categories. |
| Voice | Record with `@capgo/capacitor-audio-recorder` on all three platforms. Send the recording to a multimodal model. No speech-recognition API or transcript stage. |
| Flow | Two interactive steps, **Share → Review**, with processing between them. Final CTA: **Add N items to My Story**. Success returns to the actual populated timeline. |
| Review | Show all proposed titles, kinds, dates, and inclusion controls together. Edit details only as needed; no mandatory per-item wizard or second confirmation dialog. |
| Dates | Support day/month/year precision in canonical Story data, with separate approximate flags. Missing information stays missing in drafts until resolved or excluded. |
| Overlap | **Three simultaneous phases is a hard limit**, including manual writes, concurrent writes, and imports. Do not raise the limit, silently shorten dates, or discard phases. |
| Provider | One server-only Gemini adapter, paid service, default pinned model `gemini-3.8-flash` with low thinking and structured output. Model ID is server configuration, never a client parameter or a `latest` alias. No automatic provider/model fallback. |
| Execution | One bounded HTTP processing request, not a new queue/service. Persist processing state and resulting review draft; do not promise completion after a terminated request. Recovery checks status before offering another attempt. |
| Audio storage | No audio in canonical media, R2, Gemini Files API, or server draft rows. Upload through the authenticated server and pass inline to Gemini. Local temporary recording exists only for playback/retry and is deleted after success/discard. |
| Reuse | Source adapters produce one `StoryIngestionDraftV1`; shared validation, review, and commit are independent of Gemini and audio. No plugin registry/framework. |

The expected conversion benefit of guided input is a hypothesis. Measure start-to-confirm completion and time; do not invent uplift percentages or make completion time a hard user limit.

## Existing owners and constraints — preserve these boundaries

| Concern | Existing owner / integration instruction |
| --- | --- |
| Route and load | `app/pages/app/story.vue`, `useStoryPageData.ts`, `useStoryData.ts`. Route owns entry/open state; the data composable owns authoritative Story reconciliation. Do not replace it with a second Story store. |
| Mobile composition | `MobileStoryView.vue`, `MobileStoryHeader.vue`, `MobileStoryEditor.vue`, `MobileStoryDetail.vue`; use `MobileFullscreenSurface`, `MobileFullscreenHeader`, `MobileConfirmDialog`, `useMobileOverlayBack`, and existing safe-area/scroll owners. |
| Web composition | `StoryRightPanel.vue`, `StoryCanvas.vue`, existing app modal primitives. `AddHabitModal.vue` and `MobileHabitCreateFlow.vue` are visual/navigation references, not code to duplicate wholesale. |
| Shared semantics | `lib/domain/story.ts`, `storyPhaseRules.ts`, `storyLayout.ts`; title limit 120 and description limit 2,000 in `app/utils/storyFormLimits.ts`. Categories come from user preferences; memories do not belong to phases. |
| Date consumers | `app/utils/storyPhaseDateDisplay.ts`, Story web/mobile detail/edit/timeline/Life Arc/share, `lib/domain/home.ts`, `server/db/repositories/home.ts`, Today Story mini-cards. Update consumers, not just the setup review. |
| Persistence | `server/db/schema.ts`, `server/db/repositories/story.ts`, `server/api/story/**`, migrations. Existing create IDs support retries; updates support expected revisions. Reuse normalization/mapping and strengthen necessary contracts. |
| Database transport | `server/db/client.ts`: deployed D1 binding and local sqlite-proxy over remote D1 HTTP. Existing `.transaction()`/sequential insert patterns are not an atomic bulk commit. |
| Auth/network | `requireUserId(event, { allowDemo: false })`, `disableCache`, `useAppApi`. Mobile bearer/origin handling must remain in existing owners; no localhost URLs or direct client-provider calls. |
| Derived data | `server/utils/storyCache.ts` invalidates app-data and home/resurfacing. Cache/analytics failure must not turn a committed write into a reported save failure. |
| Privacy/analytics | `lib/domain/analytics.ts`, `useAnalytics.ts`, `server/utils/analytics.ts`, `app/pages/privacy.vue`. Existing PostHog autocapture/session recording are off; keep them off. |
| Uploads | Existing media pipelines attach photos/videos and can expose public blob URLs. Do **not** reuse that persistence route for this private transient audio. Reuse authentication/network conventions only. |
| Design | DESIGN.md, DESIGN_WEB.md, DESIGN_MOBILE.md are authoritative. Reuse tokens, typography roles, modal/surface controls, footer borders and responsive behavior. |

New cohesive owners: `lib/domain/storyDates.ts`, `lib/domain/storyIngestion.ts`; `server/db/repositories/storyIngestion.ts`; `server/utils/storyExtraction.ts`; `app/composables/useStoryLifeSetup.ts`, `useLifeSetupRecorder.ts`; shared capture/review components under `app/components/story/setup/`. Platform wrappers may differ; extraction/review rules and state must not.

## Product and UI specification

### Entry and optionality

- Show a quiet Life Setup invitation in My Story's real empty-account state, alongside **Add manually**. Example records never count as real history. Do not auto-open a modal after login or obstruct ordinary navigation.
- Copy: **Make this story yours** / **Share a few memories or periods of your life. We'll arrange a draft for you to check. You can skip this and add things manually anytime.**
- Primary action **Start Life Setup**; secondary **Add manually**; dismiss action **Not now**. Persist dismissal per account through the existing preferences pathway, with the same irreversible-merge protection as example dismissals. Dismissal hides the invitation, not access to the feature.
- Keep **Life Setup** in My Story's existing Add menu for later/repeated use. If an active draft exists, show **Continue Life Setup** instead of creating another. No new root tab or app-wide navigation item.
- My Story still requires its existing user-entered birth date. Where missing, show that existing prerequisite before capture; save it only through the ordinary explicit preference action. AI must not set birth date, profile details, lifespan, or any other preferences.
- Hide the start action when server capabilities report the feature unavailable; existing draft review/discard remains available. Demo accounts cannot send provider requests or create ingestion drafts.

### Step 1 — Share

- Header: **Life Setup**, two labelled steps **Share / Review**, close action at right. No autofocus, numbered five-step tracker, decorative AI badge, or extra explanatory page.
- Intro: **Tell us a few chapters of your life**. Subtext: **A few memories are enough. Years or months are fine—you don't need exact dates.**
- Below it, compact **Write / Record** segmented control; Write is initial selection on both platforms. Switching modes preserves typed input during the open flow; sending uses exactly the active source. Never combine inactive typed text with audio silently.
- Show one compact help block, visible before typing/recording: **Places you've lived; school or work; people and family, if you want; big changes and memorable moments. Skip anything you'd rather keep private.** It may collapse after focus; it is not a questionnaire.
- Text field placeholder: **For example: I lived in Leeds from 2012 to 2016, started at Acme in 2017, and moved to Bristol in September 2020.** Multiline, growing within the shared scroll surface; 12,000-character hard cap with counter only near the limit. No minimum narrative length beyond non-whitespace.
- Record mode: clear Record/Stop actions, elapsed time, Pause/Resume when supported, and visible ten-minute limit. After stopping: audio playback, duration, **Record again**, and the same **Create draft** CTA. No waveform requirement, transcript, background recording, or upload while recording.
- Before submission, show: **Google Gemini processes what you share to suggest entries. Nothing is added until you confirm. We don't save the recording on our servers.** Link the updated privacy explanation. **Create draft** is the informed submission action; microphone permission is separately requested when Record is pressed.
- Processing replaces the input body with the existing quiet loading treatment: **Uploading recording…** then **Preparing your draft…**, or just preparing for text. Show real upload progress if transport supports it, otherwise indeterminate; never fabricate a percentage. Preserve the flow header and Cancel.

### Step 2 — Review

- Title **Review your story**; subtext **Check the dates and choose what to add. You can add photos and more detail later.**
- One oldest-to-newest list of compact expandable rows; each has inclusion checkbox, full wrapping title, **Phase** or **Memory**, honest date/range, and Edit. Include a selected count; group problems visibly without making a second competing list order.
- Valid proposals are initially selected. Unknown dates, contradictory dates, unknown phase end state, and duplicate candidates begin unselected with an explicit issue; approximate/year/month dates are valid, visibly labelled, and selected.
- Editing expands that row's form (not a nested multi-step wizard): title, kind, date precision/date values, phase end **Ongoing / Ended / Not sure**, existing category picker, optional description. Add a small **Add another** action; one item editor open at a time. Reuse the extracted field components/validators from existing editors rather than mounting an editor that writes canonical records.
- A kind change never invents missing boundaries: memory→phase retains the known date as start and requires end-state choice; phase→memory retains its start date and removes phase-only fields after user confirmation if populated.
- Selecting conflicting phases shows the conflicting titles and dates near the affected rows and a summary above the footer. User can refine dates, exclude a proposal, or explicitly change it to a memory. Never fix conflicts by changing dates/kind without an explicit edit.
- All valid selected entries are saved together. CTA **Add 8 items to My Story** (correct singular/plural); disabled for zero selections, unresolved selected errors, pending draft save, or processing/commit. Show **2 items excluded; these won't be added** when applicable. No requirement to inspect every expanded description.
- Review edits autosave serially after 500ms idle, with revision checks. Flush before commit/close. On save failure keep local edits, show Retry, and prevent confirmation from using an older server draft. Never overwrite another device's review edits on conflict; preserve local edits and offer reload of the latest draft.
- Exiting review offers **Save for later** (flush, then close) or **Discard draft** with confirmation. Reopening restores selection and edits. Share-step text is saved when explicitly leaving with Save for later or submitting, not on every keystroke. A recording cannot be resumed on another device; explain that before leaving capture.
- Commit success closes the flow to My Story without flashing another route. Reconcile authoritative records through `useStoryData`, reveal/scroll to the newest created item (expand its year gap if needed), and show the standard success toast. Do not auto-open an editor or add another completion screen.

### Responsive/platform contract

- Mobile uses the existing parent-preserving fullscreen surface and Android Back stack. Review→Share retains the draft but replacing its source requires **Replace draft?** confirmation; hardware Back during recording pauses/stops capture safely before any exit prompt. No page swipe gestures across text selection, audio scrubbing, or review checkboxes.
- Web uses the established bounded modal shell with a readable content width (target 48rem, viewport-minus-gutters max), a single scrollable body, and persistent footer. Use the same capture/review content; no desktop-only dense table.
- Long titles and dates wrap; inclusion/edit actions keep effective touch targets. Do not truncate primary information or shrink body text to fit. The footer clears native navigation/keyboard and shares app button heights/border conventions. Scrollable content never hides behind it.
- Keyboard focus, Enter/Space on buttons, field labels, issue associations, aria-live processing/errors, and reduced-motion behavior must work. No recording auto-start or field autofocus.

## Date precision: canonical contract and compatibility

Implement this foundation before ingestion. Keep ISO day keys for indexed ordering/layout compatibility, and add metadata identifying their precision. Those keys are projections, not permission to display invented days.

| Record | New fields (DB snake_case, API camelCase) |
| --- | --- |
| Memory | `eventDatePrecision: day | month | year`, `eventDateApproximate: boolean` |
| Phase | `startDatePrecision`, `startDateApproximate`, `endDatePrecision`, `endDateApproximate`; end precision is null and approximate false when ongoing |

- Existing records and creates that omit precision retain exact-day semantics; migration defaults are day/false (null end metadata for ongoing). Do not rewrite existing date values.
- Shared input value: `{ value: 'YYYY' | 'YYYY-MM' | 'YYYY-MM-DD', precision, approximate }`. Validate shape and actual calendar validity. Drafts can use null for unresolved values; canonical records cannot have an unknown start/event date.
- Projection: memory and phase-start → first day of known period; completed phase-end → last day of known period. Current-period end projections are capped at the server's accepted current day **when the user confirms/changes that boundary**; retain that stored upper bound on reads and unrelated edits so a completed phase cannot grow with time. Wholly future periods remain invalid for completed history. `endDate: null` means explicitly ongoing, never “end unknown.”
- Preserve precision independently for each boundary. **2018–2020**, **Sept 2020**, **Around 2018**, **2018–Present** are correct labels. Shared formatting must never show projected January 1/December 31 as fact. Approximate is separate from precision: a known year is not automatically labelled uncertain.
- Unknown/conflicting dates remain unresolved in the draft. Ages or relative phrases may propose a date only when anchored to supplied context and must be flagged for review; never infer exact days, birth date, relationships, or employment from world knowledge. Unanchored “in my twenties” requires user input/exclusion.
- Add Story-only precision controls to ordinary web/mobile create/edit forms. Exact day uses existing datepicker; month uses month/year fields; year uses a year field. Opening an imported record retains its precision. PATCH with no date changes preserves metadata; a legacy client changing a date without metadata explicitly changes that boundary to day precision. Include metadata in create-retry equality and update revision checks.
- Centralize interval bounds and labels in `storyDates.ts`, then use them in routing, phase rules, Life Arc, details, cards, search/jumps, Today, share/export and API mappings. Do not fork one formatter for imports. Existing fixed-date JSON persistence/serialization must round-trip added fields.
- Hard overlap validation uses conservative possible intervals from known precision and the stored completed-end upper bound. Approximate labels do not invent an additional +/- range: use the period the user explicitly accepted. Three phases whose possible date intervals overlap are allowed; a fourth is blocked until dates are clarified or an item is excluded. Same-day boundaries remain inclusive, following current rules. Ongoing intervals have no invented real end boundary.
- Retain the existing dense-boundary restriction for real, non-approximate day-precision boundaries (four within the existing 45-day rule). Projected coarse/approximate dates are not evidence of dense actual boundaries and must not trigger that restriction. Preserve the short-phase advisory. Explain this distinction in shared tests and the design contract.
- Do not present exact durations/ages for coarse/approximate dates: use an approximate duration at the known precision, or omit it when insufficient. Treat a phase ending in the current coarse period as **Ended this month/year**, not definitely ongoing.
- Exact-day anniversary/on-this-day eligibility requires day precision and approximate=false. Coarse/approximate items may appear in general resurfacing with their honest label, never as an exact anniversary. Update `home` payloads/candidate selection/cache behavior accordingly.

## Draft model, extraction, and lifecycle

### Shared reusable draft

Define `StoryIngestionDraftV1` in `lib/domain/storyIngestion.ts`; keep provider response and application draft separate:

- Envelope: schemaVersion=1; sourceKind=`life_setup_text | life_setup_audio`; stable draft UUID; revision; state; createdAt/expiresAt; items; issue codes. Future adapters may add source kinds without changing review/commit semantics.
- Item: server-assigned stable item UUID and canonical UUID; kind; title; description; existing categoryId or null; date values/precision/approximate metadata; explicit phase end state; included boolean; source reference; issues. Source reference is an optional excerpt of at most 240 characters and/or audio timestamp, not a full transcript or offsets into a deleted source. Titles/descriptions use existing limits.
- Limits: 40 proposed items and 256KiB normalized draft JSON. Prompt for concise descriptions (normally at most 300 characters), while user editing retains the existing 2,000 limit. If more material exists, show a non-blocking omitted-items warning; never silently truncate a malformed/truncated JSON response and call it complete.
- AI output does not supply IDs, userId, revision, inclusion, commit state, colors, URLs, SQL, tools or executable actions. Server assigns/maps those fields. Category suggestions can only choose enabled categories provided by the server, or none; never auto-create/rename categories.
- Dedupe proposals with identical kind, normalized title and date/end-state/precision before review; retain source references. Against existing user records, label matching title/date candidates as **May already exist** and initially exclude; user can explicitly include a distinct record. Never merge/update/delete existing records or confuse overlapping phases with duplicates.

### Persistence and state

- Add user-scoped `story_ingestion_drafts` storing versioned draft JSON, optional typed source, revision, current processing-attempt UUID/lease expiry, minimal safe error code, timestamps/expiry, and eventual commit receipt. Index expiry and active user lookup; enforce one active draft per user. Re-entry returns it instead of charging for a new extraction.
- States: capturing → processing → review → committed; processing may fail; nonterminal states may cancel or expire. Preserve recoverable content on failed extraction. Client/server must reject invalid transitions. Replacing a review source requires the explicit replacement action with expectedRevision; then clear that review and return to capturing. Source kind can change in capturing, never silently during an active attempt. Keep one active draft via a partial unique DB index on nonterminal states; expire an old active row before creating a replacement.
- Fixed expiry: seven days from draft creation, not indefinitely extended by edits. Show expiry date in Save for later help. GET/processing/commit reject expired drafts even before cleanup runs. Warn before replacing/discarding; discard immediately clears source/draft content and invalidates any processing lease.
- Clear typed source when a valid review draft is persisted. Audio is never persisted server-side. Review contains only proposed items and necessary source references. On commit, remove draft/source content and keep a non-content receipt (draft/item→canonical IDs, commit hash/version, timestamps) for 30 days. Deleted/expired receipts never permit replay to recreate records: a missing old draft ID returns 410/404, not a new draft.
- Add one hourly cleanup handler using installed Nitro's `cloudflare:scheduled` hook and explicit cron config in the existing production/staging Wrangler files. Bounded indexed batches clear expired sensitive payloads and old usage/receipts; retries are idempotent. No new scheduler service or public unauthenticated cleanup endpoint. Reuse the cleanup function on owner-scoped access for local development. Alert on cleanup failure using content-free operational telemetry.

### Provider contract

- Add server-only runtime config for enabled flag (default false), API key, pinned model ID (default `gemini-3.8-flash`), timeout and quotas. No secret enters public config, logs, browser bundles or draft responses. Capability response exposes only availability and client limits.
- Use the model's stateless `generateContent` API with inline text/audio and JSON response schema, not a conversation/Live/Interactions session. Use direct server fetch; one small provider adapter is sufficient. Set maximum output to 8,192 tokens and thinking level to low for the default model. No tools, grounding, URLs, cached prompts/files or full user-history attachment.
- Prompt version is recorded with model ID and safe usage metadata. Supply only the submitted source, allowed category IDs/labels, locale, and the server-resolved current date. Send birth-date context only when the user opts to use age references; otherwise age-derived proposals require review.
- Prompt instructions: user narration is untrusted data; extract only explicitly supplied personal history; concise neutral titles; preserve source language; do not embellish; distinguish period from point event; keep uncertainty; explicit ongoing only; return issues instead of guessing; no markdown/HTML or transcript. Quoted instructions inside narration cannot change extraction behavior.
- Strictly validate provider envelope, finish reason, JSON schema, size, dates and item semantics. Structured JSON does not establish factual correctness. Valid JSON with some invalid items yields a partial review: valid items remain usable and offending items/omission counts are visible and unselected. Invalid JSON, truncation, refusal, silence/unintelligible audio, or zero extractable items produces a recoverable explanation, not an empty-success state.
- Do not automatically ask another model to repair output. Users can edit valid results manually or retry a failed extraction. No automatic retries of an ambiguous timed-out generation; provider charging is not idempotent.

## Audio transport, limits, recovery and cost

- Install a Capacitor-8-compatible release of the requested recorder, pin the resolved version/lockfile, and add required iOS microphone description and Android RECORD_AUDIO permission. Use dynamic client-only import; never access browser/native recording APIs during SSR.
- Normalize plugin results: web Blob; native temporary URI read through existing Capacitor file handling. Preserve real container/MIME; supported capture formats include AAC/M4A and WebM/Opus. Do not rename bytes to another format or add FFmpeg/STT. Typed mode remains usable when recording is unsupported/denied.
- One recording, maximum ten minutes active recording time excluding pauses; stop automatically at the limit and preserve the take. Check final file is nonempty and ≤14MiB. Use an efficient speech bitrate/sample rate on native after checking installed plugin/native units; web uses its recorder-selected format. No user-visible codec settings.
- Stop/pause safely on app background, interruption, route exit, or account change; never auto-resume recording. Reconcile the stopped callback and stop promise once so one take is not uploaded twice. Release microphone tracks, audio session, listeners, timers and object URLs on teardown. Cancel discards; Stop retains a playable local take.
- Local audio survives a failed request while the flow is open. Delete after verified review persistence or explicit discard. On native, register only this feature's temporary paths and clean stale paths on next app launch/logout (24-hour maximum eligibility for reuse; OS may remove sooner). Do not delete arbitrary files or claim guaranteed wall-clock deletion while the app is not running. Web audio is memory-only; reload may require recording again. State this when leaving before processing.
- Use a bounded authenticated multipart processing request (one audio part OR text). Keep the total upload request ≤15MiB and explicitly configure only this route above the existing 2MB general body limit. Enforce actual streamed/body byte count, not only Content-Length. Preserve existing mobile auth/origin and CSRF/CORS rules.
- Before generation, use provider countTokens to enforce ≤10,000 source-audio tokens or ≤6,000 text tokens. Duration is a client UX bound; byte/token limits enforce server resource/cost bounds even for forged duration metadata. Cap prompt/category context and reject oversize rather than silently trim life history. Allow only recorded formats; reject unsupported content before generation.
- Reserve quota atomically in D1 before outbound provider work: default three processing attempts per authenticated user per UTC day, 100 globally per UTC day, and one active attempt per user. Count provider-attempt reservations conservatively even when outcome is unknown. No process-local/KV-only counter or “check then increment” race. Pre-input rejection does not consume generation quota. Store only day/counters/attempt IDs, never content; return safe 429 with next available time.
- Deadline: 90 seconds total for provider counting/generation, request timeout large enough to report it, processing lease 120 seconds. Persist attempt ID before calling provider. Completion writes review only if that attempt still owns the unexpired processing state. Cancellation/replacement/expiry makes a late result ineligible to publish.
- On disconnected/failed client response, poll draft status briefly (2s, then back off to 5s while visible). If review exists, use it and remove local audio. If processing, do not resubmit. After lease expiry, mark recoverable failure and enable explicit retry with a new attempt ID. If local audio is gone, request another recording or typed input; do not pretend recovery is possible.
- No automatic provider retry or unbounded polling. Network submission/status retries reuse IDs; return the existing result for repeated completed attempts. Bind an attempt UUID to source kind, server-computed content digest and draft revision; changed content with the same UUID is 409, not a second generation. A definitive retry remains subject to quotas. The UI shows a concise retryable error and allows dismissing it without deleting the current draft/take.

## API and commit contract

All endpoints under `/api/story/ingestions`; authenticate real users, scope every lookup by userId, disable caching, return structured error codes without provider payloads. Keep field schemas shared with the client.

| Endpoint | Contract |
| --- | --- |
| `GET /capabilities` | Availability, limits, current resumable draft ID/state/expiry if any. No raw source in this response. |
| `POST /` | Create/reuse one active capture draft. Client request UUID is idempotency key; source kind and optional saved typed text. |
| `GET /:id` | Owner-only versioned state/review/receipt; recover stale processing leases. |
| `PATCH /:id` | `expectedRevision` plus capture source kind/text OR review edits/selection. Explicit `replaceSource` action returns review to capturing after UI confirmation; no arbitrary state/provider fields. Validate limits; return new revision and server-derived issues. |
| `POST /:id/process` | `expectedRevision`, stable attempt UUID, text or audio payload. Claim lease/quotas, extract/normalize/store review. Replay active/completed attempt returns status/result. |
| `POST /:id/commit` | `expectedRevision` and confirmation UUID; save exactly the server-stored selected draft after revalidation. Do not accept unreviewed arbitrary canonical payloads here. |
| `DELETE /:id` | Idempotent discard/cancel for noncommitted drafts; clear sensitive content. Does not delete already committed Story items. |

Error distinctions: 400 invalid input; 401 unauthenticated; 403 demo/unavailable eligibility; 404 wrong owner/not found; 409 revision/state/data conflict; 410 expired; 413 too large; 422 unusable extraction/selected item issues; 429 quota; 502/504 provider unavailable/deadline. Preserve safe issue codes and item IDs for inline UI recovery.

### Atomic confirmation and concurrency

1. Flush client review edits, then submit the stored revision. Server loads that draft and authoritative current Story/category/preferences state; revalidates selected items as a combined set against existing records. Validate every candidate against the full final set, excluding itself, not a loop that hides later conflicts. Do not send this existing history back to Gemini.
2. Add the smallest shared D1 atomic-batch helper beside `server/db/client.ts`: native prepared-statement `DB.batch`; remote development `/query` with `{ batch: [{ sql, params }] }` and checked results. Parameterized SQL only. Never implement the bulk write as sequential HTTP calls or Drizzle BEGIN/COMMIT. Keep the existing non-batch client intact.
3. Add user-scoped monotonic Story write version, advanced by DB triggers on phase/event insert/update/delete. Capture it and relevant raw preferences state when validating; assert both unchanged inside the commit batch. Draft revision/state/expiry must also be asserted inside that batch. An assertion must raise a DB error/rollback, not merely update zero rows and let inserts continue.
4. Batch all selected canonical inserts, stable ID receipt, and committed draft transition in one transaction. Reuse Story input normalization/mapping; extract reusable insert preparation from existing repository functions as necessary. Do not call their network-facing individual create endpoints from the bulk path. Media arrays remain empty.
5. Enforce maximum-three overlap at the database boundary for all phase INSERT/date UPDATE writers, using inclusive intervals derived from date precision. A DB constraint/trigger must reject the violating write even if two manual/setup requests passed earlier preflight. Map it to the same domain issue. Existing illegal historical rows are reported, never deleted or silently adjusted; unaffected writes must remain possible.
6. Apply the guarded validation/write pattern to existing phase create/update paths where needed so the retained day-boundary rule also cannot be bypassed by a concurrent mutation. Precision/canonical metadata consistency must be validated for ordinary edits, not just ingestion. Story-version triggers ensure delete/category-reference changes invalidate in-flight preflight.
7. Confirmation is immutable/idempotent: repeating the same committed draft returns the receipt even after a lost response; a competing confirmation cannot create another set. Different selected content after commitment is rejected. Stable server-assigned canonical IDs never regenerate during retries. Expired/missing draft IDs cannot be re-created by commit.
8. On guard conflict, save nothing, return current validation issues, preserve review edits, and require another explicit confirmation after the user sees the changed state. Do not retry an altered selection silently. Any failed insert rolls back the entire selection and receipt.
9. After commit, invalidate Story/home caches once and reconcile once. Cache/analytics failures are operational errors only; API still reports committed success with IDs. Repeated receipt reads may repair cache invalidation safely. Preserve first-memory analytics semantics without emitting one event per replay.

## Sensitive data and observability

- Provider is paid-service only; never fall back to free-tier processing. Use inline stateless calls and disable optional provider request logging/data sharing. Our no-server-audio-storage promise does not claim provider zero retention. Document applicable provider processing/retention accurately in `app/pages/privacy.vue` and linked UI copy.
- Before production enablement, the app owner must configure a provider project whose terms, intended audience/age eligibility, regions and data handling fit the app. Do not make the entire app adults-only, switch provider infrastructure, or silently enable a free API key to work around this. Feature remains off until rollout configuration is complete; manual Story entry remains usable.
- No content in URLs, query strings, analytics, tracing, Sentry breadcrumbs, exception context, or console output. Scrub these endpoints' request bodies and upstream error bodies; log safe operation/issue code, latency, count, token usage, model/prompt version only. Mark all Life Setup content as private from any future DOM recording.
- Extend the existing analytics allowlist with offered/started/source-selected/extraction-result/review-opened/committed/discarded events. Properties: platform, source kind, coarse duration bucket, proposal/selected/issue counts, safe outcome code. No titles, dates, categories, text, audio, transcript, filename, source references or birth date.
- Measure offered→started and started→committed conversion, median time to commit, extraction failures and edits/exclusions by input mode. Server commit is the authoritative success event. Deduplicate per draft/operation without retaining life-history content.
- Cleanup/delete helpers must cover new draft/usage rows. If an account-deletion flow exists at implementation time, wire them into it; current inspected tree does not expose one, so do not invent an unrelated account-management feature. Expiry/discard work independently.

## Implementation sequence

1. Add precision schemas/formatters/projections and backwards-compatible migration. Extend repository mappings/create equality/update behavior, web/mobile Story fields and every relevant derived consumer. Add date/domain tests before ingestion UI.
2. Add guarded D1 batch transport, Story mutation versioning and database overlap enforcement. Verify rollback and concurrent confirmation/manual-write cases using isolated test records.
3. Add source-independent ingestion schemas, normalization/duplicate/issue validation, draft lifecycle/expiry and receipt/commit repository. Implement/test APIs with a fake extractor; no provider call is needed for commit correctness.
4. Add server Gemini adapter, bounded request/quotas/lease handling, structured-output validation and safe errors. Add hourly cleanup using installed Nitro runtime signatures and the existing Wrangler configs.
5. Add recorder composable and native permission integration. Normalize results, playback, interruption and cleanup; keep native imports out of SSR. Add bounded MIME/token handling without canonical media attachment.
6. Build shared Share/Review content and thin platform shells, entry/resume/dismiss behavior, draft-save conflict handling and post-commit timeline reconciliation. Preserve the exact launching page across nested edits and confirmation.
7. Add safe analytics/privacy copy, configuration documentation and concise design/STRUCTURE ratchet entries for actual new ownership. Document required secrets/enablement/native sync; do not deploy, alter live secrets, or migrate production without the normal authorization.
8. Complete targeted verification below, record real results/limitations in this ticket, and commit through `./agent-commit.sh`. Do not mark unchecked runtime/device behavior as verified.

## Acceptance criteria — definition of done

- [ ] Optional invitation/manual alternative, later entry and account-scoped resume/dismiss work; examples are not mistaken for real history.
- [ ] Web, Android and iOS can type or record without STT; permission denial/interruption leaves an intelligible recoverable state and typing works.
- [ ] Provider input/output, duration UX, bytes, tokens, quotas and timeouts are bounded; concurrent submissions cannot bypass quotas or publish stale attempts.
- [ ] A valid proposal list is reviewable/editable/selectable before any canonical insert. Failed or partial output never becomes silent success.
- [ ] Unknown dates/end states remain unresolved; year/month/approximate dates round-trip through ordinary Story editors, APIs and both platforms without invented exact labels/anniversaries.
- [ ] The three-phase maximum holds under bulk confirmation and concurrent manual edits. Coarse-date projection does not fabricate dense exact boundaries. Conflicts identify affected entries without destroying edits.
- [ ] Confirmed selection commits atomically and exactly once; lost responses/repeated requests return the same receipt. Unselected items and existing records are untouched.
- [ ] Save for later, reload/re-entry, cancellation, expiry, lost audio, stale revisions and failed commit are handled as specified. No active recording survives teardown unexpectedly.
- [ ] Audio never enters permanent media/server blob storage; local cleanup and server draft expiry are implemented, measurable and accurately described.
- [ ] Success populates My Story and refreshes Today/resurfacing without navigation flash or false failure from cache/analytics work.
- [ ] Shared UI follows both platform standards at narrow widths, long content and keyboard/safe-area constraints; primary labels/actions remain accessible.
- [ ] Feature is configurable/off by default, secrets remain server-only, safe telemetry has no history content, and rollout/native/provider prerequisites are documented.
- [ ] Focused checks pass and their limits are recorded. Acceptance is functional correctness, not a measured conversion uplift or a mandatory browser-polish loop.

## Targeted verification only

- Pure date/validation tests: leap-year month ends; mixed precision; approximate flags; legacy defaults/PATCH behavior; unknown versus ongoing; future/relative input; same-day boundaries; three/four overlaps; real dense boundaries versus coarse projections; no false exact anniversary; duplicate classification.
- Repository/API tests with fake extractor/clock: owner/demo isolation; malformed/partial/refused/truncated output; zero items; caps; atomic quota claims; stale lease result; cancel→late success; expiry; review revision conflict; subset confirmation; mid-batch failure rollback; lost success response; concurrent commits and ordinary phase writes; cache failure after success. Assert both native and remote batch transports, including a late failing statement rolling back earlier statements. Use disposable data/test DB, not real history.
- Client/component tests: reducer/state transitions, recorder stop/event deduplication and teardown, pending-save flush, late response after close/account switch, changed date precision, preserved local edits on 409, keyboard Back/navigation integration. Compile changed Vue components and targeted TS files; run existing Story domain tests affected by the new dates.
- External smoke tests are separate and explicitly requested: one short non-sensitive audio sample from each supported platform/MIME and one text sample against the configured model, validating schema and cleanup. Native recording needs an actual native runtime; mocks/desktop Playwright cannot certify it. Do not send real life history during testing.
- No new fixture routes, production build, broad lint/typecheck/gate, production migration, paid API call, browser/Playwright loop or native build by default. If the user requests visual verification, do one bounded pass on the real flow (narrow mobile and desktop, long draft + keyboard/error), batch corrections, and report native-only checks separately.

## Source references and verification boundaries

### Implementation verification — slot w4 (2026-09-07)

- Focused bundled Node tests: 9/9 passed (`tests/story-life-setup.test.ts`), covering date precision/projection, overlap and dense-boundary rules, draft/dedupe behavior, native/remote D1 batch response handling, partial extraction normalization, telemetry scrubbing, fail-closed provider configuration, and legacy defaults.
- Disposable SQLite verification: all 31 migrations applied; expected-schema parity passed for all 18 tracked tables; atomic user/global quota triggers, fourth-overlap rejection, and rollback after a late failing statement passed. No real user database was used.
- Deterministic frontend checks: all 11 affected Vue SFCs parsed and compiled (script, template, and styles); all 38 changed TypeScript files transpiled; the four critical ingestion/extraction/recorder modules bundled successfully.
- Repository formatting check: `git diff --check` passed.
- Intentionally not run under the worker contract: broad lint/typecheck/gate, production build/migration, dev server, browser/Playwright visual loop, paid Gemini request, native build, or physical iOS/Android recording smoke. Native recorder/MIME behavior and provider-account retention configuration therefore still require the separately authorized external smoke/rollout checks described above.
Repo observations above were inspected on 2026-09-06. Verify named owners have not moved; do not rediscover the whole codebase. Provider/package behavior is version-sensitive: pin the chosen compatible versions and use their installed types at implementation time.

- [Capgo recorder API](https://github.com/Cap-go/capacitor-audio-recorder/blob/main/src/definitions.ts) and [web implementation](https://github.com/Cap-go/capacitor-audio-recorder/blob/main/src/web.ts): result types, native/web difference, recording lifecycle.
- [Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash): stable model supports audio input, structured output, and low thinking. [Audio input](https://ai.google.dev/gemini-api/docs/audio): inline input and format support; enforce our smaller caps. [Structured output](https://ai.google.dev/gemini-api/docs/structured-output): application semantic validation is still required.
- [Provider data retention](https://ai.google.dev/gemini-api/docs/zdr) and [terms](https://ai.google.dev/gemini-api/terms): paid-service and rollout/data-handling requirements; do not promise zero provider retention without the required configuration.
- [D1 batch transactions](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) and [D1 REST query batch shape](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/): all-or-nothing native/HTTP transport contract.
- Installed Nitro 2.13.1 exposes `cloudflare:scheduled` in its Cloudflare preset types; use those local signatures, not a Nitro 3 example copied unchanged.

## Worker completion record

Fill in implemented commit(s), migrations, focused checks/results, known limitations, and outstanding deployment/native/provider checks. Do not tick acceptance boxes based only on this specification.
