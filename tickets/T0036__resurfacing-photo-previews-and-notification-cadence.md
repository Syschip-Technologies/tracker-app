# Ticket T0036 — Resurfacing photo previews and considerate notification cadence

Type: ui+api+native
Created: 2026-10-06
Status: Preview migrations/deployment complete; Android text/API checks passed. Photo-capability 404 diagnosis and signed iOS qualification remain pending; rich media Off.

## User Summary

- Make resurfacing the app's primary automatic notification: meaningful memories in a morning slot, with optional photo previews and a direct route to the referenced memory.
- Keep Daily check-in off by default. Users can enable an evening check-in or configure individual habit reminders, and their chosen schedules take priority over automatic engagement prompts.
- Replace the 3/7 inactivity sequence with days **0, 1, 3, 5, 7, 14, 30**, then stop. This must work for people who have never saved anything, including media.
- Prevent automatic categories from piling up. Respect consent, existing opt-outs, account privacy and the user's actual activity across devices/platforms.

## Scope and fixed product decisions

This follows T0031, including its subsequent habit reminder work. Weekly Review stays removed. Do not redesign Home's resurfacing selection, habit goals, billing, the export framework or general app navigation. Native push remains the delivery channel; web exposes account preferences and the existing mobile-delivery notice. Browser push, local-notification mirroring, email, AI-generated copy, custom notification layouts, videos/carousels and adaptive/ML timing are out of scope.

Treat these as implementation decisions, not open-ended design prompts. Raise a concrete conflict with newer landed code rather than silently changing the behavior. Implement in the four checkpoints below; keep each checkpoint coherent and record its focused evidence before proceeding. Use existing repository patterns rather than introducing a notification framework.

### 1. Defaults and controls

| Setting | New-account default | User control |
| --- | --- | --- |
| Master push delivery | Off until explicit notification consent/registration succeeds | Existing native permission and account-delivery flow |
| Daily check-in | Off; enabling suggests 20:30 | Existing enabled/time controls |
| Memories and anniversaries | On as a category, delivered only with master consent; 09:00 account-local time | Off/on and editable time |
| Return reminders | On as a category, delivered only with master consent | Off/on; no editable cadence or extra timing controls |
| Show photo previews | Off | Explicit account-level opt-in, with concise lock-screen disclosure |
| Per-habit/custom reminders | Preserve existing defaults and schedules | Existing controls and entitlements |

- Distinguish category preference from permission to deliver. Showing a category as On must never silently enable master consent or cause an OS prompt on page load.
- Show the preview choice alongside resurfacing settings: “Show photo previews” and “Photos may appear on your lock screen.” Native/web controls write the same preference. Opting out of photos retains text notifications.
- Preserve every existing category enabled/disabled value and selected time. Do not infer that an existing Off was merely a default, or change an existing enabled check-in to Off. New defaults apply to genuinely uninitialized preferences/schedules. Add a durable defaults-version marker if necessary to distinguish migration from first initialization; no repeated re-seeding of a deleted/disabled resurfacing schedule.
- Surface the existing contextual permission offer only after a meaningful action; do not add another onboarding modal. An optional Daily check-in suggestion belongs in that existing surface after a journal save and is never auto-selected. Do not repeatedly prompt users who decline. Keep this suggestion small; a new engagement-prompt system is out of scope.
- Preserve current plan entitlements. Habit reminders cover every allowed habit; resurfacing remains available under its current contract. Do not gate photo previews behind a new paywall.

### 2. Inactivity timing: exact meaning of 0/1/3/5/7/14/30

