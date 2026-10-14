# Ticket T0043 — Logo redesign and brand integration (web, native, email)

Type: ui
Created: 2026-10-13 11:30

## Status

_As of 2026-10-14._
- **Done (Phase 1, design):** the owner approved the full kit on the approval board (`python3 design/brand/build_approval.py` → `_ops/artifacts/t0043/approval.html`):
  - mark F4 (journal window, aqua pages);
  - Varela Round 400 wordmark, outlined;
  - the tagline "Keep your days. See your story.";
  - the one-colour sun as a hole, the small-size cut, icon tiles and splash, colours and contrast.
- **Masters and exports:** masters are in `design/brand/final/` (from `gen_kit.py`) and exports in `design/brand/export/`.
- **Already in the app, not yet browser-checked:**
  - `Logo.vue` shows the new mark;
  - `AppHomeMark` is the one-colour Today glyph, with the sun hole aligned to the tab bar's border, the line cut and the shared inactive grey;
  - web favicons and icons are regenerated (`?v=3`).
- **Phase 0 done (2026-10-14):** the signup email is code-first (A1, tested). Email change stays link-first: there is no in-app code entry for it.
- **Next:** Phase 2 (reproducible platform assets) and Phase 3 (web, export and email). Phase 4 (native) feeds T0039. Landing page, store listings, checkout branding and the social kit are in [T0044](T0044__brand-marketing-surfaces.md).
- **Risks:**
  - email dark-mode rendering and native icon caching are unverified until the checks in A9 and A12;
  - the outlined masters are polygons (dense nodes); fitting curves to them is optional polish.
- **Decisions needed:** none.

## User Summary

- Replace the old raster logo everywhere with the approved mark, wordmark and tagline: the web app, auth screens, exports, native icons and splash, notification icon, social preview and transactional email.
- Give transactional emails the brand header, styling, dark-mode safety and a clear footer.
- Make the six-digit signup code as prominent as the confirmation link (Phase 0).

## Worker Instructions

### Scope

- In: this ticket's phases 0, 2, 3 and 4, using the approved assets.
- Out:
  - the landing page, store listings, Cashfree checkout branding and the social kit ([T0044](T0044__brand-marketing-surfaces.md));
  - signed store builds and submission (T0039);
  - a web app manifest;
  - adding Varela Round as a user-selectable app font;
  - UI token work.

### Decisions and dependencies

- Settled (owner, 2026-10-14): **Mark.** F4, a symmetric arch with sun and two aqua pages, and constant-width gaps.
  - Colours: sky `#155DFC` (= app primary blue-600), pages `#66BCCB`, sun `#FFC247`, ink `#0F172B`.
  - One-colour: the sun is an empty hole. Below 32px, the small cut has wider gaps (14) and the same sun proportion.
- Settled (owner, 2026-10-14): **Wordmark.** Varela Round 400, outlined (SIL OFL 1.1; licence in `design/brand/fonts/`).
  - Horizontal lockup: cap height 46% of the mark height, gap 26%. Stacked: 28%.
  - Email header gap: 42%.
  - Clear space: one sun diameter. Minimum size: 16px mark.
- Settled (Claude, owner-delegated, 2026-10-14): **Varela Round is not added to the app's selectable fonts.**
  - It has a single weight and is a display face, not a reading face.
  - Adding it would extend the preference enum and the account-export contract, and installed native builds parse that enum strictly.
  - In-app brand text uses the outlined lockup SVG instead.
- Settled (owner, 2026-10-14): **Tagline** "Keep your days. See your story." It is chosen from Astra's and Claude's candidates; competitor overlap was checked by Astra, but no trademark search was done.
- Settled (owner, 2026-10-14): **Icons.**
  - App icon: white tile, mark at 60% of the height.
  - iOS dark icon on `#0F172B`; iOS tinted icon from the one-colour mark.
  - Android adaptive: white background, mark within the 66dp safe circle, plus a monochrome layer.
  - Splash: the mark on white (light) or `#0F172B` (dark).
- Settled (owner, 2026-10-14): **Web, email and verification.**
  - No web app manifest.
  - Email footer: "Questions? Write to operator-10@example.invalid" (no-reply sender; replies are not promised).
  - Browser verification: **visual** (developer, 2026-10-14).
- Prerequisite: real devices for Phase 4 checks. Owner: the human, during T0039 device sessions. Phases 0, 2 and 3 can proceed meanwhile.

### Owners and contracts

