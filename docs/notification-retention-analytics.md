# Notification and retention analytics

Notification analytics uses the existing optional PostHog pathway and durable `billing_analytics_outbox`. Product behavior and operational notification state never depend on analytics being enabled or delivered. `lib/domain/analytics.ts` applies a closed allowlist before queueing and again before transport.

## Events

- `notification_eligibility`: one category evaluation or suppression. `reason` distinguishes eligible, content, consent, entitlement, budget, quiet-hour, stale, or lifecycle outcomes.
- `notification_queued`: an occurrence was durably inserted, not sent.
- `notification_accepted`: FCM accepted the request. This is not verified device delivery.
- `notification_failed` / `notification_unknown`: terminal rejection or ambiguous submission. Unknown submissions are never blindly retried.
- `notification_received`: a real foreground native receipt callback was observed.
- `notification_opened`: the user performed a native notification action.
- `notification_preference_changed`: an explicit master-delivery or reactivation category enable/disable transition. This is the opt-out source of truth; delivery failures are not intent.
- `weekly_review_viewed` / `weekly_reflection_saved`: the review was opened or an explicit reflection save succeeded.
- `retention_action_completed`: a successful meaningful journal, habit, Story, or media commit, independent of notification attribution. Habit zero reports count; editor shells and preference-only changes do not.
- `notification_attributed_action`: a successful qualifying action occurred within 24 hours after the same account's most recent validated open. It is an association, not proof of causality.

Allowed properties are only `category`, `platform`, enum-like `reason`, `source_kind`, `plan`, `review_activity_band`, `review_count_band`, bounded `timing_ms`/`delay_ms`, opaque `occurrence_id`, `action_kind`, and day-three/day-seven `stage`. Content, names, custom labels, dates, notes, email, tokens, URLs, media, and request/error objects are dropped.

## Suggested PostHog reports

- Notification return: numerator is distinct accounts with a `notification_attributed_action` capture/log action within 24 hours of an owned `notification_opened`; denominator is distinct accounts with an owned `notification_opened` in the cohort week. A review view and a later capture/log are separately deduplicated action classes for the same occurrence.
- Organic review/history continuation: numerator is distinct accounts with `retention_action_completed` after `weekly_review_viewed`, `on_this_day_viewed`, or `on_this_day_clicked` and before the end of the configured observation window; denominator is distinct accounts with one of those consumption events. Keep this report independent of notification opens.
- D7/D30 action retention: anchor each account on its first qualifying `retention_action_completed` in the cohort period. The numerator is accounts with another `retention_action_completed` on cohort days 7 or 30 respectively (use one documented calendar-day window consistently); the denominator is anchored accounts whose full observation window has elapsed. Notification category/stage may segment an associated-open report, but is not the cohort definition.
- Funnel: `notification_accepted` → `notification_received` (known foreground coverage only) → `notification_opened` → `notification_attributed_action` within 24 hours.
- Guardrails: accepted occurrences per distinct user, closed-enum `notification_eligibility` suppression reasons, explicit disabled `notification_preference_changed` transitions, and failed/unknown rates by category/platform.

Do not infer delivery from acceptance, treat missing background receipts as failures, or interpret 24-hour attribution as causation.