- The sequence means **elapsed local calendar days**, not successive delays. Days 1, 3, 5, 7, 14 and 30 are relative to the latest real foreground visit or saved journal/habit/Story/media action, regardless of web/mobile device. Background polling, push receipt, token refresh, analytics and migration are not activity.
- “Day of install” uses the first authenticated native foreground as the observable install-day anchor. Do not collect an advertising/install identifier, trust a client-supplied historical install timestamp, or send to an anonymous install. Persist the server-observed anchor once per account; reinstall, another phone or token refresh must not restart onboarding.
- **Day 0 is once per account, not once per inactivity cycle.** At 20:30 local on that first native day, send only if delivery consent exists, no meaningful action has been saved since that first native visit, and there has been no foreground visit for at least two hours. If consent/registration arrives too late, the first visit is too late, the user is active, or an automatic notification already consumed that day's allowance, skip day 0 permanently. Never send an immediate welcome push while the app is open or catch up day 0 tomorrow.
- Stages 1/3/5/7/14/30 run at 20:30 in the account's selected timezone, independently of the Daily check-in time. Stage 30 ends the cycle. A later genuine visit/action invalidates unsent work and starts a new cycle from day 1; it never re-enables a category or revives day 0.
- Users with no `lastActionAt` are eligible. Remove the current saved-content prerequisite without removing account, consent, valid-device or lifecycle guards.
- Retain bounded expiry and no catch-up: a missed/stale/blocked stage is consumed, not replayed or bunched into a later day. Permission/category re-enabling and timezone changes select the next future eligible stage; no historical flood. Use the existing timezone/DST utilities and persist progress so westbound changes cannot repeat a stage.
- If Daily check-in is enabled, suppress generic Return reminders while still advancing their stages. A opted-in daily prompt already supplies that invitation; do not stack another campaign on it. Disabling check-in resumes only future eligible return stages, not a new cycle.
- Return reminders remain text-only and independent of resurfacing. Remove the current optional memory substitution from this path; a real memory has its own category, limits and route. Use a tiny fixed copy set: day 0 invites a first entry; later days say “A moment for your day” / “Save a thought, add a memory, or check in on a habit.” No streak guilt, claims about missing content, invented achievement or “we miss you.” Tap opens Today, with its existing empty/first-use experience when applicable.

### 3. Resurfacing eligibility, timing and priority

- Reuse the authoritative card from `fetchResurfacingCard()` and `isPushEligibleResurfacingCard()`. Selecting/rendering a card is not itself a send event. The scheduled evaluator selects an eligible, meaningful, unseen card at the user's morning slot.
- Retain example exclusion, confidence/date precision checks, dismissed/excluded-source filtering, seen suppression, source cooldown and at most three resurfacing sends in a rolling seven-local-day window. Do not widen eligibility simply to fill the schedule.
- Use type-specific, privacy-safe text: journal “A day worth revisiting”; photo “A photo memory to look back on”; Story “A moment from your story”; habit “A milestone from your habit journey.” Mention an anniversary/date/count only when existing source data supports it. No private title, journal excerpt or habit name in default lock-screen text.
- Tap routes to the **same persisted source identity** used for the notification, not whatever Home selects later. Preserve existing signed-out continuation, owner checks, receipt replay guards and safe fallback when a source is removed. Notification receipt/image download is not a memory view; record actual view/dismissal through existing exposure owners.
- **Explicit schedules:** eligible habit/custom/check-in occurrences retain their exact configured times. The automatic engagement cap/spacing must never suppress them. Preserve completion, due/weekday, archived/deleted and account-consent guards. Existing same-time batching may remain, but must not shift, drop or combine distinct scheduled times. Do not claim guaranteed OS arrival time.
- **Automatic engagement:** at most one submitted resurfacing OR return notification per account-local day, and at most one per rolling 24 hours to avoid timezone/day-boundary bursts. Resurfacing takes priority if both are pending. A morning resurfacing send consumes the day's return allowance. One automatic occurrence goes to one deterministic eligible device using the existing device ordering; don't notify every phone for one memory. Preserve existing explicit-reminder device behavior.
- Automatic notifications yield within 60 minutes before/after an eligible explicit schedule and while the user was active in the last ten minutes. Compute the forward conflict from actual schedule/eligibility, including midnight boundaries; a future already-completed/ineligible check-in or resolved habit should not block needlessly. Preserve check-in eligibility: a blank journal day is still actionable for an opted-in check-in. Skip that automatic opportunity rather than delaying the explicit reminder or building a catch-up queue. Explicit schedules don't suppress one another merely because of this spacing rule.
- Enforce both limits and priority at the serialized submission boundary, not only in preflight queries. Count submitted/unknown outcomes conservatively; an uncertain provider result is not permission to send another notification.

