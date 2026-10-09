# All My Days export format v4 (historical)

Current exports use [version 5](../account-export-v5.md). This document describes the superseded Weekly Review removal contract.

An All My Days export is a private ZIP archive named `AllMyDays-Export-YYYY-MM-DD.zip`. Version 4 is a stable product contract, not a database dump:

```text
manifest.json
data.json
journal.md
media/
```

`data.json` is authoritative. `journal.md` is a human-readable projection, and `media/` contains the exact oldest available original object for each saved media item. Importers must not infer product state from `journal.md`.

## Identity, time and ordering

- Both JSON files identify `format: "all-my-days-export"` and `schemaVersion: 4`.
- `snapshotAt` is the revision-verified snapshot time. `generatedAt` is when the package manifest was generated.
- Dates use `YYYY-MM-DD`; timestamps are ISO 8601 strings with an offset.
- Story dates retain their declared day or month precision. The stored date is the canonical projection of that period; readers must use its precision rather than present a projected day as user-supplied.
- IDs are opaque stable identifiers within the archive. Relationships use these IDs rather than filenames or array positions.
- Arrays have deterministic product ordering: journal entries are chronological; nested media IDs preserve their saved order; other collections are ordered by their stable product keys.
- `null`, zero and an empty array are distinct and must be preserved.

## `manifest.json`

The manifest names `data.json`, `journal.md` and `media/`, records saved-domain counts and original-media totals, and declares `consistency: "revision-verified-snapshot"` and `scope: "saved-history"`. Notes explain fidelity limitations. Counts are package diagnostics; importers should still validate `data.json` and referenced files.

## `data.json`

The root contains:

- `profile`: user-created display name and My Story life-span inputs.
- `privacy` (optional for forward compatibility): the account's optional-usage-analytics decision and revision plus bounded `activation_v1` observation timestamps, eligibility and allowlisted acquisition codes when present. It contains no journal/Story content, URLs, email, device identifiers or vendor payloads. The preference is exported for portability but is not imported through the generic settings/snapshot contract, so an older archive cannot grant consent or overwrite a newer refusal.
- `settings`: portable appearance, journal, habit, My Story and reminder settings. Device registrations, billing state and analytics preferences are not included.
- `metadata`: journal status groups/options, journal tags and My Story categories, including disabled user-created definitions.
- `journalEntries`: day identity/date, summary, journal text, color, status/tag relationships, unresolved historical references, legacy completed-habit IDs, media IDs and timestamps.
- `habits`: each habit definition plus all configuration versions and recorded entries. Unlogged values remain `null`; recorded zero remains zero.
  An optional `archivePeriods` array records each user-visible pause with start/end local day keys and timestamps; a null end denotes a currently archived habit. Older archives without this field remain valid.
- `story`: phases, events and plans, including date precision, open-ended dates, categories and media relationships.
- `media`: one record per saved media object referenced by journal or My Story content, with its archive path, original filename when known, MIME type, byte length, dimensions/duration when known, creation time, relationship links and fidelity marker.

The v4 producer schema is preserved in Git history. The current executable schema describes v5 and must not be used to validate historical v4 archives. Unknown persistence fields, internal table names, auth/provider identifiers, billing projections, drafts, queues, caches and telemetry are never part of v4.

## Media and fidelity

Media paths have the form `media/<encoded-id>.<extension>` and are relative to the ZIP root. `data.json` is the only mapping from media IDs to paths. Export does not transcode media.

- `source-preserved` means the stored bytes are the source bytes retained by the current ingestion pipeline.
- `legacy-stored` means they are the oldest bytes All My Days still holds, but an older ingestion path may have converted them. The export must not claim they are the picker original.

Display derivatives and thumbnails are omitted. Sensitive EXIF/GPS metadata removed during ingestion is not reconstructed.

## `journal.md`

The Markdown file renders saved journal entries chronologically with date headings and relative links to exported media. User-provided HTML-like text is escaped so opening the file as rendered Markdown does not activate embedded HTML. It is intended for reading and is not a lossless substitute for `data.json`.

## Compatibility and future import

Version 4 removes Weekly Review reflections and its reminder kind/destination from version 3. It preserves v3 Story date rules, privacy preferences, habit archive periods and all surviving saved history. Previously downloaded v2/v3 archives remain valid historical exports. Consumers must select the matching schema version and must not silently discard historical reflection notes when importing. The app currently provides no import endpoint. Readers must reject a different `format` and may reject unsupported schema versions. They may ignore future additive fields, but must not reinterpret an existing field. Removing a field, changing its type or semantics, changing relationship identity, or changing null/zero behavior requires a new schema version and an explicit migration/import mapper. Internal schema changes must be absorbed by the export mapper without altering v4.
