# Ticket T0061 — Android live-test fixes (auth contrast, AM/PM, picker overlay, video, sign-in error)

Type: ui+native
Created: 2026-11-27 13:10

## Status

Implemented in w2, not landed; Sol reviewed the plan (2026-11-27). Owner re-checks on the live build (HUMAN_TO_DO A6 "Fixes for your notes"); then land before Play build 3.
- Auth: brand-blue gradient canvas behind darker slate cards; phone spacing, brand and actions one step tighter.
- AM/PM: mobile shell uses the device time picker (`<input type="time">`); Reka's day-period segment only reacts to key events, which Android keyboards don't send.
- Picker overlay: `Camera.chooseFromGallery` (its `IONCAMRLoadingActivity` spinner covers the copy step) replaced by the WebView file input. Open: the chooser looks different; a MainActivity Photo Picker override is the fallback.
- Video: loading disc is a tappable play/pause with a ring; poster until the first frame; an explicit pause clears autoplay (can-play restarted it). Judge smoothness on build 3, not the live build (streams through WSL).
- Black tile: day cover = first photo, else first item (server + both editors); video covers get a play mark.
- "Failed to fetch": dev error overlay for the popup's signup count cancelled by `window.close()`; the opener now reports once.
- Review r20261127073008-69l: F1–F5 fixed (playback intent + one centre button; cover dimensions; failed-poster video tile; landing route own keys).

## User Summary

- The auth screens read as black on black; phone layout needs subtle sizing.
- AM/PM can't be changed on Android in the reminder time fields (settings and habit edit).
- Picking media on Android shows a native full-screen spinner over the app's own upload progress.
- Video playback stutters and restarts, there is no pause while loading, and a play-button/black flash appears at start; upload feels slow.
- A video with a dark or missing poster shows as a black tile in the Journal list.
- A "Failed to fetch" error flashes during Google sign-in on the web.

## Worker Instructions

### Scope

- In: the six items above, smallest change that fixes each cause.
- Out: redesigning the auth flow or the public site palette; server-side video transcoding or poster backfill for already uploaded videos; K19 upload start-call merge.

### Decisions and dependencies

- Settled: auth stays always-dark (owner 2026-11-02); this adds a secondary (brand-blue) tone and keeps one style on desktop and mobile — owner, 2026-11-27.
- Settled (ui tickets, required): Browser verification — runtime only where a check needs it; visual judgement is the owner's on device — developer, 2026-11-27.
- Prerequisite: on-device confirmation (Android picker, AM/PM, playback) — owner — live build or Play build 3.

### Owners and contracts

- `app/components/auth/AuthShell.vue` + `--auth-*` tokens in `app/assets/css/main.css` — auth look (Invariants in AuthShell).
- `app/components/reminders/ReminderTimeInput.vue` — reminder time control for settings and habit edit (DESIGN.md Notifications).
- `app/utils/nativeMediaPicker.ts`, `android/app/src/main/java/.../MainActivity.java`, `MobileJournalEntryModal.vue`, `MobileStoryEditor.vue` — Android media picking.
- `app/components/ui/AppVideoPlayer.vue` — player controls and loading state (Invariants).
- `app/utils/mediaClient.ts` `makeVideoPoster` — video poster at upload.
- `app/composables/usePublicFunnel.ts` `reportPublicSignup`, `app/pages/confirm.vue`, `app/pages/login.vue` — web OAuth completion.

### Acceptance criteria

- [ ] A1: Auth pages show a visible secondary (brand-blue) tone behind distinct cards on web and phone; phone sizing tightened without changing the 16px input floor.
- [ ] A2: AM/PM can be changed by tap/click on Android, iOS and web in both reminder time fields.
- [ ] A3: Picking photos/videos on Android shows no native overlay; only the app's progress card shows.
- [ ] A4: While a video loads or rebuffers, a pause control stays available; no play-button/black flash before the first frame.
- [ ] A5: A day with a photo and a video shows the photo as its cover; a video-only cover carries a play mark (poster generation unchanged until a saved black JPEG is inspected).
- [ ] A6: Web Google sign-in shows no transient "Failed to fetch".

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1–A6 | Owner on-device re-check (live build), then Play build 3 | Pending |
| A2 | `tests/notification-retention-client.test.ts` (native value keeps `HH:mm`; seconds dropped; invalid clears) | Passed 26/26, w2 2026-11-27 |
| A5 | `tests/media-upload.test.ts` `dayCoverMedia` (photo beats earlier video; gallery order; video-only) | Passed 12/12 |
| A6 | `scripts/test-public-funnel` | Passed 6/6 (no test covers the popup path; inspected) |
| — | `scripts/test-notification-retention`; Vue SFC compile of the 10 changed components | Passed 96/96; all compile |
| A4 (review F1, F3) | `tests/video-player-client.test.ts`: Pause during a slow first load holds through can-play and a renewed URL; a playing video survives renewal | Passed 2/2 |
| Review F5 | `tests/security-privacy.test.ts` landing videos: inherited names 404 with no ASSETS fetch | Passed |
| Review F2, F4 | Inspection: cover width/height travel with the cover summary; video fallback tile only on failure or missing thumb | Inspected |

### Development plan

1. Done: implement per Sol-reviewed plan; focused tests.
2. Owner re-checks on the live build; Photo Picker override only if the stock chooser is worse.
3. Land (gate + PR) before Play build 3; owner judges video smoothness on build 3.
4. Later, if the stock chooser stays: remove the now-unused `@capacitor/camera` plugin (native packaging change).