- **`design/brand/`:**
  - `gen_arch.py` holds the geometry, `gen_kit.py` the masters and exports, `build_approval.py` the board and `contrast.py` the contrast check.
  - Masters are the source of truth. Every raster is generated from them, never edited by hand.
- **Web surfaces:**
  - `app/components/app/Logo.vue`, the mark: used by `AppHeader`, `AuthShell`, `AuthSplash`, `WebAuthSplash` and `layouts/landing.vue`.
  - `app/components/AppHomeMark.vue` plus the `.mobile-bottom-tabs` / `.mobile-tab-primary-*` rules in `app/assets/css/main.css`: the Today glyph and the bar-line cut.
  - `nuxt.config.ts` `app.head.link`: icons. `app/app.vue` `useSeoMeta`: site meta.
- **Export:** `app/components/ui/AppExportBrand.vue` keeps a locally bundled `<img data-export-required="true">`; `useStoryCardExport.ts` waits for it. Do not inline it as SVG.
- **Email:** `server/utils/email/templates.ts`, the layout and every template. Keep its invariants comment: no journal content, only the single link or code an email exists for. See also `supabaseHook.ts` and `docs/email-operations.md`.
- **Native:**
  - `ios/App/App/Assets.xcassets` (AppIcon, Splash) and `LaunchScreen.storyboard`;
  - `android/app/src/main/res`: mipmaps, `mipmap-anydpi-v26/ic_launcher*.xml`, `drawable/ic_stat_notify.xml`, splash drawables, `values/colors.xml` (`colorPrimary` is still the old `#5B5BD6`) and `values/styles.xml` (`Theme.SplashScreen`);
  - `capacitor.config.ts`: `SplashScreen.backgroundColor` and `LocalNotifications.iconColor`;
  - the `AndroidManifest.xml` FCM `default_notification_icon` and `default_notification_color`.
- `docs/DESIGN.md`: add the brand owners (masters, `Logo`, `AppHomeMark`) to the pattern index in the same commit as Phase 3.

### Acceptance criteria

**Phase 0 — signup code prominence (independent)**
- [x] A1: `confirmSignup` leads with "Enter this code in the app" and shows the code in the large code block, followed by "Or confirm with one tap:" and the button. The code is selectable text; in the plain-text part it is on its own line, before the link.
  - `confirmEmailChange` deliberately keeps the button first. There is no in-app email change or code entry (K11), so "enter this code in the app" would mislead; its copy is revisited with the email design pass (A9).

**Phase 1 — design (done 2026-10-14)**
- [x] A2: Masters, lockups, one-colour and small cuts, icon and splash compositions, the social image, the email header and the contrast check are approved. Evidence: `design/brand/final/`, `design/brand/export/`, the approval board.

**Phase 2 — reproducible platform assets**
- [x] A3: One generator command, using a renderer pinned in the repo rather than the logo-design plugin script, produces every raster from `design/brand/final/`.
  - Its header documents the input→output table.
  - Output is byte-stable on a re-run.
  - If `@capacitor/assets` is used for native, its current input/output matrix is verified first.
  - Done as `pnpm brand:assets` → `design/brand/build_assets.py`, pinned through `design/brand/requirements.txt` (resvg-py) and run with `uv run`. `@capacitor/assets` is not used.
- [x] A4: **Web outputs:**
  - `favicon.ico` with hand-cut 16 and 32 from `web/favicon-16/32` and 48 from `favicon-48`;
  - `favicon-32x32.png`, `apple-touch-icon.png` (180, opaque white), `icon-192/512.png` and `public/brand/mark.svg`;
  - a versioned `public/brand/og-v1.png` and a versioned email logo `public/email/logo-v1@2x.png`.
  - `public/logo-master.png` and other unused brand rasters are removed.
  - Also: `public/email/logo-dark-v1@2x.png` for clients that honour `prefers-color-scheme`. The light logo carries a 1.5px white halo behind the wordmark, for clients that invert the page but not images.
- [x] A5: **iOS outputs:**
  - `AppIcon` at 1024, opaque, plus iOS 18 dark and tinted appearances in `Contents.json`;
  - `Splash.imageset` with the mark centred on white and a dark appearance on `#0F172B`.
- [x] A6: **Android outputs:**
  - legacy `ic_launcher` and `ic_launcher_round` PNGs at every density;
  - `ic_launcher_foreground` (108dp), a new monochrome layer added to both `ic_launcher.xml` files, and `ic_launcher_background` set to `#FFFFFF`;
  - `ic_stat_notify` as a vector drawable from `final/notification.svg` (same resource name);
  - splash drawables.
  - Done as: the foreground, monochrome, notification and splash icons are vector drawables written directly from the geometry. The legacy density splash PNGs, the template `drawable-v24` foreground and the unused `ic_launcher_background.xml` were replaced; the plugin's fallback `splash` is now a layer-list.

