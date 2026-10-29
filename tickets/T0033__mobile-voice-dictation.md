# Ticket T0033 - Mobile voice dictation

Type: ui
Created: 2026-09-23
Status: Ready for implementation


## Status

**Not in v1** (owner, 2026-10-14). The unlanded w4 branch stays as is; revisit after the public release ([T0045](T0045__production-beta-and-public-release.md)).

_As of 2026-10-11._
- **Outcome so far:** The ticket header says "Ready for implementation", but the work exists in slot w4 (branch agent/T0033, 3 commits dated 2026-09-23, "Implement native mobile voice dictation across writing surfaces", 32 files, plus a review-fix commit). The branch is ahead of origin/dev by 3 and is not in the root dev or main history, and no T0033 branch is on origin. Its slot working tree has only a `scripts/agent` modification.
- **Verified evidence:** Slot w4 contains `docs/mobile-dictation.md`, `tests/mobile-dictation.test.ts` and `scripts/test-mobile-dictation`. These files are absent from root dev. No acceptance box is checked (0/9).
- **Remaining:** Land the branch via the slot/PR flow and tick the boxes. The doc says no native compilation or device recognition was verified. Real Android and iPhone checks are required (iOS needs macOS/Xcode) along with a newly synced native binary. Store privacy disclosures need review.
- **Decisions needed from the human:** Land the unlanded w4 branch now? Accept iOS pending until Xcode access? Update the ticket status to "Implemented, awaiting device verification"?

## User summary

Add optional speech-to-text to the native Android/iOS writing surfaces where speaking materially reduces effort. Tap a microphone, see a live transcript, stop, then edit the inserted text normally. Existing writing must never be replaced or damaged.

Use `@capgo/capacitor-speech-recognition`. This is a faster way to type, available to Free and Pro; it is not an audio journal or an AI feature. Guided Life Setup continues to use the already-installed `@capgo/capacitor-audio-recorder` for recorded audio sent to its separate extraction flow.

## Objective and scope

Deliver one reusable native dictation capability, its shared accessible controls, safe insertion into plain-text and rich-text inputs, native setup, narrowly scoped analytics, and deterministic tests of the failure-prone logic. Integrate all locations marked Include below. Preserve each feature's current validation, saving, account ownership, navigation, and web behavior.

Out of scope: web/PWA/browser speech recognition, audio recording/storage/playback for dictation, cloud STT fallback, alternative providers, AI summaries or conversational voice, custom/on-device model development, Guided Life Setup redesign, billing changes, background listening, continuous push-to-talk, automatic listening restarts, general editor/settings refactors, backend/schema changes, and new analytics dashboards. Do not add microphones to all form fields.

This ticket supersedes the generic ticket template's gate/browser instructions: do not run `pnpm build`, lint, typecheck, gate, integration/E2E suites, or browser/Playwright visual checks. Those are handled later. Run only the focused deterministic checks below. Report native device checks as pending when hardware is unavailable; never claim mocks verify native recognition.

## Findings and authoritative owners

Inspected root at `fca2f78c4`. Reconcile with subsequent changes without overwriting them.