### 4. Photo previews

- One thumbnail from the exact selected card, using its existing deterministic media order. First eligible still photo only; no journal text screenshot, arbitrary original, video conversion, collage, external URL or new image-processing service. If no suitable photo exists, send the type-specific text normally.
- Use a bounded existing JPEG/PNG thumbnail, at most 1 MB; if its format/size is unsupported or unknown, fall back to text. Do not turn a thumbnail issue into failure of the base notification.
- Preview access is an explicit privacy boundary: notification image fetchers do not carry the user's app session. Never make `/api/media/**` public or put Supabase/session tokens, original R2 paths or permanent media links in a push.
- Add a dedicated, read-only thumbnail capability endpoint, e.g. `server/api/notifications/preview/[token].get.ts`, with an implementation owner `server/utils/reminderMediaPreview.ts`. Use a versioned HMAC-signed, bounded token carrying only opaque occurrence/media identity and expiry; configure a private `REMINDER_MEDIA_SIGNING_SECRET` via the existing runtime-secret pattern. Maximum expiry is the earlier of one hour after minting and 15 minutes after the occurrence's delivery expiry. Domain-separate signatures for this endpoint; constant-time verification, strict parsing and no caller-selected URL/path.
- Mint only for preview-enabled, compatible target devices during dispatch. Resolve the exact user/source/media relationship on the server. At every fetch, require the matching submitted occurrence, live account, current master/category/preview consent, still-authorized source/media, and still-enabled target device belonging to that account. Verify membership in the exact notified source, not merely general media ownership. Revocation, account switch, deletion, removed attachment, exclusion and expiry must deny subsequent reads. Already displayed/downloaded notification images cannot be recalled; don't promise otherwise.
- Serve only the bounded thumbnail through the existing private streaming owner where compatible. Recheck authorization during a long read as that owner requires. Bypass shared/CDN cache, use `Cache-Control: private, no-store`, avoid redirects, and give opaque errors. Scrub the capability URL/token from app/provider-error observability; never include it in analytics. Allow repeated valid fetches until expiry because OS/provider downloads may retry; don't make this a one-use token. This introduces no new R2 copies or media lifecycle ledger.
- Extend the existing FCM HTTP-v1 adapter with the actual installed SDK/API-compatible Android image and APNs image fields. Add an iOS Notification Service Extension to the existing Xcode build/signing/dependency setup, including mutable-content, bounded download, completion exactly once, timeout fallback and temporary-file cleanup. The extension accepts only HTTPS preview URLs on its configured backend origin, rejects redirects and enforces the size limit while downloading. No parallel push provider or local-notification duplicate.
- Add an optional `notificationMediaVersion` capability (default 0) to device registration/storage; report 1 only from native builds that contain and qualify the image implementation. Do not overload `routingVersion`, trust arbitrary app-version strings, or assume an OTA web bundle installed the iOS extension. Old clients/devices and missing signing-secret/configuration get text-only delivery. The native capability must be tied to the installed binary.
- Add one private server rollout flag for rich media, default Off until signed-device qualification. It gates image attachment only. Missing preview infrastructure must not disable ordinary text pushes.

## Architecture and owners — extend these boundaries

