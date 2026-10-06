# Account export v7

This historical canonical ZIP contract is `all-my-days-export`, schema version **7**.
The current source contract is [v8](account-export-v8.md).
It retains [v6's fields, package, content, counts and privacy rules](account-export-v6.md),
but changes the meaning of `settings.reminders.schedules[].habitReminderMode`:

- `selected_days`: reminder opportunities on `daysOfWeek` while a minimum goal
  remains unmet, or to log today's outcome for a limit/avoidance goal.
- `when_due`: the same selected weekdays, additionally filtered by Today's due
  status and the same completion/report safeguards. It never adds reminder days.

Non-habit schedules use `selected_days`. Account time zone, consent, active habit
ranges and shared delivery safeguards still apply. Both export-generation paths
use the same versioned schema and mapper. No importer is provided.

Previously downloaded v1–v6 archives remain valid historical exports, with their
original semantics; READY archive bytes are never rewritten.

Apply `0047_habit_reminder_due_filter.sql` once after `0046`, during a coordinated
HTTP/export and scheduled-producer pause. It maps legacy `when_due` weekday drafts
to all days, retaining their previous daily behavior, times, consent and enabled/
paused state. Changed schedules advance revision to fence stale unsubmitted work.
Only preparing exports enter the existing exact-identity reset/cleanup protocol.
Deploy the matching v7 application before restoring producers. Do not replay 0047
after users have configured the new weekday filter.
