# Human guarantees

Purpose: what All My Days has promised users and therefore must keep true. Owners: `app/pages/privacy/index.vue`, `app/pages/terms.vue`, `app/pages/pricing.vue` (the published text wins). Read before changing data handling, providers, analytics, export or deletion, billing, plan limits, emails or the legal and pricing pages.

If a change would break one of these, change the published page in the same commit and bump `LEGAL_EFFECTIVE` (`app/utils/legal.ts`). Details and reasons: [legal-launch.md](legal-launch.md).

## Data

- Content belongs to the user. We don't sell personal data or use content for ads or to train AI.
- A provider is listed in Privacy `#service-providers` before it receives personal data.
- Analytics stay off until the user accepts; events carry no journal text, titles, media, search terms or email addresses. Error reports go through `lib/observability/sentry-scrub.ts`.
- Life Setup sends nothing until "Create draft", never stores the recording, and adds nothing to My Story without the user's confirmation.
- Say nothing either way about end-to-end encryption.
- Retention periods in Privacy `#retention` match the real provider settings.

## User rights

- Export (ZIP with originals, kept 7 days) and account deletion work in the app and on the web without installing anything.
- `/delete-account` keeps working: it is Google Play's deletion URL. People who can't sign in can ask by email.
- Rights requests are answered within one month; complaints are acknowledged within 48 hours and resolved within one month (grievance officer in Contact).

## Billing and plans

- Pro: unlimited memories, journal entries and habits (`UNLIMITED_COUNT`; never reintroduce a reachable cap) and a fixed 20 GB of media.
- One subscription covers web, iPhone and Android.
- 14-day full refund of the first web or Google Play purchase; after that, purchases are final unless local law says otherwise. EU and UK users can withdraw in that window by email or post.
- Yearly web plans get a reminder email before renewal; price changes are announced in advance.
- A struck-through price is a real one: the regular monthly price (`REGULAR_MONTHLY` in `pricing.vue`) or twelve months at today's monthly.
- When Pro or the trial ends, content stays viewable, searchable, exportable and deletable.

## Service and email

- We may change features or close the service at any time, but a closure comes with reasonable notice and time to export. EU and UK users keep their legal protections on paid features.
- Account, security, billing and legal emails always send; any news email has an unsubscribe link and consent where the law requires it.

## Operator duties

- Watch the support mailbox (requests, refunds, deletion, complaints).
- A "Storage watch" email means an account reached 80% of 20 GB: follow Keep-in-mind K32.
