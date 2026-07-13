# Web Resurfacing — Design Notes

> Extracted from `web-resurfacing.html`. This page is a web-layout exploration (variant cards), not a phone-grid; notes are page-level only.

## General notes — Redesign Notes — Key Decisions

### Why the dark circle needs changing
The current dark circle (black-on-dark-green) works for a large number like "2,000" but fails for smaller thresholds (e.g. "10" or "20") where the circle looks over-scaled relative to the digit. It also provides no context for what kind of achievement it is — a streak "100" looks identical to a cumulative total "100".

### Variant A — Divided Metric recommendation
Best balance. Left column names the habit and achievement type explicitly; right column delivers the metric cleanly. The kind-chip (Cumulative Total / Day Streak / Restraint Streak) removes all ambiguity across milestone types. The habit pill replaces the underlined context link with a more touchable affordance. Smallest change to implement.

### Variant B — Horizon Bar
The milestone progress rail (`10 → 50 → 200 → 1K → 2K ✦ → 10K`) is the distinctive element. It answers "how far in the journey is this?" — a 2,000-minute milestone reads differently if you can see there's a 5,000 and 10,000 still ahead. Requires computing milestone position from the thresholds array; straightforward given the existing `milestoneThresholds()` function.

### Variant C — Habit Story
Most suitable for emotionally resonant moments because it names the habit first. The metric row inside a tinted container reads like a fact card rather than a trophy, which is more appropriate for initiation-category milestones (small first achievements) and restraint-category (avoidance habits). The icon changes by milestone kind: ⭐ = total/magnitude, 🔥 = streak, 🛡️ = restraint/avoidance.

### Phase cards — amber accent is correct
The amber tone (`--journal-amber-bg`) for phases maps well to the amber used by "Okay" mood — a warm, reflective register rather than achievement green. All three variants keep this. The key difference is how they frame the temporal aspect: A uses the phase boundary itself as the anchor; B makes "1 year ago" the emotional hook; C uses ceremony and duration chips.
