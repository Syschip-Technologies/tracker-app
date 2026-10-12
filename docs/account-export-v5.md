# All My Days export format v5

Historical contract: new archives use [v6](account-export-v6.md), adding the habit reminder mode. Existing v5 downloads remain valid and unchanged; the executable schema now represents v6.

An All My Days export is a private ZIP archive named `AllMyDays-Export-YYYY-MM-DD.zip`. Version 5 is a stable product contract, not a database dump:

```text
manifest.json
data.json
journal.md
media/
```

`data.json` is authoritative: it supports portability, personal analysis and a future importer while preserving relationships Markdown cannot express. There is currently no archive importer. `journal.md` is a human-readable projection, and `media/` contains the exact oldest available original object for each saved media item. Readers must not infer product state from `journal.md`.

## Identity, time and ordering

- Both JSON files identify `format: "all-my-days-export"` and `schemaVersion: 5`.
- `snapshotAt` is the revision-verified snapshot time. `generatedAt` is when the package manifest was generated.
- Dates use `YYYY-MM-DD`; timestamps are ISO 8601 strings with an offset.
- Story dates retain their declared day or month precision. The stored date is the canonical projection of that period; readers must use its precision rather than present a projected day as user-supplied.
- IDs are opaque stable identifiers within the archive. Relationships use these IDs rather than filenames or array positions.
- Arrays have deterministic product ordering: journal entries are chronological; nested media IDs preserve their saved order; other collections are ordered by their stable product keys.
- `null`, zero and an empty array are distinct and must be preserved.

## `manifest.json`

The manifest names `data.json`, `journal.md` and `media/`, records saved-domain counts and original-media totals, and declares `consistency: "revision-verified-snapshot"` and `scope: "saved-history"`. Notes explain fidelity limitations. Counts are package diagnostics; importers should still validate `data.json` and referenced files.

`counts` covers `journalEntries`, `habits`, `habitConfigurations`, `habitEntries`, `phases`, `events`, `media`, `journalStatusGroups`, `journalTags`, `storyCategories`, and `reminderSchedules`. Configuration/entry totals sum the retained nested habit collections. `mediaFiles` and `mediaBytes` count only original saved media, not display derivatives or drafts.

## `data.json`

The root contains:

- `profile`: user-created display name and My Story life-span inputs.
- `privacy` (optional for forward compatibility): the account's optional-usage-analytics decision, revision and decision provenance only. Activation timestamps and acquisition/marketing codes are excluded. The preference is exported for portability but is not imported through the generic settings/snapshot contract, so an older archive cannot grant consent or overwrite a newer refusal.
- `settings`: selected portable appearance, journal, habit, My Story and reminder settings. Journal includes its font, web/mobile font sizes and separate web/mobile status coloring; Story includes card accent and mobile progress modes. Reminder consent and schedules remain, but contextual-offer state is excluded. Device registrations, billing state, onboarding markers and transient browsing position are not included.
- `metadata`: journal status groups/options, journal tags and My Story categories, including disabled user-created definitions.
- `journalEntries`: day identity/date, summary, journal text, color, status/tag relationships, unresolved historical references, legacy completed-habit IDs, media IDs and timestamps.
- `habits`: each habit definition plus all configuration versions and recorded entries. Unlogged values remain `null`; recorded zero remains zero.
  An optional `archivePeriods` array records each user-visible pause with start/end local day keys and timestamps; a null end denotes a currently archived habit. Older archives without this field remain valid.
- `story`: phases and events, including date precision, open-ended dates, categories and media relationships. Retired plans are not part of v5; their persistence and legacy recovery API are retained pending separate retirement.
- `media`: one record per saved media object referenced by journal or My Story content, with its archive path, original filename when known, MIME type, byte length, dimensions/duration when known, creation time, relationship links and fidelity marker.

The executable strict schema in [`lib/domain/accountExport.ts`](../lib/domain/accountExport.ts) is the field-level authority. Producers validate every object against it. Unknown persistence fields, internal table names, auth/provider identifiers, billing projections, drafts, queues, caches and telemetry are never part of v5.

## Media and fidelity

Media paths have the form `media/<encoded-id>.<extension>` and are relative to the ZIP root. `data.json` is the only mapping from media IDs to paths. Export does not transcode media.

- `source-preserved` means the stored bytes are the source bytes retained by the current ingestion pipeline.
- `legacy-stored` means they are the oldest bytes All My Days still holds, but an older ingestion path may have converted them. The export must not claim they are the picker original.

Display derivatives and thumbnails are omitted. Sensitive EXIF/GPS metadata removed during ingestion is not reconstructed.

## `journal.md`

The Markdown file renders saved journal entries chronologically with date headings and relative links to exported media. User-provided HTML-like text is escaped so opening the file as rendered Markdown does not activate embedded HTML. It is intended for reading and is not a lossless substitute for `data.json`.

## Compatibility and future import

Version 5 follows v4's Weekly Review removal. It removes retired plans and operational activation/contextual-offer state, adds the missing portable display settings, and gives manifest counts an explicit complete collection contract. It preserves journal history, habit configuration/history/archive periods, Story day/month precision and media relationships. Previously downloaded v1–v4 archives remain valid historical exports (specs in `docs/archive/account-export-v1.md`…`v4.md`); consumers must select the matching schema version and must not silently discard their historical plans or reflection notes. Readers must reject a different `format` and may reject unsupported schema versions. Removing a field or changing its semantics requires a new schema version and an explicit migration/import mapper. Internal schema changes must be absorbed by the export mapper without altering v5.
