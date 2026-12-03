# Ticket T0061 — Android live-test fixes (auth contrast, AM/PM, picker overlay, video, sign-in error)

Type: ui+native
Created: 2026-11-27 13:10

## Status

Implemented in w2, not landed. Owner re-checks on the live build (HUMAN_TO_DO A6 "Fixes for your notes"); then land before Play build 3.
- Auth: brand-blue canvas behind darker slate cards; phone sizing one step tighter.
- Time: segmented hour and minute plus a separate AM/PM control everywhere.
- Permission: turning a reminder on prompts when this device lacks permission; already granted, account delivery stays an explicit tap. Denial never blocks saving.
- Picker: the WebView file input replaces the native gallery overlay.
- Video: one play/pause with a loading ring, poster until the first frame. On a slow connection a stall holds (the ring fills) until enough is buffered to finish without stopping again.
- Uploads (phone journal, 2026-11-30): one spinner, in the progress card, with Cancel; Add disabled. Retry re-sends a lost attach without re-uploading; offline files wait and resume by themselves. The drawer stays usable; leaving asks to stop. Fixed a two-photo progress-watcher loop. Desktop cancel deferred.
- Covers and posters: first photo first; new posters from a quarter in, skipping dark frames.
- "Failed to fetch": the popup no longer sends the signup count.
- Reviews 69l, drl and 4v0: all findings fixed.

## User Summary

- The auth screens read as black on black; phone layout needs subtle sizing.
- AM/PM can't be changed on Android in the reminder time fields (settings and habit edit).
- Picking media on Android shows a native full-screen spinner over the app's own upload progress.
- Video playback stutters and restarts, there is no pause while loading, and a play-button/black flash appears at start; upload feels slow.
- A video with a dark or missing poster shows as a black tile in the Journal list.
- A "Failed to fetch" error flashes during Google sign-in on the web.
- Re-check notes (2026-11-27): the device time picker looks out of place; turning a reminder on should ask for notification permission; video posters should come from deeper in the video.
- Re-check notes (2026-11-30): Retry after a failed upload didn't work while Add did; three spinners during an upload; no way to cancel; the drawer isn't fully usable during an upload; slow-connection videos still stop and start.

## Worker Instructions

### Scope

- In: the six items above, smallest change that fixes each cause.
- Out: redesigning the auth flow or the public site palette; server-side video transcoding or poster backfill for already uploaded videos; K19 upload start-call merge; upload cancel on the desktop journal and in My Story (their own queues; Sol, 2026-11-30: can follow).

### Decisions and dependencies

- Settled: auth stays always-dark (owner 2026-11-02); this adds a secondary (brand-blue) tone and keeps one style on desktop and mobile — owner, 2026-11-27.
- Settled (ui tickets, required): Browser verification — runtime only where a check needs it; visual judgement is the owner's on device — developer, 2026-11-27.
- Prerequisite: on-device confirmation (Android picker, AM/PM, playback) — owner — live build or Play build 3.

### Owners and contracts

- `app/components/auth/AuthShell.vue` + `--auth-*` tokens in `app/assets/css/main.css` — auth look (Invariants in AuthShell).
- `app/components/reminders/ReminderTimeInput.vue` — reminder time control for settings and habit edit (DESIGN.md Notifications).
- `app/utils/nativeMediaPicker.ts`, `android/app/src/main/java/.../MainActivity.java`, `MobileJournalEntryModal.vue`, `MobileStoryEditor.vue` — Android media picking.
- `app/components/ui/AppVideoPlayer.vue` + `lib/media/videoBufferHold.ts` — player controls, loading state and the slow-connection hold (Invariants).
- `app/composables/useDayMediaUploads.ts` — phone journal upload batches: cancel, lost-attach resend, offline hold (Invariants); `useAppMultipartUpload.ts` — part deadline, offline wait, cancel after complete; `MobileJournalEntryModal.vue` + `pages/app/journal.vue` — leave-while-uploading confirmation.
- `app/utils/mediaClient.ts` `makeVideoPoster` + `lib/media/videoPosterFrame.ts` — video poster at upload.
- `app/composables/useHabitReminderEditor.ts` `setEnabled`, `app/pages/app/settings/[section].vue` `ensurePushForReminder` — permission when a reminder is turned on.
- `app/composables/usePublicFunnel.ts` `reportPublicSignup`, `app/pages/confirm.vue`, `app/pages/login.vue` — web OAuth completion.

### Acceptance criteria

