# Account export v8

This historical canonical ZIP contract is `all-my-days-export`, schema version **8**.
The current source contract is [v9](account-export-v9.md).
It retains [v7's package, content, counts and reminder semantics](account-export-v7.md)
and adds the explicit `settings.reminders.account.photoPreviewsEnabled` boolean.
Both generation paths use the same schema/mapper. No importer is provided.

Onboarding anchors, cadence progress, defaults markers, native device capabilities,
push tokens and signed notification-thumbnail capabilities remain operational
state, not saved content. Preview opt-out does not disable text notifications.

Previously downloaded v1–v7 archives remain valid historical exports. READY
archive bytes are never rewritten. Apply `0048_notification_cadence_and_photo_preferences.sql`
once after 0047, under a drained HTTP/export and scheduled-producer pause. Only
preparing exports enter the existing exact-identity reset/cleanup protocol.
Deploy the matching v8 application before resuming producers; notification photo
rollout remains separately disabled until native qualification.