| Area | Existing owner / finding | Preserve / implication |
| --- | --- | --- |
| Native dependencies | `package.json`, `pnpm-lock.yaml`: Capacitor core/platforms 8.4.1, Nuxt UI 4.6.0, audio-recorder 8.2.7; speech recognition absent | Add the speech plugin without upgrading the native stack or replacing audio-recorder. |
| Platform detection | `app/utils/capacitorRuntime.ts`, `app/composables/useMobileShellRuntime.ts` | Native runtime is the eligibility boundary. A narrow browser/mobile-shell preview is not native. |
| Today summary | `app/components/mobile/today/MobileTodayJournal.vue`; parent `app/pages/app/index.vue` | Native textarea, 500-character maximum, `update:summary` emission, existing resize behavior. Parent owns saving/date. |
| Journal writing | `app/components/mobile/journal/MobileJournalEntryModal.vue` | Summary textarea max 500; long form is Nuxt UI `UEditor`, TipTap, `content-type="markdown"`. Draft watchers autosave after 650ms. `prepareForDateChange`, close/navigation, workspace switching and example read-only state matter. |
| Actual rich editor | Nuxt UI's `node_modules/@nuxt/ui/dist/runtime/components/Editor.vue` exposes its TipTap editor through slot/ref | Use this instance's document transactions. `UEditorCompat.vue` exists but is not the active `UEditor` resolution; do not modify an unused compatibility component. |
| Story notes | `app/components/mobile/story/MobileStoryEditor.vue`, `app/utils/storyFormLimits.ts` | `description` max 2000; same editor handles memory/phase and setup proposal drafts. Existing dirty/discard protection and draft-vs-canonical persistence remain authoritative. |
| Weekly reflection | `app/components/reviews/WeeklyReviewBody.vue`, `app/pages/app/review.vue` | Shared web/mobile body; note max 1000, explicit save, week identity, revision-conflict handling. Only show the new control in native runtime. |
| Habit forms | `app/components/mobile/habits/MobileHabitCreateFlow.vue` | Title 60, optional description 240; infrequent configuration, not substantial daily writing. Defer dedicated dictation here; OS keyboard dictation remains available. |
| Existing audio flow | `app/composables/useLifeSetupRecorder.ts`, `app/components/story/setup/LifeSetupFlow.vue`, `useStoryLifeSetup.ts` | File-backed audio, pause/resume, upload/extraction, owner-scoped temporary file cleanup. Reuse only a small microphone ownership guard. Speech must not call its recorder or ingestion endpoints. |
| Native interaction | `useNativeCapabilities.ts`, `useMobileNativeContracts.ts`, `useMobileOverlayBack.ts`, `app/plugins/capacitor-native.client.ts` | Reuse haptics, keyboard/network state, runtime gates, lifecycle/Back conventions. Do not put speech-specific state in the already broad capabilities module. |
| Native projects | `android/app/src/main/AndroidManifest.xml`, `android/variables.gradle`, `ios/App/App/Info.plist`, `ios/App/CapApp-SPM/Package.swift`, `capacitor.config.ts` | Android min 24 / target 36; iOS deployment 15.0, SPM. Microphone permission exists; speech usage description and Android recognition-service query are absent. |
| Privacy / analytics | `app/composables/useAnalytics.ts`, `lib/domain/analytics.ts`, `app/utils/analyticsClientControl.ts`, `lib/observability/sentry-scrub.ts`, `sentry.client.config.ts` | Consent-gated capture and closed property contracts. Autocapture, replay and console collection are disabled. Extend these owners; never bypass them. |
| Verification conventions | `tests/story-life-setup.test.ts`, `tests/security-privacy.test.ts`, `tests/support/nuxt-imports.ts`, `scripts/test-life-setup` | Use existing `node:test` + esbuild approach and dependency-injected controllers; no new test framework. Do not run the mixed Life Setup integration suite just to test a microphone lock. |

### Included locations and exact placement

1. Today day summary: microphone alongside the summary field in its own compact trailing action area, not in status controls or over text. Parent supplies a stable account/day target key.
2. Journal day summary: same action/control family in the quick drawer and full Summary workspace; these are the same field, not separate dictation sessions.
3. Long-form Journal: microphone at the leading side of the formatting controls. While active, Stop and Cancel remain visible outside the horizontally scrolling formatting track. Preview sits between toolbar and editor in the owning scroll/layout, without covering text.
4. My Story memory and phase descriptions: action adjacent to the Notes/description field; also available when that same mobile editor edits a Guided Life Setup proposal. This edits proposal text only and does not invoke AI.
5. Weekly Review reflection note: adjacent to the note field on native only. Final text changes the existing local note; the user still chooses Save reflection.

No microphones on titles, search, account/auth fields, numeric habit logging, tags, categories, status labels, share-poster copy, or Guided Life Setup's Write/Record entry screen. The latter already has the appropriate voice workflow. No controls on examples, demo/read-only contexts, unresolved records, or fields currently unavailable for editing.

## Resolved architecture

### One owner for recognition, small field adapters