| Responsibility | Owner and required approach |
| --- | --- |
| Pure policy/contracts | `lib/domain/retention.ts`, `reminders.ts`, `home.ts`: one stage list, stage advancement/date rules and explicit-vs-automatic classification; no DB/native logic here. Small pure notification-copy helper is acceptable. |
| Preferences/defaults | `server/db/repositories/reminders.ts`, reminder settings API/schema and `useReminders.ts`: idempotent first initialization, preference preservation, preview setting, category changes invalidate unsent work. |
| Activity/cycle state | `server/db/repositories/retentionActivity.ts`, existing foreground API/client and durable action intents: monotonic account activity, generation fencing, first-native anchor/day-zero handled state. Retain the current account row/index; no separate campaign engine/table. |
| Scheduled selection | `server/utils/reminderScheduler.ts`: reuse due-work probes, bounded batches, leases, outbox and category evaluation. Replace hardcoded 3/7 branching; don't bolt on a second cron. |
| Final admission | `server/db/repositories/reminderDelivery.ts`: change the current global three/day and one-hour SQL restrictions into the automatic-only rules above, retaining atomic submission, ownership, lifecycle, revision and generation checks. Recheck relevant eligibility immediately before reservation. |
| Preview authorization/transport | New narrow preview helper and endpoint above; existing media repository/private read owner; `server/utils/fcm.ts`. No export-image reuse that exposes private rendered text or creates persistent artifacts. |
| Native registration/display | `server/api/native/push-token.post.ts`, `pushDeviceTokens.ts`, `useNativeCapabilities.ts`, native Firebase adapter/plugin, `ios/App/`, `android/`. Preserve account-change fencing and cold-start routing. |
| UX | `RemindersSettingsCard.vue`, existing mobile notification settings and contextual offer owners. Use existing controls, time input, mobile-delivery notice and design patterns; do not reopen the habit wizard layout work. |
| Persistence/ownership | `server/db/schema.ts`, `server/db/migrations/`, `lib/database/schemaDefinition.ts`; account export/deletion ownership and runbooks. Update `STRUCTURE.md` only for new preview endpoint/helper/native ownership. |
| Measurement | Existing consent-gated notification events/outbox in `lib/domain/analytics.ts` and billing analytics repository. Extend stage allowlist to 0/1/3/5/7/14/30 and relevant closed diagnostics. No new tracking service. |

### State and migration decisions

- Add only the necessary preference/default-version, device-capability and first-native/day-zero fields. Keep `completedStage` for the numerical return stage; day-zero handled state is separate so 0 does not mean both pending and completed. State helpers must express terminal/no-future-stage explicitly.
- Initialize first-native observation from an authenticated native foreground path with server time; registering/refreshing a push token alone must not be classified as a new visit. Existing web activity still resets ordinary inactivity. Handle consent-before/after-token registration idempotently, including users with no saved content.
- Existing users must not receive a retroactive day-0 campaign. Mark existing account initialization as legacy, preserve their enabled flags and activity baseline, and advance to a future stage without replaying completed 3/7 milestones. Do not treat deployment or preference migration as new user activity. Preserve submitted/unknown delivery outcomes and their cooldown/budget history.
- Update all 3/7 assumptions: schema CHECKs/reset schema, scheduling/admission helpers, diagnostics, analytics allowlists and runbook queries. Select the next unused migration number from the actual implementation base; **do not assume 0047 is deployed**. T0031's w5 branch currently contains reminder/export changes that must be reconciled with the chosen base before editing.
- Include the new user-facing preview preference in both account-export paths/contracts. If the current strict archive schema requires a new version, increment it consistently, update counts/manifest/docs and preserve historical downloaded archives. Operational onboarding/capability/default markers and signed preview tokens are not canonical user content. Preserve READY exports; if in-progress jobs require reset, use existing exact-identity cleanup and export fencing. No broad export refactor.
- Account deletion and retention cleanup must cover added state through the existing ownership manifest. The preview helper must deny deleting/deleted accounts even before physical media removal. Native capability fields may live on existing device rows and use their existing deletion owner.

## Worker execution checkpoints