- [ ] A1: Auth pages show a visible secondary (brand-blue) tone behind distinct cards on web and phone; phone sizing tightened without changing the 16px input floor.
- [ ] A2: AM/PM can be changed by tap/click on Android, iOS and web in both reminder time fields (a separate AM/PM control).
- [ ] A7: On native, turning a reminder on asks for notification permission when this device lacks it; it never turns on account delivery without a prompt or tap; a denial keeps the reminder and never blocks saving.
- [ ] A3: Picking photos/videos on Android shows no native overlay; only the app's progress card shows.
- [ ] A4: While a video loads or rebuffers, a pause control stays available; no play-button/black flash before the first frame; after a stall on a slow connection it resumes only with enough buffered to finish.
- [ ] A8: Phone journal uploads show one spinner (the progress card) with Cancel and a disabled Add; Retry completes a failed upload (a lost attach is re-sent with the same media ID); offline uploads wait and resume; the drawer stays usable, and leaving asks before stopping.
- [ ] A5: A day with a photo and a video shows the photo as its cover; a video-only cover carries a play mark; new video posters come from a quarter in, skipping near-black or flat frames.
- [ ] A6: Web Google sign-in shows no transient "Failed to fetch".

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1–A6 | Owner on-device re-check (live build), then Play build 3 | Pending |
| A2, A7 | `tests/notification-retention-client.test.ts`: AM/PM moves the hour by 12 (12:30 AM is 00:30; no time, no change); switch-on asks only when device or account can't deliver, denial keeps saving, web and unconfigured push stay quiet | Passed 27/27, w2 2026-11-27 |
| A5 | `tests/media-upload.test.ts`: `dayCoverMedia`; poster candidates (25%, 50%, 10%) and black/flat frame rejection | Passed 13/13 |
| A6 | `scripts/test-public-funnel` | Passed 6/6 (no test covers the popup path; inspected) |
| — | `scripts/test-notification-retention`; Vue SFC compile of the 10 changed components | Passed 96/96; all compile |
| A4 (review F1, F3) | `tests/video-player-client.test.ts`: Pause during a slow first load holds through can-play and a renewed URL; a playing video survives renewal | Passed 2/2 |
| Review F5 | `tests/security-privacy.test.ts` landing videos: inherited names 404 with no ASSETS fetch | Passed |
| Review drl F1, F4, F5 | `tests/notification-retention-client.test.ts`: granted device + delivery off writes nothing; switched off mid-setup skips the account write. `tests/media-upload.test.ts`: stalled seeks spend one budget; dark samples fall to a usable opening frame | Passed 27/27, 14/14 |
| Review drl F2, F3 | Inspection: a failed registration keeps the device row and retry; Android below 13 combines Firebase permission with `LocalNotifications` (areNotificationsEnabled) | Inspected; device check on API 32 pending |
| Review F2, F4 | Inspection: cover width/height travel with the cover summary; video fallback tile only on failure or missing thumb | Inspected |
| A8 | `tests/media-upload.test.ts`: lost attach re-sent with the same ID and no new upload; a refused attach removes blobs; cancel removes stored blobs, attaches nothing, starts nothing new, records no failure; offline skips billing and resumes; a batch stays bound to its start day; cancel after complete lets it settle; a disconnect doesn't spend part retries; parts carry their own deadline signal | Passed 22/22, w2 2026-11-30 |
| A4 (hold) | `tests/video-player-client.test.ts`: buffer target and fill-rate maths; a stall holds with the intent kept and resumes once at the target; Pause ends a hold | Passed 8/8 |
| Review 4v0 F1–F5, F7 | `tests/media-upload.test.ts`: Retry and reconnect send nothing for another account switched in place; an account switch stops a batch before attach; cancel during an unanswered attach (dropped or committed) never re-sends it, even after reconnect; cancel waits for aborts; a committed attach the final list shows is no failure; Retry-After absent means backoff, 60 s honoured. `tests/billing.test.ts`: an abort after completion removes the unused object. `tests/video-player-client.test.ts`: no hold at the very end; a late pause event keeps the intent and the element resumes | Passed 29/29, 71/71, 10/10 |
| Review 4v0 F6 | Inspection: `onBeforeRouteUpdate` asks before a history step closes the entry or changes its day; `MobileConfirmDialog` is the top Back target while open | Inspected; browser Back and Android Back pending (owner re-check) |

### Development plan

1. Done: implement per Sol-reviewed plan; focused tests.
2. Owner re-checks on the live build; Photo Picker override only if the stock chooser is worse.
3. Land (gate + PR) before Play build 3; owner judges video smoothness on build 3.
4. Later, if the stock chooser stays: remove the now-unused `@capacitor/camera` plugin (native packaging change).