- Create a native-only, lazily initialized `useMobileDictation` capability and a dependency-injected controller that can be tested without a device. A suggested split is `app/composables/useMobileDictation.ts` plus `app/utils/mobileDictation.ts`; keep Capgo types/calls behind this boundary.
- The controller owns capability/permission checks, listener handles, session generation/native session ID, bounded timers, transcript preview, start/stop/cancel, lifecycle interruption and normalized failures. Feature components receive state and settled text, not raw Capgo events.
- Share one active controller per client Nuxt application, created lazily by a composable. Do not add a startup plugin or module-scope reactive singleton. Keep transcripts/target editor references out of SSR payload state, storage, URLs and persistent global stores; client-instance private state is sufficient. Reset on auth-owner change.
- Use a shared `MobileDictationControl.vue` (name may follow local conventions) for microphone/status/stop/cancel/preview/recovery presentation. A plain-text field adapter and rich-editor adapter own safe insertion. Do not replace existing inputs or fork whole feature editors.
- A session binds to account ID, feature/field enum, record or draft identity, and editor instance/generation. IDs are internal only. Every completion validates that identity again before writing.
- Shared state, failures and timers must not outlive their owner. Unmounting an inactive control must not stop another control's session. Remove individual listener handles, never global `removeAllListeners()`.
- Preserve the plain-adapter pattern described in `useLifeSetupRecorder.ts`: do not return a raw Capacitor proxy from an async factory, because synthesized `then` can make it behave as a thenable. Lazy imports must not activate a web recognizer or make SSR load native functionality.

### Microphone ownership, not a combined recorder

Add one small client-scoped lease/guard shared by dictation and `useLifeSetupRecorder`'s native recording path. Acquire synchronously before async permission/start work. A competing owner gets clear busy feedback, never silently interrupts the first owner. Release only for the acquiring generation, on denied/start-failure/completed stop/cancel/teardown. Retain the lease through Life Setup pause/resume because its audio session still belongs to that recording. A failed cleanup must not advertise readiness for another microphone owner.

Leave Life Setup's file handling, permissions API, audio upload, retry and AI semantics intact. Do not wrap the two provider permission objects into a misleading common permission state: recorder uses `recordAudio`; speech uses `speechRecognition`, which combines speech and microphone grants on iOS. Do not change the existing browser recorder path.

## Provider contract and platform setup

Pin `@capgo/capacitor-speech-recognition` **8.3.2** and update the lockfile. Its published peer dependency is `@capacitor/core >=8.0.0`; SPM supports iOS 15.0. Inspection found no stack incompatibility. Revalidate only if the repo's stack or this exact package is unavailable; do not evaluate other providers.

Use inline recognition: `popup: false`, `partialResults: true`, `maxResults: 1`, punctuation enabled where supported. Keep `continuousPTT` off and omit Android segmented-silence options. Use the default platform recognizer path (`useOnDeviceRecognition: false`); opt-in newer on-device engines/model downloads and automatic fallback between engines are deferred. This avoids making unverified language/model availability part of v1 while accurately disclosing OS/provider processing.

Published 8.3.2 behavior that must shape the adapter:

- `start()` resolves promptly with partial results enabled; it does **not** represent transcript completion. Both intermediate hypotheses and final results arrive through `partialResults`.
- In this mode treat `matches[0]` as a replacement hypothesis, not a delta and not multiple sentences. No generic `finalResult` or `isFinal` event is exposed. `accumulatedText`/`accumulated` relate to modes we are not enabling; do not concatenate them with matches.
- Subscribe before starting to `partialResults`, `listeningState`, `error` and `readyForNextSession`. Lifecycle/errors carry native `sessionId`; partial events do not. Use serialized sessions plus app generation checks to reject stale callbacks, and wait for prior native teardown before arming another listener generation.
- Native `readyForNextSession` is emitted before the final `stopped` lifecycle notification. Latch both signals; do not immediately restart/reassign the target on the first signal.
- Android `stop()` resolves before asynchronous finalization; its source has a 500ms stop fallback. iOS legacy `stop()` cancels the task while cleaning up, so it may not produce a fresh final result. Retain the last non-empty preview before requesting Stop, accept later same-session revisions, and settle once after teardown. Never erase useful preview merely because a terminal payload is empty.
- `forceStop({ timeout })` exists for bounded cleanup and can emit a cached partial with `forced: true`. Its promise is not by itself evidence of Android teardown. Use it once after a normal stop timeout, not as a polling/restart loop.
- `checkPermissions()` / `requestPermissions()` return `{ speechRecognition }`. `available()` and permission are different facts. `getSupportedLanguages()` may return an empty list on Android 13+, which does not mean speech is unavailable.

