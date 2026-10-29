# Auth — Design Notes

> Extracted from `auth.html`. General notes first, then one section per mockup screen.

## Screens

### Splash Screen
- **▶ Animation** — Logo scales in with spring, title fades up, CTA slides up from below (staggered, ~400ms total). Orbs pulse slowly in a looping radial scale.

### Splash – Loading
- **▶ Animation** — Three dots wave-pulse (opacity 0.9→0.3, staggered 200ms each). Whole screen fades out when session is ready.

### Log In
- **iOS** — Add Sign in with Apple button above Google (App Store requirement). Black pill, white Apple logo, system font.

### Sign Up
- **iOS** — Add Sign in with Apple above Google. No back button — this is a tab switch on the same screen, not a pushed route.

### Verify Email
- **▶ Interaction** — Boxes auto-advance on digit entry; paste fills all at once. 6th digit auto-submits. Success shows a checkmark then screen slides out.
- **iOS** — Pushed screen — show system nav back chevron. Remove the inline "Go back" link (redundant).

### Forgot Password
- **iOS** — Pushed screen — replace circular back button with system nav back chevron + "Log In" title.
- **▶ Success** — Button shows spinner briefly, then success message fades+slides up. Button becomes "Resend" in secondary style.
