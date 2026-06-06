# Ticket T0022 — Video Upload And Display

Type: ui+api
Created: 2026-06-06 16:24

## User Summary

- Add video as a first-class media type in the existing journal/media repertoire, alongside photos.
- Support both current upload pathways: journal modal computer upload and phone upload via QR/link.
- Show video in the app wherever media currently appears: journal cards, journal modal memories gallery, full-screen viewer, home resurfacing card, and any story-event media reuse.
- Keep V1 practical: browser-playable originals, client-generated poster thumbnails, strict size/type validation, no server-side transcoding pipeline.

## Worker Instructions

### Scope (things to do)

- Extend the existing private media model instead of creating a separate video subsystem.
- Add metadata needed to distinguish images from videos and render videos correctly:
  - `media_kind`: `'image' | 'video'`, defaulting existing rows to `'image'`.
  - `duration_ms`: nullable integer for videos.
  - `poster_time_ms`: nullable integer for the frame used to generate the poster thumbnail.
- Keep the existing `original_pathname` + `thumb_pathname` shape:
  - For images, `thumb_pathname` remains the image thumbnail.
  - For videos, `thumb_pathname` becomes the JPEG poster image.
- Support these V1 media types:
  - Images: existing JPEG, PNG, WebP, HEIC/HEIF conversion behavior.
  - Videos: `video/mp4`, `video/webm`, `video/quicktime`, plus `.mp4`, `.webm`, `.mov` extension fallback when browser file MIME is missing.
- Implement client-side video preparation:
  - Validate that the browser can load/decode the selected video before upload.
  - Read `videoWidth`, `videoHeight`, and `duration` from `loadedmetadata`.
  - Seek to `min(1s, duration * 0.1)` and draw that frame to a canvas as a JPEG poster.
  - Fall back to time `0` if seeking fails, and fail the file cleanly if no poster can be generated.
- Enforce limits client-side and server-side:
  - Keep image original max at current 8 MB.
  - Add video original max at 150 MB.
  - Keep poster/thumb max at 2 MB.
  - Reject empty files, unsupported types, impossible dimensions, and video duration values that are missing or non-finite.
- Update both upload pathways:
  - Desktop journal modal: allow images/videos from the same picker, preserve progress/retry/cleanup behavior, attach metadata after both original and poster/thumb upload.
  - Phone upload page: allow images/videos, show preparation/upload progress, keep retries, keep token expiry behavior, and update copy from “photos” to “media” where appropriate.
- Update server APIs:
  - Blob multipart endpoints must allow accepted video MIME types while preserving user-prefix validation.
  - `POST /api/day/[date]/media` must accept `mediaKind`, dimensions, duration, and poster time; verify content types match the declared kind.
  - Phone upload endpoint must accept the same metadata in multipart form fields.
  - List APIs and repository DTOs must return media kind, duration, dimensions, original URL, and thumb/poster URL.
  - Delete logic must remove original + poster/thumb blobs for both images and videos.
- Add video-friendly serving:
  - `/api/media/[id]` must support HTTP `Range` requests for video playback/seek.
  - Return `206`, `Content-Range`, `Accept-Ranges`, correct `Content-Length`, and correct `Content-Type` for valid range requests.
  - Continue ownership checks before serving bytes.
  - `/api/media/[id]/thumb` remains the poster/thumbnail endpoint and should not require range support.
- Update display surfaces:
  - Journal modal memories gallery shows video posters in the existing masonry layout with a centered play icon and optional duration label.
  - The full-screen photo slideshow becomes a generic media viewer that renders images with `<img>` and videos with `<video controls playsinline preload="metadata">`.
  - Journal card previews use the poster image for videos and show a small play badge so video days are visually distinguishable.
  - Home resurfacing media cards include video media, show posters in existing layout logic, and play video in the shared full-screen viewer.
  - Story event media that flows through the shared `media` table must continue to work; do not fork story media behavior.