Native configuration:

- Android: retain `RECORD_AUDIO`; add top-level `<queries><intent><action android:name="android.speech.RecognitionService" /></intent></queries>` for modern package visibility. Do not add storage/background microphone permissions or make microphone hardware a required install capability.
- iOS: retain microphone usage and add `NSSpeechRecognitionUsageDescription`. Suggested speech copy: "All My Days uses speech recognition when you choose to dictate text. Your device's speech service may process audio online." Update microphone copy to cover both dictation and existing chosen audio/video recording, without claiming on-device-only processing.
- Regenerate relevant native plugin references through Capacitor's existing Android/SPM sync workflow; preserve `scripts/normalize-capacitor-android.mjs` and Firebase configuration. Do not hand-edit generated dependency paths or introduce CocoaPods. Native dependency sync is permitted; native/web compilation is deferred to the later gate/device pass. Do not run `pnpm mobile:sync` here because it generates the app; use the underlying sync workflow against existing assets, and report missing generated prerequisites if necessary.
- A native binary update is required. An older binary missing the plugin must show unavailable behavior, not crash or call the web implementation.

## Interaction and content rules

### Idle, permission and capture

- Gate rendering using actual native runtime and editable context. Probe capability lazily on mount of an eligible control, with no permission prompt; cache briefly for the current foreground session and recheck on user retry/resume. Browser SSR/preview renders neither a microphone nor an empty reserved gutter.
- Keep the control understandable when unavailable: a tap can reveal "Dictation isn't available on this device. You can still type." Do not leave a disabled mystery icon or prompt repeatedly. Capability failure does not disable typing or saving.
- On first use, show a compact native-style explanation with Continue and Not now: "Dictation uses your device's speech service, which may process audio online. All My Days does not store the recording." Persist only a versioned acknowledgement scoped to account/device, using the app's local-storage conventions with failure-safe access. Do not claim that the platform/provider never retains audio. Declining keeps typing available and must not become analytics consent.
- Request permissions only from the explicit user action. `prompt` / `prompt-with-rationale` may request; `denied` uses calm settings guidance instead of another prompt. On iOS this combined denial may be either permission or a system restriction: name both microphone and speech recognition, without asserting which one was denied. No new settings-launcher plugin just for this; accurate OS-settings instructions are sufficient. Recheck after returning.
- Permission dialogs can temporarily background the app. Do not classify their visibility transition as interrupted listening. After permission resolves, start only if the original target remains valid and the app is foregrounded; a cancelled/stale request never starts later.
- Immediately show Starting, then Listening only when native start is acknowledged. Show elapsed time and clear Stop and Cancel actions. Use one light existing haptic on confirmed start; no repeated haptics for words, animated waveform requirement, or custom beep/volume changes.
- Tap-to-start / tap-to-stop, no hold gesture or pause mode. Native silence/end-of-speech completes the utterance; another tap starts a new one. No automatic restart after silence, error, backgrounding or permissions return.

### Preview and safe insertion

