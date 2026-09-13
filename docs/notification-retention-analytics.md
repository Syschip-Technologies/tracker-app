# Notification and retention analytics

Notification analytics uses the existing optional PostHog pathway and durable `billing_analytics_outbox`. Product behavior and operational notification state never depend on analytics being enabled or delivered. `lib/domain/analytics.ts` applies a closed allowlist before queueing and again before transport.

## Events

- `notification_eligibility`: one category evaluation or suppression. `reason` distinguishes eligible, content, consent, entitlement, budget, quiet-hour, stale, or lifecycle outcomes.
- `notification_queued`: an occurrence was durably inserted, not sent.
- `notification_accepted`: FCM accepted the request. This is not verified device delivery.
- `notification_failed` / `notification_unknown`: terminal rejection or ambiguous submission. Unknown submissions are never blindly retried.
- `notification_received`: a real foreground native receipt callback was observed.
- `notification_opened`: the user performed a native notification action.
- `weekly_review_viewed` / `weekly_reflection_saved`: the review was opened or an explicit reflection save succeeded.
- `notification_attributed_action`: a successful qualifying action occurred within 24 hours after the same account's most recent validated open. It is an association, not proof of causality.

Allowed properties are only `category`, `platform`, enum-like `reason`, `source_kind`, `plan`, `review_activity_band`, `review_count_band`, bounded `timing_ms`/`delay_ms`, opaque `occurrence_id`, `action_kind`, and day-three/day-seven `stage`. Content, names, custom labels, dates, notes, email, tokens, URLs, media, and request/error objects are dropped.

## Suggested PostHog reports

- Primary: weekly distinct users with `weekly_review_viewed` or `notification_opened`, followed by `notification_attributed_action` with a capture/log `action_kind`.
- Cohorts: D7 and D30 return/action cohorts based on `notification_attributed_action`; segment by category and stage.
- Funnel: `notification_accepted` → `notification_received` (known foreground coverage only) → `notification_opened` → `notification_attributed_action` within 24 hours.
- Guardrails: accepted occurrences per distinct user, `notification_eligibility` suppression reasons, account opt-outs, and failed/unknown rates by category/platform.

Do not infer delivery from acceptance, treat missing background receipts as failures, or interpret 24-hour attribution as causation.
