# Lean analytics measurement plan

Purpose: what product analytics measures and how to read it. Owners: `lib/domain/analytics.ts` (event/property allowlist; the catalog lives only there), `app/utils/analyticsClientControl.ts`, `server/utils/analytics.ts`, `billing_analytics_outbox`. Read when adding or changing events, or building reports.

All product analytics is optional and defaults off. `lib/domain/analytics.ts` is the executable event/property authority: unknown event names, keys, enum values, unconfigured campaign/product codes, person properties, and private strings are discarded at capture, queue insertion, delivery, and PostHog `before_send`. Dev/test environments do not belong in production cohorts. Essential billing, notification delivery, security, and account lifecycle state remain operational without analytics.

The launch One Metric That Matters is **observed signup → activation_v1 within 168 hours**. **D30 qualifying-action retention** is its primary counter-metric. This is a learning hypothesis, not a benchmark, paywall rule, or proven causal predictor.

## PostHog project
- One project, **All My Days** (US cloud, id 660344), for production only; preview keeps analytics off so test traffic never enters production cohorts. Its public key is a production Wrangler var; `NUXT_PUBLIC_ANALYTICS_ENABLED` turns collection on.
- Project settings back up the client config and must stay this way: client IPs discarded; autocapture, session replay, heatmaps, web vitals, console-log and performance capture, dead clicks and surveys off; new insights exclude test accounts by default.
- Saved reports (below) are created once real events exist; do not build insights on event names that have never arrived.

## Identity, eligibility, time, and coverage

- Identified events use the authenticated internal account UUID, never email. Anonymous visitors use PostHog's first-party random ID only after explicit Allow. That identity is linked only during a same-device signup flow; account switching resets SDK identity, persistence, pending requests, and first-touch state. PostHog uses `person_profiles: 'identified_only'` because `'never'` disables `identify()` in the installed SDK. The final transport retains the explicit person-processing boolean and opaque identity link, but no arbitrary person properties; browser IP enrichment and server GeoIP enrichment are disabled.
- A fully observed signup cohort requires a pre-auth anonymous choice adopted by an account whose Supabase-verified `created_at` is within the 168-hour activation window. A later account-settings opt-in starts `observedFromAt` but does not fabricate a signup, acquisition, or earlier activity. Report the number of opted-in accounts, fully observed signups, and unknown acquisition alongside every rate.
- First touch lasts at most 30 days and is immutable until signup/account cleanup. `source` is configured, `direct`, `other`, or `unknown`; medium/campaign are configured codes or `unknown`. Unmapped referrers become `other`. Raw URL/referrer, UTM term/content, arbitrary UTM values, and cross-device guesses are discarded.
- Client-only interaction events use SDK capture time. Durable events keep the actual producer `occurred_at` through retries. Signup time is the verified provider creation timestamp; activation time is when the final qualifying condition is observed. Dedupe uses stable transition/occurrence identity, not delivery time.
- Failed optional delivery never fails a product save or billing reconciliation. Pending events are suppressed and cleared on revocation/inactive lifecycle/global-off. Browser events make one online attempt and are not queued for later reconnect; durable server events retry at most ten times and for no more than seven days, including expired-lease recovery. Terminal payloads are cleared after 30 days, retaining account-owned deduplication tombstones until account erasure so replayed source callbacks cannot resend them.
- Consent is checked atomically with queue insertion. Delayed actions that occurred before the current observation period are not retroactively collected; the operational activity ledger remains independent. Anonymous consent can initialize only revision zero. Foreground/session resolution suspends capture while refreshing account consent, including native `appStateChange`; failed revocation keeps an in-memory/storage denial fence and retries with the latest server revision.

## Event meanings code cannot show

Names, properties and enums are in `lib/domain/analytics.ts`; this list covers only semantics.

- `signup_completed`: once per fully observed, verified account; its time is Supabase `created_at`. `activation_completed`: once when activation_v1 completes (below).
- `story_viewed`: owned My Story data loaded, once per foreground navigation (opaque `occurrence_id`).
- `billing_plan_selected` / `purchase_started` / client success or restore are intent, never revenue or conversion; `billing_*` reconciliation events are the verified transitions.
- `notification_queued` = durably inserted, not sent; `notification_accepted` = FCM accepted, not delivered; `notification_unknown` submissions are never blindly retried; `notification_received` = real foreground receipt only; `notification_opened` = native action.
- `notification_preference_changed` is the opt-out source of truth; delivery failures are not intent.
- `retention_action_completed`: a successful meaningful journal, habit (including an explicit zero report), Story or media commit (`action_kind`), independent of notifications. Editor opens and preference-only changes do not count.
- `notification_attributed_action`: a qualifying action within 24 hours after the same account's latest validated open; association, not causation.