- Display live text in an adjacent, plainly rendered preview labelled Listening. **Do not write partial hypotheses into feature models, autosave, or TipTap history.** Interim results may revise earlier words and are not yet saved text.
- Capture the caret before microphone activation steals focus. Insert at that caret; if a range is selected, insert after its end without replacing the selected content. If the field has never had a valid caret, append at the end. Existing text and formatting remain intact.
- During starting/listening/settling, temporarily make the target editor read-only, with the preview and Stop/Cancel still accessible. Temporarily disable formatting actions that mutate that document. Other fields need not be locked. On completion/failure restore the original editability, never enable a read-only example. Resume manual editing on user focus; avoid forcing the keyboard open just because recognition ended.
- For ordinary end-of-speech or explicit Stop, insert the latest settled non-empty hypothesis exactly once. It is editable text, not an accuracy guarantee. Do not add an extra confirmation step for normal completion. Preserve existing autosave/manual-save behavior after the one insertion.
- Plain-text insertion preserves prefix/suffix and emits through the existing update path so autoresize and dirty tracking run. Add a boundary space only where adjacent word characters would otherwise join; preserve whitespace/newlines and avoid unwanted spaces in no-space scripts. Do not trim or rewrite existing content.
- Rich-text insertion uses TipTap/ProseMirror text nodes/transactions at the captured position, with existing allowed marks. Do not insert transcript as HTML or parse it as Markdown: spoken `<...>`, links, asterisks and backticks must be literal text. Preserve headings/lists/links/paragraphs and the Markdown serialization owner. Group the inserted utterance into one independent undo step so Undo does not also remove prior typing. Do not replace the entire document with string concatenation or `setContent()`.
- Recheck target identity and source document/value revision before inserting. If the source changed externally, do not apply a stale caret or snapshot: stop capture and retain a recoverable preview on that same owner, with explicit "Add at end" and Discard actions. If the record/account has changed, discard transient speech and never write to the new target.
- Respect the existing 500/2000/1000 limits. If the entire insertion including boundary spacing will not fit, do not silently truncate or partially save it. Keep an editable local transcript preview, state that it is too long, and offer Add text only once it fits, or Discard. Existing content is untouched. Long-form Journal retains its current rules; cap a transient utterance at 10,000 Unicode code points as a resource safeguard, stop capture at that boundary, and clearly expose the captured preview rather than silently saving clipped text.
- Cancel discards only the active utterance/preview and never rolls back pre-existing typing, earlier dictated utterances or already persisted content. It invalidates the generation before awaiting native shutdown, so forced/late partial results cannot insert anything.

### Lifecycle and bounded recovery

Model at least idle, requesting permission, starting, listening, settling, recovery-preview, and unavailable/failed states. Keep terminal outcome separate from native resource readiness.

- Once permissions are resolved, bound capability/start bridge waits at 10 seconds, an active utterance at 60 seconds, and normal stop settlement at 2 seconds. On stop timeout call `forceStop({ timeout: 1000 })` once and allow up to 2 additional seconds for teardown. Put values in one controller policy, not scattered timers. A permission dialog itself has no timeout that silently cancels the user's decision.
- If cleanup cannot be confirmed, typing becomes usable and the preview remains recoverable, but further native recording is blocked with a reopen-app instruction. Do not unlock the shared microphone merely because a timer elapsed. A late verified teardown can clear that blocked state, but cannot insert a discarded utterance or mutate a later session.
- Rapid/double start, stop during start, duplicate terminal events, error followed by stopped, ready-before-stopped, and late permission/start resolution must have one outcome, one insertion at most and no leaked listeners. Avoid polling. Any in-flight start cancelled before completion must be shut down when its late result arrives; it must not overlap a subsequent owner.
- Background/app visibility loss after recording starts: stop promptly, never resume automatically. Keep the latest preview transiently for the same mounted owner; after foreground return show "Dictation stopped" with Add text / Discard if words remain. Calls, audio interruptions, recognizer/service errors and network failures use the same recovery pattern. No recognized words means no insertion and a concise retry/typing message.
- Explicit Stop/time-limit/natural completion are ordinary completion, not interruptions. No-speech/no-match with empty text is a benign outcome, not an exception sent to Sentry. Other failures use an allowlisted app failure code and safe copy, never raw native errors.
- Before user-initiated field/workspace/date/week changes, dismissal or navigation, stop capture. If a non-empty preview remains, offer Use text / Discard / Stay using existing confirmation primitives. Use text settles into the original field before running its original navigation/save guard; Discard discards only the utterance; Stay leaves the original field and preview open with listening off. If insertion cannot succeed (limit/conflict), stay for recovery. Never bypass journal save failure or Story discard protection. A transition without words can cancel directly. Forced record replacement/unmount invalidates the old owner and drops its preview before any new target can bind.
- Android Back first stops listening and leaves the writing surface open with the captured preview available; subsequent Back follows the existing surface's dismissal protection. Compose with the existing topmost overlay stack; do not install an independent global Back listener.
- Logout/account replacement immediately cancels, clears all transcript/target/recovery state and releases resources safely; no cross-account carryover. App termination may lose an uncommitted utterance; no new persisted dictation draft or promise of crash recovery.

