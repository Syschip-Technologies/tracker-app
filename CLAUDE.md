@AGENTS.override.md

## Claude Code specific

* Read large files with the Read tool's `offset`/`limit`, not `cat`.
* End-of-turn summaries: moderate length — outcome first, key changes/decisions grouped in a few short bullets, then anything unverified or needing the user. No exhaustive file-by-file detail.
