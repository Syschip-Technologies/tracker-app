# Lean analytics measurement plan

All product analytics is optional and defaults off. `lib/domain/analytics.ts` is the executable event/property authority: unknown event names, keys, enum values, unconfigured campaign/product codes, person properties, and private strings are discarded at capture, queue insertion, delivery, and PostHog `before_send`. Demo/dev/test environments do not belong in production cohorts. Essential billing, notification delivery, security, and account lifecycle state remain operational without analytics.

The launch One Metric That Matters is **observed signup → activation_v1 within 168 hours**. **D30 qualifying-action retention** is its primary counter-metric. This is a learning hypothesis, not a benchmark, paywall rule, or proven causal predictor.

## Identity, eligibility, time, and coverage

- Identified events use the authenticated internal account UUID, never email. Anonymous visitors use PostHog's first-party random ID only after explicit Allow. That identity is linked only during a same-device signup flow; account switching resets SDK identity, persistence, pending requests, and first-touch state. PostHog uses `person_profiles: 'identified_only'` because `'never'` disables `identify()` in the installed SDK. The final transport retains the explicit person-processing boolean and opaque identity link, but no arbitrary person properties; browser IP enrichment and server GeoIP enrichment are disabled.
- A fully observed signup cohort requires a pre-auth anonymous choice adopted by an account whose Supabase-verified `created_at` is within the 168-hour activation window. A later account-settings opt-in starts `observedFromAt` but does not fabricate a signup, acquisition, or earlier activity. Report the number of opted-in accounts, fully observed signups, and unknown acquisition alongside every rate.
- First touch lasts at most 30 days and is immutable until signup/account cleanup. `source` is configured, `direct`, `other`, or `unknown`; medium/campaign are configured codes or `unknown`. Unmapped referrers become `other`. Raw URL/referrer, UTM term/content, arbitrary UTM values, and cross-device guesses are discarded.
- Client-only interaction events use SDK capture time. Durable events keep the actual producer `occurred_at` through retries. Signup time is the verified provider creation timestamp; activation time is when the final qualifying condition is observed. Dedupe uses stable transition/occurrence identity, not delivery time.
- Failed optional delivery never fails a product save or billing reconciliation. Pending events are suppressed and cleared on revocation/inactive lifecycle/global-off. Browser events make one online attempt and are not queued for later reconnect; durable server events retry at most ten times and for no more than seven days, including expired-lease recovery. Terminal payloads are cleared after 30 days, retaining account-owned deduplication tombstones until account erasure so replayed source callbacks cannot resend them.
- Consent is checked atomically with queue insertion. Delayed actions that occurred before the current observation period are not retroactively collected; the operational activity ledger remains independent. Anonymous consent can initialize only revision zero. Foreground/session resolution suspends capture while refreshing account consent, including native `appStateChange`; failed revocation keeps an in-memory/storage denial fence and retries with the latest server revision.

## Exact event catalog

Values are also closed enums and bounded numbers in the executable contract. `product_id`, `offering_id`, acquisition codes, and campaign values survive only when present in deployment allowlists.