### Language and network

- No app language preference currently exists. Default to the first valid device/WebView preferred BCP-47 locale from client `navigator.languages` / `navigator.language`; if unavailable omit `language` so native defaults apply. Never hardcode `en-US` or derive speech language from time zone. Canonicalize underscore/hyphen forms safely.
- Provide a quiet Language option beside the dictation control's auxiliary help, not a new account settings section. Default is Device language. Where `getSupportedLanguages()` returns a list, show those locale names with readable `Intl.DisplayNames` labels and safe code fallback; when it returns no list, offer the valid device preferred languages. An empty list must not block the default. Bound optional list loading and allow dictation without it. Keep an explicit selection for the current client session only; reset on logout. Do not switch languages during an active utterance or automatically retry in English.
- Unsupported locale: retain typed content, explain that this language is unavailable, and offer another listed/device language or typing. Installed service/model/network availability can change between checks; catch start/runtime failures even after successful discovery.
- Do not block solely on `useNativeNetworkState().connected === false`: the OS may support offline recognition. Try the native service and handle its outcome. No offline guarantee, audio buffering for later upload, server fallback, or app-managed model download. Do not restart when connectivity returns.

## Privacy and lean analytics

- Dictation introduces no audio file/blob/R2 upload or backend transcription endpoint. Recognized text becomes ordinary private product content only when inserted through its existing editor/save path.
- No transcript, audio, transcript hash, field value, record/date ID, title, document snapshot, native error message, recognition alternatives, or private URL may reach PostHog, Sentry, console logs, breadcrumbs or diagnostic reports. Do not use existing journal/habit names as native contextual hints.
- Audit the new native bridge boundary as well as app logs. Capacitor debug logging can expose bridge payloads. Set `loggingBehavior: 'none'` in `capacitor.config.ts` for this sensitive native path (the option is app-wide); retain intentionally safe app observability through existing Sentry scrubbing. Document that native bridge logs must not be re-enabled while dictating personal content. Do not broaden telemetry collection/replay to debug speech.
- Use `useAnalytics().capture` only, honoring existing optional consent. Extend `lib/domain/analytics.ts`'s event names **and** per-event property/value validation; adding names alone is insufficient.
- Use four events: `dictation_capability` once per foreground capability result change (not per field/render); `dictation_started` on native start; `dictation_ended` once per user-initiated capture attempt with outcome `completed`, `failed`, `cancelled`, `no_speech` or `interrupted`; and `dictation_completed` once after non-empty text is actually inserted. Failures are measured by the `failed` ended outcome plus an allowlisted failure category, not a redundant fifth event. Capture end and insertion are separate facts: recovered text may be inserted after a failed/interrupted capture. No word/partial events or persisted session identifier is needed.
- Safe properties only: fixed surface enum (`today_summary`, `journal_summary`, `journal_entry`, `story_description`, `weekly_reflection`), platform, capability/outcome/failure enum, and duration bucket (`under_5s`, `5_to_15s`, `15_to_30s`, `30s_plus`). Failure categories are `permission_denied`, `unavailable`, `unsupported_language`, `network`, `busy`, `start_timeout`, `cleanup_timeout`, `native_error`; never send a raw provider code. Add locale as an allowlisted language category from canonical device/selected locale, mapping unrecognized codes to `other`/`unknown`; do not allow arbitrary strings through the generic analytics scrubber.
- `dictation_completed` measures text inserted into the draft, not successfully saved or retained forever. Defer persisted-retention/used measurement rather than infer it from whole-document changes or add database provenance. Existing ordinary save/activation events continue to measure product actions. Document this limitation in `docs/lean-analytics.md`.
- An analytics/Sentry failure must never prevent typing, recording cleanup, insertion or saving. Errors from expected native operations are caught locally and mapped before any reporting; synthetic sensitive canary strings must be dropped by analytics and not forwarded as error extras.

