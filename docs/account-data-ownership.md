# Account data ownership

## Ownership boundary

Purpose: which account data is exported, excluded or deleted, and in what order. Owners: `docs/account-data-ownership.json` (machine-checked by `tests/account-data.test.ts`; update it with every user-scoped table or storage producer), `server/utils/accountDeletionJobs.ts`, `accountStorageProducers.ts`. Exported content and its shape: [account-export-v9.md](account-export-v9.md) (current; builds on v5–v8). Reminder configuration includes the habit reminder mode and photo-preview choice.

Drafts, ingestion attempts, search/cache state, delivery queues, upload reservations, device tokens, billing/entitlement projections, account job state and telemetry outboxes are deliberately excluded from export. They are deleted with the account. The account's optional-analytics choice is retained under `privacy`; activation measurement/acquisition and contextual-reminder-offer state are operational, excluded since v5 and still deleted with the account. Global policy/runtime tables are neither exported nor deleted.

Current-device cleanup uses account-scoped cache/state owners. Unsaved phone journal drafts are stored per account and day (`app/utils/journalDraftStore.ts`; the key holds the account ID) and are removed by account deletion on the device. The offline capture queue (`useOfflineCaptureQueue`) is account-tagged but no screen uses it yet; legacy ownerless or malformed queue entries are quarantined and never replayed into a later account. New temporary Guided Life Setup recordings and generated share files are likewise account-tagged/scoped. Account deletion removes only the selected account's files; legacy ownerless recordings remain subject to the existing bounded stale-file cleanup, and files deliberately saved to Documents/Files are never removed.

`account_export_generations` and `account_export_entries` are job-owned, export-excluded checkpoints. They are addressed through `job_id`, removed before their owning job during account deletion, and also reclaimed on reset, failure, expiry, or successful scratch cleanup. They never become part of the public archive schema.

`retention_activity_state`, `retention_activity_intents`, `retention_source_exposures`, `home_resurfacing_suppressions`, and notification outbox observations are operational, temporary, or derived state. They contain no journal text, labels, media URLs, or notes, are fenced by account lifecycle triggers, excluded from content export, bounded by hourly cleanup where applicable, and deleted with the account.

`account_storage_producers` is an export-excluded storage recovery ledger. It records exact write targets before provider submission, independently of export jobs and upload reservations. Successful writes settle their records; successful multipart creation retains its upload identity until completion/abort. Uncertain operations survive all account DB purges and prevent verified deletion completion until reconciled. These records must never be deleted through generic account cleanup or retention expiry.

`analytics_erasure_handoffs` is a restricted post-deletion provider-erasure queue, not product history or a telemetry event. Before local account rows are purged, deletion preserves only the opaque account identifier, provider task status, requested/due/completed times, and update time needed for manual PostHog/Sentry follow-up. It contains no email, content, URL, vendor payload, acquisition values, or provider error text. The operational target is completion within 30 days; successful handoffs are then eligible for bounded cleanup. App deletion must not claim that historical vendor copies disappeared synchronously.

`billing_web_subscriptions` and `billing_web_payments` are the web-billing financial record (Cashfree charges, refunds, disputes). They are export-excluded and outlive account deletion, for paid-through plus the reconciliation window (subscriptions) and the statutory financial-record period (payments; 8 years from the financial-year end pending accountant confirmation). Deletion cancels any renewable mandate first, then replaces `user_id` with `deleted:<opaque billing id>`. They hold only provider ids, amounts, dates, and the billing country/State evidence the invoice needs: no content, email or payment details. `billing_rc_outbox` holds RevenueCat commands keyed by the opaque billing id only.

`days_fts` is a derived SQLite FTS index maintained by the existing day triggers; deleting `days` removes the matching index rows, and final verification checks the same index-to-day ownership join used by search. `storyBucketItems` remains a code alias of `story_plans`, not another store.

## Storage and providers

- `media_storage_objects` is the authoritative object ledger. Export pins prevent ordinary removal of an original while an archive is being assembled. HEIC/HEIF uploads now retain exact picker bytes and add a JPEG display derivative plus thumbnail; historical media is marked `legacy-stored` because source bytes cannot be reconstructed.
- Account deletion removes ledger objects and then performs two exact `users/<verified-user-id>/media/`, `account-export-scratch/users/<verified-user-id>/`, and `account-exports/users/<verified-user-id>/` sweeps. The export prefixes let the late sweep remove objects from a producer that finished after its job row was canceled. Deletion also aborts known multipart work. Bucket lifecycle rules remain the safety net, not the primary cleanup.
- Supabase Auth is hard-deleted first so sessions stop being useful. The D1 lifecycle gate also rejects every normal API request and late producers once deletion is accepted.
- Exact RevenueCat customer references are captured before local billing rows are removed. A canonical reference linked to another active account by RevenueCat transfer/alias webhook evidence is sent to restricted operator attention rather than deleting that provider profile; canonical app mappings remain unique.
- Billing transfer/alias webhook records that still belong to another live account are reassigned and scrubbed of the deleted non-shared provider identity. Shared identities remain intact for the surviving account and require the explicit provider-resolution path; unrelated live webhook work is never deleted as collateral cleanup.
- The KV deletion ledger (`account-deletion:<userId>`, outside D1) holds only the account and operation IDs and acceptance/completion times so a D1 restore cannot revive a deleted account. It is written before any irreversible step and expires 35 days after completion, past the 30-day backup and Time Travel windows.
- Completed deletion tombstones contain only the operation/user linkage and exact opaque provider identity required to reject delayed work. They retire after 30 days. No journal, media or provider event payload is retained as an audit record.

## Delete order

1. Atomically consume the verified OTP proof, mark lifecycle `deleting`, cancel exports, disable reminders/tokens, discard pending app analytics and preserve the restricted provider-erasure handoff.
   Record the acceptance in the KV deletion ledger; the worker starts nothing irreversible until it is recorded.
2. Hard-delete Supabase identity/session access.
3. Abort uploads and delete export/media objects, preserving retry records until each object operation succeeds; reconcile the exact media prefix twice.
4. Delete dependent D1 rows before their owners, including consent/activation state and FTS through the day triggers.
5. Delete the captured, non-shared RevenueCat customer.
6. Verify no owned rows, object keys, active work or unresolved provider task remains; only then mark complete.

Export versioning: additive optional fields may be ignored by readers; shape or semantic changes need a new schema version and mapper. `/api/app-data` is a separate contract, not a canonical archive.