| Events | Producer/meaning | Allowed properties |
| --- | --- | --- |
| `public_entry_viewed` | Consent prompt owner, once when Allow is chosen on landing, pricing, or auth | `surface`, `source`, `medium`, `campaign` |
| `signup_completed` | `analyticsMeasurement`, once for a fully observed genuine verified account; occurrence is Supabase `created_at` | `source`, `medium`, `campaign` |
| `activation_completed` | `analyticsMeasurement`, once when activation_v1 completes | `activation_version`, `hours_to_activation`, `story_count_band` |
| `story_viewed` | Authenticated handshake after owned My Story data is ready, once per foreground navigation | `source`, `occurrence_id`, `story_count_band` |
| `notification_permission_result` | Native capability owner only after the product actually requests permission | `platform`, `result` |
| `day_logged`, `first_journal_entry`, `first_habit_created`, `first_memory_saved` | Existing successful server mutation producers | `source` |
| `on_this_day_viewed`, `on_this_day_clicked` | Existing home resurfacing UI | `source`, `layout`, `lookbackKind`, `sourceKind` |
| `storage_quota_hit` | Legacy storage quota producer | `resource`, `usage`, `limit`, `requested_delta`, `platform` |
| `life_setup_offered` | My Story UI makes Life Setup available | `platform` |
| `life_setup_started` | Explicit new/resumed Life Setup opening | `platform`, `outcome_code` |
| `life_setup_source_selected` | Explicit text/audio choice | `platform`, `source_kind` |
| `life_setup_extraction_result` | Server extraction outcome after bounded provider attempt | `source_kind`, `outcome_code`, `proposal_count`, `issue_count`, `token_count`, `model`, `prompt_version`, `duration_bucket` |
| `life_setup_review_opened` | Client opens owned generated review | `platform`, `source_kind`, `proposal_count` |
| `life_setup_committed` | Durable commit owner after selected content saves atomically | `source_kind`, `proposal_count`, `selected_count`, `excluded_count`, `edit_count`, `issue_count`, `duration_bucket`, `outcome_code` |
| `life_setup_discarded` | Server confirms draft discard | `outcome_code` |
| `paywall_viewed`, `paywall_dismissed` | Paywall UI open/close | `trigger`, `resource`, `platform` |
| `billing_plan_selected`, `purchase_started` | Explicit client selection/start; not revenue truth | `cadence`, `product_id`, `offering_id`, `eligible_trial`, `platform` |
| `purchase_pending` | Client purchase awaits provider verification | `cadence`, `platform` |
| `purchase_failed` | Client receives a closed purchase outcome | `cadence`, `platform`, `reason` |
| `purchase_restored` | Client restore completes; not a new conversion | `provider`, `cadence`, `platform` |
| `billing_trial_started`, `billing_trial_converted`, `billing_verified_purchase`, `billing_renewed`, `billing_renewal_failed`, `billing_renewal_recovered`, `billing_cancellation_requested`, `billing_cancellation_reversed`, `billing_entitlement_expired`, `billing_refunded_or_revoked`, `billing_product_changed`, `billing_subscription_transfer`, `billing_subscription_extended` | Billing reconciliation transitions from verified provider inbox, deduped by provider transition/transaction | `provider`, `cadence`, `product_id`, `platform`, `attributed_resource` |
| `quota_approaching` | Daily verified account-usage snapshot detects threshold | `resource`, `usage`, `limit`, `platform` |
| `quota_hit` | D1-enforced quota rejection | `resource`, `usage`, `limit`, `requested_delta`, `platform` |
| `quota_upgrade_converted` | Client sees verified access after contextual quota flow | `resource`, `platform` |
| `billing_usage_snapshot` | Daily server usage projection | `active_habits`, `story_items`, `storage_used_bytes`, `storage_reserved_bytes` |
| `notification_eligibility` | Scheduler evaluation/suppression | `category`, `platform`, `reason`, `source_kind`, `plan`, `review_activity_band`, `review_count_band`, `occurrence_id`, `stage` |
| `notification_queued` | Durable owned occurrence inserted | `category`, `platform`, `reason`, `source_kind`, `plan`, `occurrence_id`, `stage` |
| `notification_accepted`, `notification_failed`, `notification_unknown` | Provider dispatch result; accepted is not delivery | `category`, `platform`, `reason`, `source_kind`, `occurrence_id`, `timing_ms`, `delay_ms`, `stage` |
| `notification_received`, `notification_opened` | Validated native foreground receipt/action callback | `category`, `platform`, `reason`, `source_kind`, `occurrence_id`, `delay_ms`, `stage` |
| `notification_preference_changed` | Explicit reminder setting transition | `category`, `platform`, `reason`, `plan` |
| `weekly_review_viewed`, `weekly_reflection_saved` | Owned loaded review / successful explicit reflection save | view: `review_activity_band`, `review_count_band`; save also `action_kind` |
| `dictation_capability`, `dictation_started`, `dictation_ended`, `dictation_completed` | Native speech availability change, recognized start, one terminal outcome, and one non-empty insertion into a draft | Closed `surface`, `platform`, `capability`, `outcome`, `failure`, `duration_bucket`, `language_category` as applicable; never transcript or record identity |
| `retention_action_completed` | Existing durable post-commit owner; meaningful journal text/day summary, habit report including explicit zero, Story save, successful media attachment, review/reflection action | `action_kind` |
| `notification_attributed_action` | Qualifying committed action within 24 hours after the same account's validated open; association only | `category`, `source_kind`, `occurrence_id`, `action_kind`, `delay_ms` |