## Design contract

Read `DESIGN.md` and the `Invariants:` comments of the owners you touch; follow canonical Today journal, Journal toolbar, Story editor, bottom sheet, fullscreen, confirmation and icon-action patterns. `design/mockups/journal.html`, `design/mockups/story.html` and `design/mockups/today.html` are contextual references, not authority to redesign accepted screens. There is no approved voice-specific mockup; the placement/state requirements above are the design directive.

Use Nuxt UI controls, existing mobile semantic surface/divider/text tokens and app Lucide icon conventions. Add shared microphone/stop identifiers to `app/utils/appIcons.ts` if reused; never use hover-only controls. Minimum 44px effective targets, visible focus, explicit Start dictation / Stop dictation / Cancel dictation accessible names, non-color state indication, and a polite status live region. Announce transitions and completion, not every interim word. Preview text is selectable/readable private content and wraps; no fixed-height clipping, new full-screen recording UI, permanent large explanatory card, or competing scroll owner.

Keep Stop/Cancel reachable with large text, narrow width, landscape/short height and keyboard present. Preserve safe-area ownership. Haptics supplement visible state. Record durable behavior in the new owner's `Invariants:` comment and add one `DESIGN.md` index line for it; update `STRUCTURE.md` only for the new capability/microphone ownership boundary, not per-field changes.

## Ordered implementation

1. Add/pin the plugin and native permission/visibility configuration; inspect installed definitions against the researched API contract. Preserve native normalization and record any native-sync environment limitation.
2. Implement the testable speech controller, normalized failure contract, session guards, bounded teardown and shared microphone lease. Wire only the necessary lease acquisition/release into native Life Setup recording.
3. Implement plain-text and TipTap insertion adapters plus the shared control. Prove revision/owner checks and interim isolation before attaching autosaving Journal.
4. Integrate Today/Journal first, including all close/date/workspace/Back paths; then Story descriptions and Weekly Review. Keep existing field limits, readonly/demo checks and saving behavior.
5. Add privacy explanation, language choice, safe analytics contracts and native logging protection. Add concise operation/design documentation.
6. Run the focused deterministic tests below, review changed contracts and document native human verification still required. Do not broaden into general build, integration or visual testing.

## Minimal verification

Add `tests/mobile-dictation.test.ts` with an isolated `scripts/test-mobile-dictation` runner following the existing esbuild + `node --test` convention; it must require no database, network, browser or native runtime. A package script is optional. Use fake native listeners/promises, timers, lifecycle and target adapters; avoid tests that merely assert CSS/source strings.

| Critical test group | Required evidence |
| --- | --- |
| Recognition reconciliation | Revising/repeated/empty hypotheses; final on the partial stream; Android delayed stop; iOS stop without new final; ready-before-stopped; one insertion/terminal analytics outcome. |
| Cancellation / races | Double start, cancel during permissions/start, late start cleanup, stale partial after cancel, listener registration failure, old account/record events, stale release not releasing a new owner, failed cleanup blocks restart. |
| Insertion | Non-empty prefix/suffix, no caret, selected range preserved, Unicode/RTL/no-space scripts, length boundary/overflow, changed target revision, literal Markdown/HTML characters, rich document structure and one-step undo. Exercise the actual shared ProseMirror transaction helper with existing dependencies; add no browser test framework. |
| Lifecycle / permissions | Prompt/granted/denied/restricted-as-denied, OS permission dialog visibility, no recognizer/missing binary plugin, interruption with preview recovery, time limit, empty/no-speech outcome, foreground never auto-starting. |
| Ownership | Dictation vs dictation and native Life Setup recording/paused recording; failure and teardown release paths. Keep this at controller/unit level. |
| Privacy / locale | Consent off, unknown properties/raw errors/transcript canary rejected, exact lifecycle counts, invalid locale fallback, Android empty supported-language list, offline attempt/failure with typing retained. |

Do not add backend/integration tests. No tests run as part of authoring this ticket.

## Acceptance criteria

