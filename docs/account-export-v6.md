# Account export v6

This historical canonical ZIP contract is `all-my-days-export`, schema version **6**.
The current contract is [v7](account-export-v7.md). Existing v6 archives retain the semantics below.
It retains [v5's package, content, counts and privacy rules](account-export-v5.md),
with one additional required reminder-schedule field in `data.json`:

`settings.reminders.schedules[].habitReminderMode` is `selected_days` or `when_due`.
`selected_days` uses the saved `daysOfWeek`; for habits it reminds while a minimum
is unmet, or to log today's outcome for a limit/avoidance goal. `when_due` checks
Today's due status daily at `time`, independently of `daysOfWeek`. Those weekdays
are retained for switching modes. Non-habit schedules always use `selected_days`.
Both modes use the account-selected scheduling time zone and normal consent,
completion, lifecycle and delivery safeguards. Existing schedules migrate to
`selected_days`, preserving their chosen weekdays and enabled/paused state.

Both streamed and resumable generation use the same schema and mapper. Manifest
counts and `journal.md` are unchanged. Previously downloaded v1–v5 archives
remain valid historical exports and are not rewritten. No importer is provided.

Apply `0046_habit_reminder_modes.sql` after `0045` during a coordinated HTTP/export
and scheduled-producer pause. It resets only preparing archives through the
existing exact-identity cleanup protocol; ready archives remain downloadable.
Deploy the matching v6 generator before restoring admission and scheduled work.
