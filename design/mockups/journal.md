# Journal — Design Notes

> Mobile Journal interaction mockups. The previous List, Calendar, and Month Summary explorations were removed from this page; this pass focuses only on creating, finding, and managing journal content.

## Direction: Quiet Folio

The redesign treats a journal entry as a page, not a form. A large date folio anchors the writing screen, the one-line summary reads like a title, and the journal body sits on one open paper surface. Interface chrome is deliberately quiet: one primary action, one compact metadata rail, and one Journal/Media switch.

The palette is almost neutral—ink, paper, fog, and one functional blue. Green, amber, coral, and violet appear only when they carry user-defined status or tag meaning. This avoids the earlier problem where multiple surfaces competed for attention without communicating anything.

## Functional model

- **Date navigation:** Close, previous/next date, and Done remain persistent in the entry toolbar.
- **Day summary:** A short “Day in one line” field is visually distinct from the longer journal body.
- **Status and tags:** Current selections share one horizontally compact classification rail. Series names remain visible on status chips; the plus action opens management/selection.
- **Journal and Media:** A single segmented switch changes the working canvas without changing the day summary or metadata.
- **Autosave:** The UI stays silent during successful autosave. Done exits; errors should interrupt only when saving fails.

## Screens

### Journal — Write

- **Date as identity:** The oversized day number and compact weekday/month treatment make the entry recognizable without a decorative hero.
- **Writing first:** Formatting tools move to one floating dark toolbar at the bottom. The canvas remains visually uninterrupted while typing.
- **Low-load metadata:** Mood, Energy, and Work fit into one rail instead of separate Status and Tags sections.

### Journal — Media

- **Same entry, different canvas:** Summary and metadata stay intact while only the selected mode and body content change.
- **Editorial mosaic:** One large item and two secondary items create hierarchy without wasting space. Remove controls remain visible because mobile has no hover state.
- **Clear primary action:** Add media is the only emphasized button; limits and viewer guidance are secondary text.

### Journal — Media Viewer

- **Immersive but oriented:** Minimal glass controls provide close, position, and more actions. The bottom caption preserves date, type, and duration context.
- **Swipe model:** The compact progress dots communicate horizontal paging; tapping the image should toggle chrome.

### Journal — Search

- **Search is its own workspace:** A large persistent query field, three plain-language scopes, result count, and sort direction make the state self-evident.
- **Folio results:** Large day numbers improve scanning, while highlighted matches and restrained metadata explain why each result appeared.

### Journal — Manage Tags

- **Full-screen management:** Rename, recolor, reorder, delete, and add actions need keyboard and drag space, so management is promoted from a bottom sheet to a focused screen.
- **Useful deletion context:** Entry counts help users judge whether deleting or renaming a tag is consequential.
- **Inline palette:** Selecting a color opens the palette directly below that row, preserving context without another modal.

### Journal — Manage Status

- **Series first:** Mood, Energy, and Focus are visible as a compact series switch, with a plus action for another group.
- **Live preview:** The current option vocabulary appears exactly as it will in Day Entry before the editable rows.
- **Same management grammar:** Reorder, rename, recolor, delete, and add mirror Tags so users learn the pattern once.

## Heuristic assessment

The previous functional screens scored approximately **6/10**: all actions existed, but repeated surface bands, separate metadata blocks, and nested sheet editing increased visual and cognitive load. This pass targets **9/10** through progressive disclosure, consistent management patterns, recognizable date hierarchy, and one dominant action per screen. The remaining point depends on validating touch behavior, keyboard movement, autosave failure states, and destructive-action recovery in an interactive prototype.
