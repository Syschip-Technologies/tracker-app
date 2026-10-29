## User Summary

Add private, per-user image uploads to Journal entries with two upload paths: (1) desktop file picker and (2) phone upload via QR/URL. Images must display cleanly on desktop (including iPhone-origin photos). Provide progress, multi-upload, success confirmation, and retry on failure. This ticket is backend-heavy; UI is mainly to confirm the flow works end-to-end.

## Worker Instructions

### Scope (Do)
- Implement a private media backend for Journal days using NuxtHub Blob (Cloudflare R2) + D1/Drizzle metadata.
- Support two upload entry points:
  - Desktop: authenticated uploads from the journal modal.
  - Phone: public, tokenized upload URL (15 min TTL) opened from QR/URL; uploads attach to a specific journal day.
- Store a simple thumbnail variant for each image (no server-side image processing).
- Remove the existing generic blob image endpoints (`server/api/images/*` and `server/routes/images/*`) as needed to avoid privacy leaks.

### Scope (Do NOT)
- Do not add heavy image-processing pipelines on the server (no Sharp/wasm transforms in the Worker).
- Do not introduce a global “media library” UI beyond what’s necessary to validate journal uploads.
- Do not rely on public R2 URLs for end-user display.

### Key decisions already made
- iPhone HEIC/HEIF: handle on the client by converting to JPEG before upload; ensure desktop rendering is clean.
- Limits: max 8MB per original image, max 12 images per upload session, phone upload URL TTL 15 minutes.
- Thumbnails: store a separate thumbnail blob per image (generated client-side).

### Implementation notes (first principles / optimal approach)
- Keep storage private-by-default and ownership-checked on every read:
  - Persist blob objects with `access: 'private'`.
  - Serve image bytes via authenticated app endpoints that verify ownership before calling `blob.serve(...)`.
- Keep app performance predictable:
  - Never list the bucket to render UI; always query DB for day media.
  - Prefer thumbnails in grids; only fetch originals for preview.
- Keep phone flow robust without extra infra:
  - Use a stateless, HMAC-signed token (like `server/utils/demo.ts`) that encodes `{ userId, dayDate, expiresAt, version }`.
  - Token is unguessable; server validates signature + expiry on every phone upload request.

### Data model (Drizzle + migration)
- Add `media` table (per-user):
  - `user_id`, `id` (composite PK), `created_at`, `updated_at`
  - `original_pathname` (R2 object pathname), `thumb_pathname`
  - `original_content_type`, `thumb_content_type`
  - Optional: `original_bytes`, `thumb_bytes`, `source` ('desktop' | 'phone'), `original_filename`
- Add `day_media` join table:
  - `user_id`, `day_date`, `media_id` (composite PK)
  - `sort_order` (default 0), `created_at`
  - FKs:
    - `(user_id, day_date)` → `days(user_id, date)` with `onDelete('cascade')`
    - `(user_id, media_id)` → `media(user_id, id)` with `onDelete('cascade')`
  - Add index for `(user_id, day_date, sort_order)` for fast ordered day fetches.

### Critical journal-day behavior change
Existing day cleanup logic currently deletes “empty” days. With media attached, a day is no longer empty.
- Ensure attaching media creates/keeps a `days` row even if summary/journal/habits are empty and color is neutral.
- Prevent `upsertDayEntry()` (and any other day-save paths) from deleting a day if that day has any media rows.
- When the last media is removed and the day has no other content, keep existing behavior (day may be deleted) if consistent with current UX.

### API surface (explicit)
Implement these endpoints (names can vary slightly, but keep semantics and auth rules):

1) **Create phone upload URL**
- `POST /api/media/upload-session`
  - Auth: `requireUserId(event)` (no demo writes; demo should 403 on non-GET)
  - Body: `{ dayDate: 'YYYY-MM-DD' }`
  - Returns: `{ token, uploadUrl, expiresAt }` where `uploadUrl` is a route like `/u/<token>`

2) **Phone upload page (UI route)**
- `GET /u/<token>`
  - Public page, no auth
  - Shows “Upload photos for <date>” + one-tap picker UI (cannot auto-open picker without user gesture)
  - Supports multi-select, progress, retry
  - Converts HEIC/HEIF → JPEG client-side before upload
  - Generates a thumbnail client-side

3) **Phone upload API**
- `POST /api/media/upload-session/<token>/upload`
  - Auth: token-only (validate HMAC + expiry)
  - Accept: multipart (multiple images), or loop single-file uploads (your choice)
  - For each image:
    - Store original blob + thumb blob as `private`
    - Create/ensure day exists
    - Insert/update `media` + `day_media`
  - Returns per-file results for partial success (so UI can retry failures only)

4) **Desktop upload API**
- Use NuxtHub multipart upload for reliable progress and retries:
  - Server route: `server/api/media/blob/[action]/[...pathname].{post,put,delete}.ts`
    - Uses `blob.handleMultipartUpload(event, { access: 'private', contentType, prefix, customMetadata })`
    - Auth: `requireUserId(event)`; validate requested `pathname` is within the current user’s allowed prefix
  - Client: use `useMultipartUpload('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix: <validated prefix> })`
