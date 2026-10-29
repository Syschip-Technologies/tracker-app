# Account export v9

The current canonical ZIP source contract is `all-my-days-export`, schema version **9**.
It retains [v8's package, content, counts and settings](account-export-v8.md) and adds one
`media[].originalFidelity` value:

- `container-normalized`: the exported file is the uploaded video with its MP4/QuickTime container
  losslessly rearranged for streaming (faststart: the index moved in front of the media data). Every
  audio/video sample, track and metadata box is unchanged; the byte layout, and so a checksum of the
  file, differs from the picked file. It takes precedence over the row's `source-preserved` or
  `legacy-stored` provenance.

Uploads apply it only to supported, self-contained layouts (`lib/media/mp4Faststart.ts`); files
carrying C2PA content credentials or other unknown boxes stay as uploaded. Both generation paths use
the same schema/mapper. No importer is provided.

Previously downloaded v1–v8 archives remain valid historical exports. READY archive bytes are never
rewritten. Apply `0060_media_original_normalization.sql` once, under a drained HTTP/export pause;
only preparing exports enter the existing exact-identity reset/cleanup protocol. Deploy the matching
v9 application before resuming producers.