- [ ] All five included writing locations have the same discoverable native dictation behavior; web and browser mobile preview have no speech UI/import side effects.
- [ ] Explicit permission/disclosure flow, denied/unavailable handling, device-language default and optional language choice work without blocking ordinary writing.
- [ ] Live preview never changes a saved draft; Stop/natural completion inserts one utterance once, preserving old text, formatting, limits and existing save semantics.
- [ ] Cancellation, interruption, field changes, Back, account changes and late callbacks cannot lose existing content, write into another record, leave a recording running, or overlap native microphone owners.
- [ ] Native stop/restart is bounded and respects actual teardown; no polling/restart loop or stuck spinner. Cleanup uncertainty is surfaced honestly.
- [ ] Shared speech integration is isolated from Life Setup audio extraction; its current audio-recorder provider and recording lifecycle continue to work.
- [ ] No private speech data reaches observability/analytics/logs; safe events remain consent-gated and accurately describe insertion rather than saved retention.
- [ ] Android manifest/iOS usage keys/dependency registration are supplied; no web STT or unsupported on-device privacy claim is introduced.
- [ ] Focused tests pass; new design/operation documentation names constraints and outstanding device verification. No excluded checks run.

## Human integration and essential device checks

No vendor account, API key or new backend deployment is required. Install a newly synced native binary; web live reload alone cannot add the plugin. Use the existing `./agent mobile <slot> android-live` workflow during the later device pass. iOS compilation/device testing requires the existing macOS/Xcode workflow; WSL/browser preview cannot validate it. Store privacy disclosures must accurately mention OS speech-service processing; review them before release.

Use synthetic, non-sensitive dictation for initial testing:

| Device case | Minimal check |
| --- | --- |
| Real Android with installed speech service, then real iPhone | Add words inside existing summary and formatted Journal; Stop, restart twice, undo/edit/save/reopen; cancel a new utterance. Try Story notes and a reflection once. |
| First grant / denied / settings return | No prompt on launch; clear combined permission guidance; typing remains usable; granting permission later recovers. |
| End-of-speech / interruption | Wait through silence, press Home/lock, return, use/discard retained preview; switch date/week/account; confirm no late insertion or hidden microphone use. Verify other audio returns to normal after stopping. |
| Offline / non-English / unavailable service | Honest fallback, no automatic restart or English substitution, no crash on a device with no usable recognizer. An Android 13+ empty language list must not hide working dictation. |
| Keyboard / accessibility / privacy | Stop/Cancel visible with keyboard and enlarged text; screen reader names and state announcements; check synthetic canary text is absent from Sentry/PostHog/native bridge logs. |

Do not delay implementation for unavailable iOS hardware; clearly leave its native verification pending and do not call iOS release-ready until it is performed.

## Evidence and deferred choices

Research used the published **8.3.2 npm package** (`dist/esm/definitions.d.ts`, Android `SpeechRecognitionPlugin.java`, iOS `SpeechRecognitionPlugin.swift`, `Package.swift`) in addition to documentation. Its source governs final-result and teardown assumptions above.

- [Capgo speech-recognition API/setup](https://capgo.app/docs/plugins/speech-recognition/getting-started/)
- [Exact published package metadata](https://registry.npmjs.org/@capgo%2fcapacitor-speech-recognition/8.3.2)
- [Provider source](https://github.com/Cap-go/capacitor-speech-recognition)
- [Android SpeechRecognizer: lifecycle, network behavior and service visibility](https://developer.android.com/reference/android/speech/SpeechRecognizer)
- [Apple speech-recognition authorization](https://developer.apple.com/documentation/speech/asking-permission-to-use-speech-recognition)
- [Apple SFSpeechRecognizer availability/language behavior](https://developer.apple.com/documentation/speech/sfspeechrecognizer)

Applied Capacitor plugin/best-practice guidance and microinteraction state/feedback rules: explicit trigger, honest state, non-destructive completion and recovery.

Intentionally deferred: always-on-device mode/engine experiments, model downloads, continuous dictation, persistent cross-device language preference, audio retention, habit setup dictation, broad input wrappers, fine-grained saved-text attribution and web STT. These are not prerequisites for the scoped v1.
