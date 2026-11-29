// Invariants: the fact sheet behind every comparison page. Each claim about another app comes from one of the
// SOURCES below, as read on CHECKED; when a source changes, update the claim, the date and every page that uses
// it (docs/launch-marketing.md, Step 3: fair by rule). Our own facts come from the code that enforces them.
import { PLAN_LIMITS, TRIAL_DURATION_DAYS } from '../domain/billing'
import { formatWebMoney, WEB_PRICES } from '../domain/webBilling'
import { APPS_LIVE, siteUrl } from './site'

/** The day the competitor sources were last read. Shown on every page as its reviewed date. */
export const CHECKED = '2026-11-29'

export type Source = { label: string, url: string }

export const SOURCES = {
  dayOnePlans: { label: 'Day One: Choose a Day One Plan', url: 'https://dayoneapp.com/plans/' },
  dayOnePricingGuide: { label: 'Day One: Pricing & Features Guide', url: 'https://dayoneapp.com/guides/premium-subscription/day-one-pricing-features-guide/' },
  dayOneSubscribe: { label: 'Day One: Subscribing to Day One Silver or Gold', url: 'https://dayoneapp.com/guides/premium-subscription/subscribing-to-day-one-premium/' },
  dayOneImport: { label: 'Day One: Import and Export Archives', url: 'https://dayoneapp.com/guides/import-export/' },
  dayOneE2ee: { label: 'Day One: End-to-End Encryption FAQ', url: 'https://dayoneapp.com/guides/day-one-sync/end-to-end-encryption-faq/' },
  dayOneExport: { label: 'Day One: Exporting entries', url: 'https://dayoneapp.com/guides/tips-and-tutorials/exporting-entries/' },
  dayOneOnThisDay: { label: 'Day One: On This Day view', url: 'https://dayoneapp.com/guides/tips-and-tutorials/on-this-day-view/' },
  dayOneHome: { label: 'Day One: home page (apps and platforms)', url: 'https://dayoneapp.com/' },
  appleJournalStore: { label: 'Apple: Journal on the App Store', url: 'https://apps.apple.com/us/app/journal/id6447391597' },
  appleJournalProtect: { label: 'Apple: Protect your journal entries on iPhone', url: 'https://support.apple.com/guide/iphone/protect-your-journal-entries-iph9c59b1557/ios' },
  appleJournalExport: { label: 'Apple: Back up, export, and print Journal entries on iPhone', url: 'https://support.apple.com/en-us/121822' },
  appleICloudSecurity: { label: 'Apple: iCloud data security overview', url: 'https://support.apple.com/en-us/102651' },
  journeyHome: { label: 'Journey: home page (apps and platforms)', url: 'https://journey.cloud/' },
  journeyMembership: { label: 'Journey: Membership', url: 'https://journey.cloud/membership' },
  journeyPlans: { label: 'Journey: Comparison of Free and Paid Plans', url: 'https://support.journey.cloud/en/categories/purchase-payment/articles/journey-license-comparison' },
  journeyImportExport: { label: 'Journey: Import, Export & Publish guides', url: 'https://support.journey.cloud/categories/import-export-publish' },
  diariumHome: { label: 'Diarium: home page, features and FAQ', url: 'https://diariumapp.com/en' },
  diariumWindows: { label: 'Diarium on the Microsoft Store', url: 'https://apps.microsoft.com/detail/9nblggh4vzz1' },
  ourPricing: { label: 'All My Days: Pricing', url: siteUrl('/pricing') },
  ourPrivacy: { label: 'All My Days: Privacy Policy', url: siteUrl('/privacy') }
} satisfies Record<string, Source>

// All My Days, from the code that enforces each fact.
const usd = WEB_PRICES.USD
export const OURS = {
  annual: formatWebMoney(usd.annual, 'USD'),
  monthly: formatWebMoney(usd.monthly, 'USD'),
  trialDays: TRIAL_DURATION_DAYS,
  media: `${Math.round(PLAN_LIMITS.pro.maxStorageBytes / 1e9)} GB`,
  platforms: APPS_LIVE ? 'Web, iPhone and Android' : 'Web now; iPhone and Android apps coming soon',
  price: `${formatWebMoney(usd.annual, 'USD')} a year or ${formatWebMoney(usd.monthly, 'USD')} a month (launch prices, US)`,
  trial: `${TRIAL_DURATION_DAYS}-day free trial of everything, no card needed`
}