1. **Policy/defaults/admission:** trace existing creation/enable/activity/cron/reservation flows; implement the resolved rules and migrations, including settings UX. Test no-content onboarding, calendar-day stages, opt-outs and collisions with explicit reminders before proceeding.
2. **Secure preview path:** implement opt-in preference and capability endpoint with text fallback. Verify ownership/revocation/expiry and bounded reads in isolation. Keep rollout disabled.
3. **Native media delivery:** extend the current FCM and native registration/build owners. Verify compatible vs older devices, image success and fallback, and unchanged tap routing. Do not attempt to replace the native stack if signing/build tooling is absent; document the exact external prerequisite after completing reviewable code/configuration.
4. **Integration and handoff:** reconcile export/lifecycle/analytics/docs, run only focused checks, and record a concise qualification/release checklist. An intelligent-model review should focus on atomic admission, stage resets, capability authorization and native timeout/build integration. No broad cleanup pass.

## Acceptance criteria

- [x] New users have check-in Off, resurfacing at 09:00 and return reminders On as preferences, photo previews Off, with no delivery before explicit master consent. Existing preferences and schedules survive migration and repeated initialization.
- [x] One-time day 0 and 1/3/5/7/14/30 cycles follow the exact rules above for empty and populated accounts. Reinstall/multiple devices/token refresh do not restart onboarding; real cross-platform activity resets future stages safely; after day 30 there is no automatic cycle restart.
- [x] Check-in suppresses redundant return reminders; missed stages never catch up. Disable/re-enable, timezone/DST changes and stale concurrent jobs cannot duplicate or resurrect a consumed stage.
- [x] User-set reminders at distinct chosen times survive automatic caps/spacing, including more than three eligible reminders in a day and reminders less than an hour apart. Existing due/completion/consent/lifecycle checks still apply.
- [x] Automatic daily/24-hour limits, morning resurfacing priority, three/week/source cooldown and activity/explicit-schedule spacing hold under concurrent cron workers and ambiguous provider responses.
- [x] Resurfacing selects only eligible unseen sources, uses truthful type-specific text, and opens the exact source or a safe unavailable-state fallback after account verification.
- [ ] Preview On yields one bounded photo on compatible native devices; Off, old clients, missing/unsupported media, missing config, expired capabilities and download failures produce safe text-only behavior without duplicate pushes.
- [ ] Cross-account, tampered, expired, revoked-device, removed-source/media and deleting-account preview requests fail. No original/private text, session credential, permanent URL or capability token enters analytics/logging.
- [ ] iOS extension is part of the actual build and completes exactly once on success/failure/timeout; Android uses supported native image rendering. Capability is reported only by supported binaries. Existing cold-start and signed-out routing still works.
- [x] Migrations, reset schema, export paths/history, deletion ownership, closed analytics contracts and operational docs agree. Old installed clients remain usable and receive text fallback.
- [x] Focused automated checks pass and native qualification status is explicit. Rich-media rollout remains Off until signed-device evidence is recorded; passing FCM submission alone is not delivery proof.

## Implementation evidence and remaining qualification

The checked criteria above are implementation/local-test evidence, not live deployment or observed OS delivery. Checkpoints 1–4 have reviewable code and focused evidence:

- Policy/defaults/admission: account-local cadence and one-time native anchor; preserved legacy preferences; atomic automatic-only limits/priority, activity/revision fencing, and actual forward explicit-schedule eligibility. Real resume/visibility events reset inactivity without route-throttle loss.
- Secure preview path: domain-separated expiring HMAC capabilities, exact live attachment/device/account/consent authorization, bounded private thumbnail streaming and revocation checks. Provider/config/storage failures retain a single text notification.
- Native delivery: supported FCM image fields, embedded iOS extension/build wiring, bounded serial completion/timeout fallback, and installed-binary capabilities. Static native/plist contracts pass; both binary capability and server rich-media rollout default Off.
- Integration: migration `0048_notification_cadence_and_photo_preferences.sql` follows 0047; both were applied to preview on 2026-10-06. Full migration/reset guard/index parity and surviving records are verified locally and the live migration preservation checks passed. Both export paths use strict v8 and retain historical READY archives. Ownership, analytics and runbooks are updated.

