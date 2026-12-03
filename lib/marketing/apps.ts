// Invariants: the fact sheet behind every comparison page. Each claim about another app comes from one of the
// SOURCES below, as read on CHECKED; when a source changes, update the claim, the date and every page that uses
// it (docs/launch-marketing.md, Step 3: fair by rule). Our own facts come from the code that enforces them.
import { PLAN_LIMITS, TRIAL_DURATION_DAYS } from '../domain/billing'
import { formatWebMoney, WEB_PRICES } from '../domain/webBilling'
import { siteUrl } from './site'

/** The day the competitor sources were last read. Shown on every page as its reviewed date. */
export const CHECKED = '2026-12-02'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** A checked date as people read it ('29 November 2026'), the same on server and client. */
export function formatCheckedDate(iso: string) {
  const [year, month, day] = iso.split('-').map(Number)
  return `${day} ${MONTHS[month! - 1]} ${year}`
}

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
  dayOneCollections: { label: 'Day One: Journal Collections', url: 'https://dayoneapp.com/guides/tips-and-tutorials/journal-collections/' },
  dayOneWeb: { label: 'Day One: Getting started on the web (Basic and the web app)', url: 'https://dayoneapp.com/guides/day-one-on-the-web/getting-started-on-the-web/' },
  dayOneBasicDevice: { label: 'Day One: Using Day One Sync on a single device (Basic plan)', url: 'https://dayoneapp.com/guides/day-one-sync/secure-cloud-backup/' },
  dayOneWindows: { label: 'Day One: Day One for Windows, getting started', url: 'https://dayoneapp.com/guides/day-one-windows/day-one-for-windows-getting-started/' },
  dayOneImportAppleJournal: { label: 'Day One: Importing from Apple Journal', url: 'https://dayoneapp.com/guides/tips-and-tutorials/importing-from-apple-journal/' },
  dayOneImportJourney: { label: 'Day One: Importing data from Journey', url: 'https://dayoneapp.com/guides/day-one-for-android/importing-data-from-journey/' },
  appleJournalStore: { label: 'Apple: Journal on the App Store', url: 'https://apps.apple.com/us/app/journal/id6447391597' },
  appleJournalProtect: { label: 'Apple: Protect your journal entries on iPhone', url: 'https://support.apple.com/guide/iphone/protect-your-journal-entries-iph9c59b1557/ios' },
  appleJournalExport: { label: 'Apple: Back up, export, and print Journal entries on iPhone', url: 'https://support.apple.com/en-us/121822' },
  appleICloudSecurity: { label: 'Apple: iCloud data security overview', url: 'https://support.apple.com/en-us/102651' },
  journeyHome: { label: 'Journey: home page (apps and platforms)', url: 'https://journey.cloud/' },
  journeyBasics: { label: 'Journey: What is Journey? (views, throwback, mood, attachments)', url: 'https://support.journey.cloud/en/categories/journey-basics/articles/what-is-journey' },
  journeyMembership: { label: 'Journey: Membership', url: 'https://journey.cloud/membership' },
  journeyPlans: { label: 'Journey: Comparison of Free and Paid Plans', url: 'https://support.journey.cloud/en/categories/purchase-payment/articles/journey-license-comparison' },
  journeyAppStore: { label: 'Journey on the App Store (US): in-app Membership, monthly, yearly and lifetime', url: 'https://apps.apple.com/us/app/journey-diary-journal/id1300202543' },
  journeyImportExport: { label: 'Journey: Import, Export & Publish guides', url: 'https://support.journey.cloud/categories/import-export-publish' },
  journeyEncryption: { label: 'Journey: How does encryption work in Journey', url: 'https://support.journey.cloud/en/categories/synchronization-cloud/articles/how-does-encryption-work-in-journey' },
  journeyImportDayOne: { label: 'Journey: Import Day One (video and audio are not imported)', url: 'https://support.journey.cloud/en/categories/import-export-publish/articles/import-day-one' },
  journeyImportAppleJournal: { label: 'Journey: Import Apple Journal', url: 'https://support.journey.cloud/en/categories/import-export-publish/articles/import-apple-journal' },
  diariumHome: { label: 'Diarium: home page, features and FAQ', url: 'https://diariumapp.com/en' },
  diariumWindows: { label: 'Diarium on the Microsoft Store', url: 'https://apps.microsoft.com/detail/9nblggh4vzz1' },
  diariumEncryption: { label: 'Diarium forum: Security and encryption (the developer, on the optional end-to-end encryption beta)', url: 'https://forum.diariumapp.com/d/1331-sicherheit-und-verschlusselung' },
  diariumAppleJournal: { label: 'Diarium forum: Apple Journal import (the developer, November 2025)', url: 'https://forum.diariumapp.com/d/5304' },
  ourPricing: { label: 'All My Days: Pricing', url: siteUrl('/pricing') },
  ourPrivacy: { label: 'All My Days: Privacy Policy', url: siteUrl('/privacy') }
} satisfies Record<string, Source>

// All My Days, from the code that enforces each fact.
const usd = WEB_PRICES.USD
export const OURS = {
  annual: formatWebMoney(usd.annual, 'USD'),
  monthly: formatWebMoney(usd.monthly, 'USD'),
  trialDays: TRIAL_DURATION_DAYS,
  /** Pro's storage for photos and video; the trial has every Pro feature with trialMedia instead. */
  media: `${Math.round(PLAN_LIMITS.pro.maxStorageBytes / 1e9)} GB`,
  trialMedia: `${Math.round(PLAN_LIMITS.trial.maxStorageBytes / 1e9)} GB`,
  /** The comparison pages launch with the iPhone and Android apps (owner, 2026-12-03), so they speak of all three. */
  platforms: 'Web, iPhone and Android',
  price: `${formatWebMoney(usd.annual, 'USD')} a year or ${formatWebMoney(usd.monthly, 'USD')} a month (launch prices, US)`,
  /** The one line beside a closing call to action (owner, 2026-12-03: short). */
  afterTrial: `${TRIAL_DURATION_DAYS} days free on the web, no card needed. Then choose Pro for ${formatWebMoney(usd.annual, 'USD')} a year or ${formatWebMoney(usd.monthly, 'USD')} a month.`,
  trial: `${TRIAL_DURATION_DAYS}-day free trial of every Pro feature (with ${Math.round(PLAN_LIMITS.trial.maxStorageBytes / 1e9)} GB for photos and video), no card needed`
}