No event may carry titles, journal text, notes, private-entry dates, category/habit names, filenames, object keys, media, transcripts/prompts/results, auth/QR tokens, private paths/URLs, raw provider/error payloads, geo/IP, ad IDs or arbitrary `$set` person properties.

## activation_v1

Activation is emitted once when all of these are true within 168 elapsed UTC hours after verified signup:

1. At least three saved Story events plus phases created at or after `observedFromAt`. Proposals, buckets, plans, examples, and empty automatic rows do not count. A genuine Life Setup commit counts its saved events/phases.
2. At least one successful meaningful journal-text/day-summary save or habit log at or after observation began. An explicit zero habit report counts; unchanged/failed saves and editor opening do not.
3. The loaded owned My Story surface is viewed after the three-item threshold. The client reports only an opaque per-foreground occurrence; the server owns all other evidence.

The state row preserves the earliest threshold, qualifying action, and qualifying view timestamps. Conditions other than the required post-threshold view may occur in either order. Concurrent callbacks use conditional writes and outbox uniqueness. Later content deletion does not undo historical activation; account deletion removes the state.

## Consent-free public totals

Owned by `lib/domain/publicFunnel.ts` (rules) and `public_funnel_counts` (daily totals; meaning in `docs/landing-strategy.md`, Measurement). They cover every visitor, unlike the consented PostHog funnel; never divide one by the other. Allowlists come from `NUXT_PUBLIC_ANALYTICS_SOURCES`, `_MEDIA`, `_CAMPAIGNS` and `_REFERRER_MAP`: a creator or ad code missing there lands in `other`/`unknown`, so add it before the link goes out. Comparison and guide pages are entry pages too (`compare-*`, `guide-*`); on them `hero` is the opening's trial button, `table` the one after the comparison table on our own comparisons, and `panel` the separate All My Days panel on pages about other apps and guides. Weekly read (preview or production, read-only):

```sql
SELECT kind, source, medium, campaign, entry_page, cta_page, cta_placement, SUM(count) AS total
FROM public_funnel_counts WHERE day BETWEEN '2026-12-01' AND '2026-12-07'
GROUP BY kind, source, medium, campaign, entry_page, cta_page, cta_placement ORDER BY source, kind;
```

Signups per entry for a source is `signup` total ÷ `entry` total over the same days. Purchases are not in these totals: judge paid tests on billing records with a per-channel code or the consented pipeline.

## Six saved-report recipes

Every insight must show numerator, denominator, opt-in coverage, acquisition-unknown count, and maturity cutoff. Segment by platform/acquisition only with denominator counts. Hide percentages for cohorts below 20 accounts; show “insufficient cohort” instead. Never render an immature D7/D30 cohort as zero.

### 1. Visitor → signup

- **Population:** consented `public_entry_viewed` with `surface` `landing` or `pricing`; native/auth-only entries are not web landing visitors.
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

- **Source:** RevenueCat's normalized authoritative subscription/revenue reports, cross-checked with Apple/Google/Cashfree under their documented currency/refund conventions—not a PostHog formula.
- **Rules:** exclude trials; deduplicate cross-platform aliases; cancellation while paid access remains is not realized churn; never multiply `isPro` accounts by list price or add unlike currencies.
- **Decision:** financial health for all subscribers. PostHog billing events are explicitly opt-in coverage only and cannot represent total users or revenue.

Notification opens and 24-hour attribution remain intermediate associations, not meaningful retention actions or proof of causality. No generic SaaS benchmark is a target: establish the first mature observed baseline, compare later cohorts, and verify retention association before changing prompts or packaging.

## Notification reports

- Notification return: distinct accounts with `notification_attributed_action` within 24 hours of an owned `notification_opened` ÷ distinct accounts with an owned `notification_opened` in the cohort week.
- Organic history continuation: distinct accounts with `retention_action_completed` after `on_this_day_viewed`/`on_this_day_clicked` and before the observation window ends ÷ distinct accounts with either history event. Keep independent of notification opens.
- Funnel: `notification_accepted` → `notification_received` (known foreground coverage only) → `notification_opened` → `notification_attributed_action` (24 h).
- Guardrails: accepted occurrences per user, `notification_eligibility` suppression reasons, explicit disables, and failed/unknown rates by category/platform.
- The first-action-anchored D7/D30 report is a separately named legacy diagnostic, never the headline definition.

Do not infer delivery from acceptance, treat missing background receipts as failures, or read 24-hour attribution as causation.