- After both original + thumb blob uploads complete, call:
  - `POST /api/day/<date>/media`
    - Auth: `requireUserId(event)`
    - Body: `{ mediaId, originalPathname, thumbPathname, ...metadata }`
    - Server verifies the pathnames belong to the user (prefix check + `blob.head()`), then upserts `media` + `day_media`

5) **List media for a day**
- `GET /api/day/<date>/media`
  - Auth: `requireUserId(event)`
  - Returns minimal metadata + URLs for thumb/original served via app endpoints (not raw R2 URLs)

6) **Serve media bytes (private)**
- `GET /api/media/<id>` (original) and `GET /api/media/<id>/thumb`
  - Auth: `requireUserId(event)`
  - Verify ownership in DB, then `return blob.serve(event, pathname)`
  - Set `Cache-Control: private, max-age=0, no-store` (simple + safe initially)

7) **Delete media from a day**
- `DELETE /api/day/<date>/media/<id>`
  - Auth: `requireUserId(event)`
  - Delete join row; if unreferenced elsewhere (v1 assumption: only referenced by that day), delete `media` row and both blobs.
  - Invalidate relevant caches (`invalidateAppDataCache(userId)`, and any journal meta cache if needed).

### Remove/replace insecure legacy endpoints
- Remove or hard-disable these routes (they currently allow generic blob list/serve/delete without user ownership checks):
  - `server/api/images/index.get.ts`
  - `server/api/images/upload.post.ts`
  - `server/api/images/[pathname].delete.ts`
  - `server/routes/images/[...pathname].get.ts`

### Acceptance criteria (Definition of Done)
- Desktop flow:
  - From journal day modal, user can upload multiple images from computer with visible progress, success confirmation, and per-file retry on failure.
  - Uploaded images display immediately as thumbnails; refresh preserves them.
- Phone flow:
  - Desktop can generate a QR/URL for a specific day.
  - Phone opens URL, can select multiple images, sees progress, and sees success/failure with retry.
  - Desktop reflects newly uploaded phone images (polling is acceptable).
- Privacy:
  - No endpoint allows listing/serving arbitrary blobs without verifying user ownership.
  - All stored blobs are `private` and are only served through authenticated endpoints.
- Data integrity:
  - Attaching media ensures the day exists; day deletion logic does not remove days that have media.
  - Deleting an image removes it from the day and (if last reference) removes both blobs.
- Limits enforced:
  - Originals capped at 8MB and accepted types are enforced server-side (JPEG/PNG/WebP).
  - Upload session URL expires after 15 minutes (server-enforced).
- Minimal UI:
  - UI only needs to be “good enough” to validate; no polish debt added (keep changes tight).

### Step plan (execute in order)
1) Read existing storage/auth patterns
   - Review `server/utils/auth.ts` and `server/utils/demo.ts` (HMAC pattern to reuse).
   - Review NuxtHub blob typing at `.nuxt/hub/blob.d.ts` and `@nuxthub/core` blob docs types.
2) Add DB schema + migration
   - Create `server/db/migrations/0015_media.sql`
   - Update `server/db/schema.ts` with `media` and `day_media` tables + relations.
3) Implement token creation + validation
   - Add `server/utils/mediaUploadSession.ts` (or similar) to sign/verify `{ userId, dayDate, expiresAt }`.
   - Add `POST /api/media/upload-session` endpoint.
4) Implement secure blob upload route (desktop)
   - Add `/api/media/blob/*` multipart endpoints using `blob.handleMultipartUpload`.
   - Enforce user-scoped pathnames and `access: 'private'`.
5) Implement media attach/list/serve/delete APIs
   - Implement day media attach/list endpoints.
   - Implement private serve endpoints for original/thumb.
   - Implement delete endpoint and blob cleanup.
   - Ensure day existence + day deletion rules respect media.
6) Implement phone upload API + minimal upload page
   - Add the public page `/u/<token>` and token-based upload API endpoint.
   - Add QR/URL display in journal modal (minimal).
   - Add polling to update desktop when phone uploads complete.
7) Remove legacy blob image endpoints
   - Delete or disable `server/api/images/*` and `server/routes/images/*`.
   - Confirm no UI references remain (should be none).
8) Sanity verify + gate
   - Manual smoke via browser + Playwright MCP checklist below.
   - Run `pnpm -s gate`.

### Commands to run
- `pnpm -s gate`

### Playwright MCP verification checklist (headed)
- Launch headed Chromium at `1536x768`.
- Login (or reuse persisted auth profile).
- Navigate to `/app/journal` and open a specific day modal.
- Desktop upload:
  - Click “Add photo” → “Upload from computer”.
  - Upload 2 small JPEG/PNG test images.
  - Expect per-file progress, then thumbnails appear; on refresh, thumbnails remain.
- Phone upload URL:
  - Click “Upload from phone” and confirm a QR + URL is shown.
  - Open the URL in a new tab (simulate phone page) and upload 1 image.
  - Return to the journal modal and confirm the new thumbnail appears (polling ok).
- Privacy regression:
  - Confirm old routes like `/api/images` and `/images/<...>` no longer serve/list blobs.