- Preserve existing privacy and cache behavior:
  - No public R2 URLs.
  - No bucket listing in UI paths.
  - Existing app-data/journal-meta/home-resurfacing invalidation must still happen after upload/delete.
  - Existing image uploads must remain behaviorally unchanged.

### Scope (do not do)

- Do not add server-side transcoding, FFmpeg, Sharp, media workers, or background processing queues in V1.
- Do not build a general media library, albums, trimming, captions, or editing tools.
- Do not introduce public media URLs.
- Do not convert all videos to MP4 in V1; reject unsupported files with a useful error.
- Do not change journal status/tag/mood behavior as part of this ticket.

### Acceptance criteria

- [ ] Existing photo upload from computer still works, including HEIC conversion, thumbnails, progress, retry, deletion, refresh persistence, and card previews.
- [ ] Existing phone photo upload still works through `/u/[token]`.
- [ ] Desktop upload accepts supported MP4/WebM/MOV videos, generates a poster, stores metadata, shows progress, and displays the uploaded video immediately after attach.
- [ ] Phone upload accepts supported videos, generates a poster on the phone page, uploads successfully, and desktop polling reflects the new video.
- [ ] Oversized videos, unsupported codecs/types, empty files, and poster-generation failures fail per file without breaking the rest of the queue.
- [ ] Video media appears correctly in the journal modal memories gallery with a play affordance and no “photo-only” copy.
- [ ] Full-screen viewer can navigate mixed image/video sets and plays video with native controls.
- [ ] Journal card preview and home resurfacing card use the poster thumbnail for video and show a clear but subtle play affordance.
- [ ] Video original endpoint supports byte range requests after auth and returns correct `206` headers for valid ranges.
- [ ] Existing app data summaries, media counts, cache invalidation, and deletion cleanup remain correct for mixed image/video days.
- [ ] UI verification is done with Playwright CLI headed at 1536x768 via `./scripts/agent pw-open <slot>`, including screenshots and console review.

### Development plan

- Inspect and update the current media model:
  - `server/db/schema.ts`
  - `server/db/repositories/media.ts`
  - `server/db/repositories/appData.ts`
  - `server/db/repositories/home.ts`
  - `lib/domain/appData.ts`
  - `lib/domain/home.ts`
- Add migration `server/db/migrations/0021_video_media.sql`:
  - Add `media_kind TEXT NOT NULL DEFAULT 'image'`.
  - Add `duration_ms INTEGER`.
  - Add `poster_time_ms INTEGER`.
- Refactor media client helpers in `app/utils/mediaClient.ts`:
  - Keep existing image helpers.
  - Add `MEDIA_UPLOAD_ACCEPT`, shared allowed type checks, `normalizeMediaFile`, and `makeVideoPoster`.
  - Keep exported names backwards-compatible where possible or update all imports in one pass.
- Update desktop upload in `app/components/journal/JournalModal.vue`:
  - Add media kind and duration fields to `DayMediaItem`, `UploadItem`, slideshow items, and upload attach payload.
  - Replace “photo” user-facing labels with “media” where the action supports both.
  - Keep upload state machine simple: queued, preparing, ready, uploading, attaching, done, failed.
- Update phone upload in `app/pages/u/[token].vue`:
  - Use the same preparation helper behavior as desktop.
  - Submit `mediaKind`, dimensions, duration, and poster time in multipart form data.
  - Keep upload concurrency conservative; if video uploads make parallelism unstable on mobile, use concurrency `1` for video originals.
- Update API validation:
  - `server/api/media/blob/[action]/[...pathname].{put,post}.ts`
  - `server/api/day/[date]/media.post.ts`
  - `server/api/media/upload-session/[token]/upload.post.ts`
  - `server/api/day/[date]/media.get.ts` if needed for returned DTO shape.
- Update private media serving:
  - Implement range parsing in `server/api/media/[id].get.ts`.
  - If R2 range reads are available through the existing helper, use them; otherwise implement correct HTTP range semantics with the current blob read helper as an acceptable first pass.
  - Keep authenticated ownership checks before any blob read.