No event permits titles, journal text, notes, dates of private entries, category/habit names, filenames, object keys, media, transcript/prompt/result, auth/QR tokens, private paths/URLs, raw provider/error payloads, geo/IP, ad IDs, or arbitrary `$set` person properties.

`dictation_completed` measures an insertion into an editable draft, not a successful save or retained text. Existing ordinary save and activation events continue to measure saved actions. Saved dictation attribution is intentionally deferred; whole-document changes cannot reliably identify dictated text.

## activation_v1

Activation is emitted once when all of these are true within 168 elapsed UTC hours after verified signup:

1. At least three saved Story events plus phases created at or after `observedFromAt`. Proposals, buckets, plans, examples, and empty automatic rows do not count. A genuine Life Setup commit counts its saved events/phases.
2. At least one successful meaningful journal-text/day-summary save or habit log at or after observation began. An explicit zero habit report counts; unchanged/failed saves and editor opening do not.
3. The loaded owned My Story surface is viewed after the three-item threshold. The client reports only an opaque per-foreground occurrence; the server owns all other evidence.

The state row preserves the earliest threshold, qualifying action, and qualifying view timestamps. Conditions other than the required post-threshold view may occur in either order. Concurrent callbacks use conditional writes and outbox uniqueness. Later content deletion does not undo historical activation; account deletion removes the state.

## Six saved-report recipes

Every insight must show numerator, denominator, opt-in coverage, acquisition-unknown count, and maturity cutoff. Segment by platform/acquisition only with denominator counts. Hide percentages for cohorts below 20 accounts; show “insufficient cohort” instead. Never render an immature D7/D30 cohort as zero.

### 1. Visitor → signup

- **Population:** consented non-demo `public_entry_viewed` with `surface` `landing` or `pricing`; native/auth-only entries are not web landing visitors.
- **Numerator:** unique linked visitors with `signup_completed` within 30 elapsed days of first entry.
- **Denominator:** unique eligible entry visitors whose full 30-day conversion window has elapsed.
- **Decision:** whether known acquisition/public messaging produces verified accounts. Break out `direct`, `other`, configured sources, and unknown association; never imply unlinked/cross-device signups converted from web.

### 2. Signup → activation (OMTM)

- **Numerator:** distinct accounts with `activation_completed`, `activation_version=1`, within 168 hours of their `signup_completed` timestamp.
- **Denominator:** fully observed verified signups whose 168-hour window has elapsed.
- **Decision:** establish a baseline, then test whether activation_v1 predicts later retention. Do not optimize solely for the activation percentage.

### 3. D7 qualifying-action retention

- **Numerator:** eligible signup accounts with at least one `retention_action_completed` occurrence in `[signup+7d, signup+8d)`.
- **Denominator:** fully observed signup accounts whose `signup+8d` boundary has elapsed.
- **Decision:** early return to meaningful work. Use elapsed UTC windows, not local calendar labels.

### 4. D30 qualifying-action retention (primary counter-metric)

- **Numerator:** eligible signup accounts with at least one `retention_action_completed` occurrence in `[signup+30d, signup+31d)`.
- **Denominator:** fully observed signup accounts whose `signup+31d` boundary has elapsed.
- **Decision:** ensure activation changes improve durable value rather than merely front-loading activity. The old first-action-anchored D7/D30 report remains a separately named diagnostic, never the headline definition.

### 5. Trial → paid

- **Numerator:** distinct trial-start accounts with one verified `billing_trial_converted` transition.
- **Denominator:** distinct `billing_trial_started` accounts whose scheduled trial end was at least seven days ago.
- **Decision:** diagnose the opted-in behavioral funnel. Dedupe provider retries. `purchase_started`, client success/restore, and cancellation intent are not conversion or realized churn.

### 6. MRR / paid churn

- **Source:** RevenueCat's normalized authoritative subscription/revenue reports, cross-checked with Apple/Google/Paddle under their documented currency/refund conventions—not a PostHog formula.
- **Rules:** exclude trials; deduplicate cross-platform aliases; cancellation while paid access remains is not realized churn; never multiply `isPro` accounts by list price or add unlike currencies.
- **Decision:** financial health for all subscribers. PostHog billing events are explicitly opt-in coverage only and cannot represent total users or revenue.

Notification opens and 24-hour attribution remain intermediate associations, not meaningful retention actions or proof of causality. No generic SaaS benchmark is a target: establish the first mature observed baseline, compare later cohorts, and verify retention association before changing prompts or packaging.