Verification: `pnpm -s test:notification-retention` **90/90 passed**; `pnpm -s test:account-data` **49/49 passed**. Tests include concurrent admission/activity, no-content/late-consent onboarding, timezones, completed vs actionable forward schedules, explicit reminders beyond the old cap, capability tampering/revocation and read-time opt-out, provider fallback, and real SQLite migrations/export paths. UI/native checks were deterministic; no browser formatting checks or broad build/lint/typecheck/landing gate were run.

The three unchecked criteria require signed iOS/Android builds and physical-device evidence for background/terminated image display, completion/fallback, cold-start/signed-out taps, preview Off and opt-out/account switch. A connected Android live app is now available for controlled qualification with user authorization. This Linux workspace still has no Xcode/Swift build toolchain or attached iOS device. Preview full-URL invocation logging is verified Off; app telemetry also redacts capabilities. FCM acceptance and static checks alone do not satisfy OS-delivery qualification.

The initial implementation did not perform live operations. On 2026-10-06 the user authorized preview rollout and connected-Android testing, including non-destructive testing on the current account. The rollout used the runbook's pause/drain/backup and migration-before-matching-Worker ordering. Production, sync, landing gate and PR remain outside this follow-up. Keep general rich media Off until required evidence is recorded; text-only rollback uses the separate server flag without reversing the schema.

Follow-up interrupted by user for a status reset: the Cloudflare live-binding configuration fix and restored regression coverage pass **91/91 notification tests**; the preview build passed using the repository's 3 GB heap allowance after a default-heap OOM. Android capability 1, authenticated reminder/export/preferences/Home APIs and background/terminated text delivery were verified. Photo requests still returned opaque 404s despite a matching signature, live On flag, active account, current consent, enabled capability-1 device and submitted occurrence. This remains unresolved; do not claim photo/tap/privacy qualification. The temporary diagnostic Worker was replaced with the ordinary matching Worker `d2ab2bcf-8f0e-45a2-ab12-f88f4be9b3c1`; rich media and the original photo preference were restored Off, and the synthetic occurrence/schedule and local diagnostic endpoint were removed. Saved journal/habit/Story/media data was not modified.

## Proportionate verification and release

Use existing notification-retention tests and account-data tests only where contracts change. Prefer a small table-driven timing test, real SQLite migration/admission concurrency tests and a few capability authorization/fallback cases. Include the risky combinations: no-content first session, late consent/day 0, user activity racing dispatch, two automatic categories racing, explicit reminders beyond the old cap, timezone change, media removal/preview opt-out racing download, and old native clients. Avoid assertions that merely mirror template strings or exhaustive copy/layout snapshots.

For UI, inspect the relevant design documents and use deterministic component compilation/contract checks. Do not use browser/Playwright for formatting. Do not run broad build/lint/typecheck, landing gate, sync, PR creation, live migrations, deployment, real-user pushes or paid services without the corresponding explicit execution request.

Required release qualification is a small synthetic-account check on signed iOS and Android builds: background/terminated photo notification, correct tap destination, image-failure text fallback, preview-off behavior, and opt-out/account-switch behavior. Reuse applicable T0034/T0035 evidence. If tools/devices/signing are unavailable, report code complete with native qualification pending; do not claim the release criterion passed. Release preview and production independently through the existing workflow and document migration-before-worker-before-native/flag ordering and rollback to text-only delivery.

Use existing consent-gated measurement to compare notification-attributed saved actions and memory visits, 7/30-day return and explicit opt-outs. Separate queued/accepted/delivered/opened evidence; don't claim causal retention improvement from clicks alone. No experimentation platform is required by this ticket.