- Update UI rendering:
  - Evolve `app/components/ui/AppPhotoSlideshowModal.vue` into a generic media viewer while preserving the existing component API as much as possible.
  - Update journal gallery tiles to use poster images for both kinds and render video play/duration overlays only for `kind === 'video'`.
  - Update `app/components/journal/JournalCard.vue` to show play badge for first-media video previews.
  - Update `app/components/home/HomeResurfacingCard.vue` and home schemas so resurfacing media can be video-aware.
- Update copy:
  - Use “media” for mixed upload/gallery contexts.
  - Keep “photo” only where the UI is specifically image-only.

### Critical notes

- Current implementation is image-only in multiple places:
  - `app/utils/mediaClient.ts` accepts only JPEG/PNG/WebP plus HEIC conversion.
  - Desktop upload in `JournalModal.vue` prepares only image originals and JPEG thumbnails.
  - Phone upload page prepares only image originals and JPEG thumbnails.
  - `server/api/day/[date]/media.post.ts`, phone upload endpoint, and blob endpoints allow only image MIME types.
  - `AppPhotoSlideshowModal.vue`, journal gallery, and home resurfacing render media with `<img>`.
- The existing `thumb_pathname` field should not be renamed in this ticket. Treat it as “preview image path” in code comments/types where helpful, but avoid a wide DB rename.
- Be careful with MOV:
  - iPhone often produces `.mov`/`video/quicktime`.
  - Browser support is inconsistent outside Safari.
  - V1 should accept MOV only when the local browser can decode it enough to extract metadata/poster.
- Video poster extraction is client-only and should use object URLs with cleanup via `URL.revokeObjectURL`.
- Large videos increase the importance of cleanup:
  - If original upload succeeds but poster/attach fails, remove uploaded blobs best-effort.
  - If attach validation fails server-side, delete the uploaded blobs as current image attach already does.
- Current `/api/media/[id]` reads full blobs into memory. Range semantics are required for video UX; use the best supported implementation available in the existing NuxtHub/R2 setup.
- Relevant external docs checked while planning:
  - MDN `<video>`: browser format support varies and `<source>`/native controls are the standard playback path.
  - MDN canvas/video: current video frames can be drawn to canvas for poster extraction.
  - Cloudflare R2 Workers API: ranged reads are supported by R2 get options.

### Commands to run

- During implementation, avoid `pnpm dev`; dev servers are normally managed by `./scripts/agent dev <slot>`.
- For UI verification, launch headed browser with `./scripts/agent pw-open <slot>`.
- End-process default gate when landing: `pnpm -s gate`.
- Optional UI check only if explicitly requested: `pnpm -s gate T0022 --ui-check --base-url http://127.0.0.1:31XX`.

### Playwright CLI verification checklist

- Open `/app/journal`, authenticate the slot if needed, and open a day with no media.
- Upload one existing supported image from computer and confirm no regression.
- Upload one small MP4 from computer and confirm:
  - preparation state appears,
  - upload progress appears,
  - poster tile appears in memories,
  - play affordance is visible,
  - full-screen viewer opens and video controls work.
- Refresh `/app/journal` and confirm image/video media persist with correct poster previews.
- Generate phone upload link from the same modal, open `/u/[token]`, upload a small supported video, and confirm the desktop modal picks it up by polling.
- Open `/app` and confirm a resurfacing card with video media uses the poster and opens the media viewer.
- Check browser console warnings/errors after each UI flow.
- Inspect the active dev log for new upload, auth, media, or range-serving errors.

### Landing process

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Keep the slot dev server running for review with `./scripts/agent dev <slot>`.
  - Run `pnpm -s gate`.
  - Run Playwright CLI verification and inspect console/dev logs.
  - Iterate until acceptance criteria pass or clearly document a blocker.
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`.
