@AGENTS.override.md

## Claude

* Read large files with the Read tool's `offset`/`limit`, not `cat`.
* End-of-turn summaries: moderate length — outcome first, key changes/decisions grouped in a few short bullets, then anything unverified or needing the user. No exhaustive file-by-file detail.

### conPACT policy

* Do not autonomously call conPACT queue_compaction at task/feature/phase closure.
* Only call queue_compaction when the user explicitly asks for a compaction.