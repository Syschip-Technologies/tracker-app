# Ticket T0048 — Social profiles and kit (not in v1)

Type: ui
Created: 2026-10-14 18:50 · Moved out of T0044 (its A6 social kit and social-profile scope)

## Status

_As of 2026-10-14._
- **Not in v1** (owner, 2026-10-14). Revisit after the public release ([T0045](T0045__production-beta-and-public-release.md)).
- Nothing started. The share image for links (`export/og-image.png`, T0043 A8) is not part of this ticket; it ships with v1.

## User Summary

- Branded social profiles: avatar and banners generated from the brand masters, and the profiles themselves set up where the owner chooses.

## Worker Instructions

### Scope

- In: social avatar (the mark on white, safe for circular crops and placed with `gen_kit.circle_centred`, which centres its enclosing circle so the base corners sit no closer to the edge than the arch, as on the round app icons) and banners in the common sizes with the lockup and tagline, added to `gen_kit.py` and rendered by `build_assets.py` (`pnpm brand:assets`) so they stay reproducible; a short checklist for setting up each profile.
- Out: landing page, store listings and checkout branding (T0044); the link share image (T0043).

### Acceptance criteria

- [ ] A1: `pnpm brand:assets` renders the avatar and banners byte-stably; the avatar survives a circular-crop preview.
- [ ] A2: the owner approves the set and the chosen profiles use it.