**Phase 3 — web, export and email**
- [ ] A7: **In-app brand surfaces:**
  - `AuthShell`, `AuthSplash` and `WebAuthSplash` show the outlined lockup (SVG, with "All My Days" kept as accessible heading text) instead of live Outfit text, with the tagline "Keep your days. See your story." where a tagline appears.
  - The old blue tile shadows and rounding on `Logo` usages are removed or adjusted for a transparent mark.
  - `AppHeader` shows the mark at a size that holds; the breadcrumb text is unchanged.
  - Light and dark both hold.
- [ ] A8: **Meta:**
  - absolute `og:image` / `twitter:image` (1200×630) and `og:title` on public pages, without relaxing the CSP;
  - icon links use the `?v=3` cache-bust.
  - The description copy belongs to T0044.
- [ ] A9: **Email:** every template in `templates.ts` (auth and billing) shares the branded layout.
  - Header: the versioned 2× PNG at an absolute HTTPS URL on our origin, with explicit width, height and `alt`. Old versions stay published; no data URIs or CID.
  - Styling: brand colours and button, with web-safe fallbacks.
  - It survives forced dark mode in Gmail and Apple Mail, and stays readable with images off.
  - Footer: the reason for the email plus "Questions? Write to operator-10@example.invalid".
  - Escaping and the plain-text parts are kept.
  - Sign-off (Claude, owner-delegated, 2026-10-14): no separate approval board. The owner approves from the real-inbox screenshots in the A9 verification row before A9 is checked, because client rendering (forced dark, images off) is what needs judging and a mock can't show it.
- [ ] A10: The story-card export still renders the brand, using the new mark, and waits for it.

**Phase 4 — native (feeds T0039)**
- [x] A11: Phase 2 native outputs are wired in.
  - `colors.xml` `colorPrimary`, `LocalNotifications.iconColor` and the FCM `default_notification_color` use `#155DFC`.
  - The splash background matches across `capacitor.config.ts`, `styles.xml` and the iOS LaunchScreen.
  - Done as: `splash_background` (`#FFFFFF`, night `#0F172B`) in `colors.xml` drives `windowSplashScreenBackground` with `windowSplashScreenAnimatedIcon` = `splash_icon`; the iOS LaunchScreen centres the 288pt `Splash` on the `SplashBackground` colour set (same two colours). `SplashScreen.backgroundColor` was removed from `capacitor.config.ts`, because on iOS it would override the dark-aware storyboard colour.
- [ ] A12: On a device, both a fresh install and an upgrade over the previous build show:
  - the new home-screen icon;
  - the Android themed icon;
  - the notification icon;
  - the splash in light and dark.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Extend `tests/email.test.ts`: the code block is present, and the text part has the code before the link | Passed 2026-10-14: new test `signup confirmation leads with the code…`; `pnpm -s test:email` 11/11 |
| A2 | Approval board and owner sign-off, 2026-10-14 | Passed |
| A3–A6 | Run the generator twice: no diff. Inspect each output's size, opacity and alpha against the table | Passed 2026-10-14: `pnpm brand:assets` twice → identical hashes; favicon.ico frames 16/32 equal the hand-cut renders; sizes and modes match the table; previews in `_ops/artifacts/t0043/p2/`. Android XML only parsed for well-formedness (no SDK here); aapt compile happens in the T0039 build |
| A7, A8, A10 | Visual mode: Playwright screenshots of the header, auth shell and splash (web and mobile), the Today tab (all four states) and a story-card export, in light and dark → `_ops/artifacts/t0043/after/`. Plus a meta-tag check | Pending |
| A9 | `pnpm test:email`. Send each template to a test inbox; screenshot Gmail web, iOS Mail and Outlook in light and forced dark, with images on and off. Owner signs off on the screenshots | Pending |
| A11, A12 | Device session (human, with T0039): fresh install and upgrade on iOS and Android | Pending |

### Development plan

1. Phase 0 as a standalone commit (A1).
2. Phase 2 generator and outputs (A3–A6), one commit. The web outputs land first because the app already references them.
3. Phase 3 (A7–A10): in-app surfaces, then meta, then email. Visual verification, then `docs/DESIGN.md` index update.
4. Phase 4 wiring (A11). Hand the device checks (A12) to T0039 sessions.
