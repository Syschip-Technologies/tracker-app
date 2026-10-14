# Ticket T0043 — Logo redesign and brand integration (web, native, email)

Type: ui
Created: 2026-10-13 11:30

## Status

_As of 2026-10-14._
- **Now:** F4 locked; on the approval board (`python3 design/brand/build_approval.py` → `_ops/artifacts/t0043/approval.html`) the owner approved icons, splash, small-cut sizing and colour (2026-10-14). Open: the wordmark font (live switcher; the owner favours Varela Round and M PLUS Rounded 1c; Varela has synthetic weights, which the outlined master reproduces by offsetting the glyph outlines; Zen Maru Gothic and Fredoka added), the tagline (switcher with Astra's ranked three and four of Claude's, the owner's \"Turn your days into a story\" and a custom field; recommended "Keep your days. See your story." plus the descriptor "A daily journal and a timeline of your life."), and the reworked one-colour mark (the sun is an empty hole; the small cut keeps the regular sun proportion). The pick gets outlined in `gen_kit.py`, which still uses Figtree. In the app (not browser-checked): `AppHomeMark` has the hole, positioned so its top sits on the underside of the tab bar's border; favicons are regenerated. Astra also noted that the landing hero still sells speed ("under 20 seconds"), which should follow the new tagline.
- **Outcome so far:** Phase 1 in-house with the `logo-design` skill. The owner prefers the current logo, so the board (`python3 design/brand/build_board.py` → `_ops/artifacts/t0043/board.html`) now shows only that family (2026-10-14): E (current, redrawn; E4 has a light aqua near hill) and F Journal window (symmetric; both pages periwinkle; sun at the sky's optical centre), each in the calm palette and two bold palettes with different philosophies: Dusk (E2, F2: violet sky, amber sun, raspberry/tangerine hills; a warm spectrum) and Evergreen (E3, F3: one green in tones, ember sun as the only warm accent). Bold colours sit at mid brightness so they hold on light and dark. `design/brand/gen_arch.py` builds all of them from one arch cut by a constant-width gap (no taper). Earlier concepts A–D remain in `design/brand/concepts/`. Calm navy hills still sink on dark backgrounds.
- **Brief (owner, 2026-10-13):** calm, personal, enduring, warm, private and brandable; a symmetric, with a subtle link to what the app does (each concept may differ; the archway is not required); everything else open. Brand colour is free, and the app primary may follow it. Wordmark: Outfit or another suitable font.
- **Process (owner-trimmed):** concepts board → the owner picks one → the finalist is wired straight into the app (`AppHomeMark`, `Logo.vue`, favicon) for real-use checks → final kit → Phases 2–4.
- **Can start now:** Phase 0 (signup code prominence) is still independent.
- **Remaining risks:** platform icon requirements, generator output and email-client rendering stay unverified until this ticket's device and client checks. Installed icons cache aggressively.
- **Decisions needed from the human:** whether to add a web app manifest; whether `operator-10@example.invalid` replies are promised in email footers.

## User Summary

- Replace the current raster logo with a redesigned mark, and use it consistently across the web app, auth screens, exports, native app icons and splash screens, the Android notification icon, social previews and transactional email.
- Give the transactional emails a proper design pass: brand header, app styling, dark-mode safety and a clear footer.
- In the signup verification email, the six-digit code is currently a small footnote. It must be as prominent as the confirmation link, because the app's signup screen asks for that code.

## Worker Instructions

### Acceptance criteria

**Phase 0 — signup code prominence (independent; can land first)**
- [ ] In `authTemplates.confirmSignup` (and `confirmEmailChange`, which has the same layout), the code is shown at the same visual weight as the button, using the large code block from `verificationCode`. It is selectable text, not an image.
- [ ] Code first: the copy leads with "Enter this code in the app", then offers the button as an equally visible alternative. This matches `/confirm`, which asks for the code (`app/pages/confirm.vue`, `isFromSignup`).
- [ ] The plain-text part puts the code on its own line, before the link.

**Phase 1 — design deliverables (human/designer; the worker writes the spec into this ticket)**
- [ ] Vector masters (SVG) for:
  - the mark, the wordmark and the lockup;
  - single-colour (black and white) and knockout variants;
  - light- and dark-background treatments.
- [ ] Wordmark lettering is outlined; the font licence is recorded.
- [ ] Usage rules: clear space, minimum size, and 16px and 32px legibility proofs.
- [ ] Separate compositions for each platform surface:
  - **Launcher icon:** the safe zone for adaptive and maskable crops.
  - **Splash screen:** centred mark on the splash background.
  - **Android notification glyph:** single-colour white silhouette on transparent.
  - **Social image:** 1200×630.
  - **Email header:** sized for a roughly 520px card.
- [ ] Optional, decided at approval: iOS dark and tinted app-icon artwork.

**Phase 2 — reproducible assets**
- [ ] One pinned generator script (for example `@capacitor/assets`; verify its current input/output matrix before choosing) creates every raster from the masters. The input→output table is documented in the script header.
- [ ] The script outputs:
  - favicon `.ico` and 32px PNG, `apple-touch-icon`, PWA 192 and 512 PNGs, plus maskable variants if a manifest is approved;
  - the iOS `AppIcon` (1024px, no alpha);
  - Android adaptive foreground and background **plus a monochrome layer** (`mipmap-anydpi-v26/ic_launcher.xml` currently has none);
  - `ic_stat_notify` (keep the resource name, because `capacitor.config.ts` refers to it);
  - iOS and Android splash assets.
- [ ] `public/logo-master.png` (1.3 MB) is replaced by the vector masters. No unused brand rasters remain.

**Phase 3 — web, export and email integration**
- [ ] `app/components/app/Logo.vue`, `AuthShell`, `AuthSplash`, `WebAuthSplash`, `layouts/landing.vue` and `AppHeader` use the new mark. Each looks right in light and dark themes.
- [ ] `ui/AppExportBrand.vue` keeps a locally bundled `<img data-export-required="true">`. Story-card export waits for those images (`useStoryCardExport.ts`), so do not convert it to inline SVG.
- [ ] Icon links in `nuxt.config.ts` bump the cache-bust (`?v=3`).
- [ ] An OG image and absolute `og:image`/`twitter:image` URLs on public pages. The current CSP already allows same-origin images, so do not relax it.
- [ ] Email: every template in `server/utils/email/templates.ts` (auth and billing) shares the redesigned layout:
  - **Header:** an immutable, versioned PNG logo at an absolute HTTPS URL on our origin (for example `/email/logo-v1.png`), at 2× density with explicit width and height and meaningful `alt`. Old versions stay published, because previously sent mail still references them. No data URIs and no CID attachments; the transport doesn't support attachments.
  - **Styling:** brand colours and button style, with web-safe font fallbacks.
  - **Dark mode:** the artwork survives forced dark mode in Gmail and Apple Mail.
  - **Images off:** live text stays readable when images are blocked.
  - **Footer:** a one-line reason for the email and the support address. It says replies reach support only if the human confirms that.
- [ ] Escaping and the plain-text part are kept for every template.

**Phase 4 — native integration (feeds T0039; signed-store qualification stays in T0039)**
- [ ] Generated icons and splash screens are wired into `ios/App/App/Assets.xcassets` and `android/app/src/main/res`.
- [ ] The launch composition is checked on both platforms: iOS `LaunchScreen.storyboard` uses `scaleAspectFill`, and Android uses `Theme.SplashScreen` in `values/styles.xml`. The capacitor `SplashScreen.backgroundColor` matches.
- [ ] Notification small icon and `iconColor` are reviewed against the new mark.

### Minimal tests

- **Phase 0:** extend `tests/email.test.ts`. The `confirmSignup` HTML contains the code in the large code block; the text part lists the code before the link.
- **Phase 3:** run `pnpm test:email`. Send each template once to a test inbox and screenshot it in Gmail web, iOS Mail and Outlook, in light and forced dark mode, with images on and off. Save the shots to `_ops/artifacts/t0043/`.
- **Web:** check the favicon, header and auth splash in a light and dark browser, and run one story-card export.
- **Native (Phase 4):** check on a device both a fresh install and an upgrade over the previous build, including the home screen icon, the Android themed icon and the notification icon.

### Development Plan

1. Phase 0 now, as a small standalone commit.
2. Write the Phase 1 deliverable spec into this ticket, and get the human's approval of the artwork.
3. Phase 2 generator, then Phase 3 web/export/email (they can land before native).
4. Phase 4 native wiring, handed to T0039 for signed builds and store submission.

### Critical Notes

- **Out of scope:** UI token standardisation (the separate UI pass), store listing and screenshots (T0039), and Windows tiles or Safari pinned-tab icons unless requested.
- **Email owners:** `server/utils/email/templates.ts`, which holds the layout and every template, and its invariants comment, which forbids journal content and allows only the single link or code an email exists for. Auth email mapping is in `server/utils/email/supabaseHook.ts`; for email changes, field names are reversed (`token_hash_new` goes with the current email). Delivery is described in `docs/email-operations.md`.
- **Brand surfaces:** follow `docs/DESIGN.md` for the owners of those surfaces. Update an owner's `Invariants:` comment only if its intended behaviour changes.
- **Icon caching:** iOS home-screen and Android launcher icons cache aggressively. Checking only a fresh install proves nothing for existing users.
