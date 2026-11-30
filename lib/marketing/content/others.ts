// Two other journal apps compared, in the plainer editorial register (docs/voice.md): no first person, All My Days
// only in the separate panel after the table, the page's one pitch (owner, 2026-11-29). Brief and built for the
// decision (owner, 2026-11-30): the answer in a sentence or two, a quick pick, a table of short answers led by the
// question that decides that pair, then at most two short sections. Every claim comes from SOURCES
// (lib/marketing/apps.ts) as read on CHECKED; a feature one app's pages don't list is left out of the contrast
// rather than claimed missing.
import { CHECKED, SOURCES } from '../apps'
import type { ContentPage } from '../types'

const DAY_ONE_PRICE = 'Free plan; Silver $49.99 a year'
const DAY_ONE_DEVICES = 'Apple, Android, Windows, web'
const DAY_ONE_IMPORTS = 'Apple Journal, text; Journey on Android'
const DAY_ONE_EXPORT = 'PDF, JSON, Markdown'
const DASH_NOTE = 'A dash means the app\'s own pages don\'t list it.'

/** The All My Days panel on these pages: an invitation for readers with years they never wrote down. */
const PANEL = {
  after: 'table',
  title: 'Have memories from before you kept a journal?',
  text: 'Start a timeline of your life from the ones you remember. Speak or type a few, and All My Days drafts your first chapters for you to review, with a daily journal and habits beside them.',
  caveat: 'It isn\'t end-to-end encrypted, and it doesn\'t import other journals yet.'
}

export const dayOneVsAppleJournal: ContentPage = {
  id: 'compare-day-one-vs-apple-journal',
  path: '/compare/day-one-vs-apple-journal',
  kind: 'others',
  label: 'Day One vs Apple Journal',
  summary: 'Free and Apple-only, or a free plan and everywhere.',
  seoTitle: 'Day One vs Apple Journal: Price, Privacy and Features',
  description: 'Apple Journal is free and private on iPhone, iPad and Mac. Day One runs everywhere, with a free plan and Silver at $49.99 a year. Devices, price and privacy compared.',
  kicker: 'Compare',
  title: 'Day One or Apple Journal?',
  accent: 'It depends on your devices.',
  answer: [
    'All Apple, and want it free? Apple Journal. Use Android, Windows or the web, or want more writing tools? Day One. Both are end-to-end encrypted; Day One by default for new journals.'
  ],
  verdict: {
    title: 'Quick pick',
    picks: [
      { name: 'Pick Apple Journal if', points: ['You only use iPhone, iPad and Mac', 'You want it free and already installed', 'You write by hand on an iPad'] },
      { name: 'Pick Day One if', points: ['You use Android, Windows or the web', 'You want templates, prompts and audio', 'You want PDF or Markdown exports'] }
    ]
  },
  table: {
    caption: 'At a glance',
    columns: ['Day One', 'Apple Journal'],
    rows: [
      { label: 'Devices', cells: [DAY_ONE_DEVICES, 'iPhone, iPad and Mac only'] },
      { label: 'Price (US)', cells: [DAY_ONE_PRICE, 'Free'] },
      { label: 'Free-plan limits', cells: ['One photo per entry; one app', 'None'] },
      { label: 'Writing help', cells: ['Prompts and templates; audio on Silver', 'Suggestions from your day'] },
      { label: 'End-to-end encryption', cells: ['Yes, by default for new journals', 'Yes'] },
      { label: 'Integrations', cells: ['Strava, Zapier, IFTTT on Silver', '—'] },
      { label: 'Backups', cells: ['Day One Sync', 'Synced, but not in iCloud backups'] },
      { label: 'Export', cells: [DAY_ONE_EXPORT, 'All entries as a ZIP'] }
    ],
    note: `On Day One's free plan, the web app doesn't count as the one app. ${DASH_NOTE}`
  },
  sections: [
    {
      id: 'switching-phones',
      title: 'Switching to Android?',
      blocks: [
        { p: 'Apple Journal stays behind: there\'s no app for Android or Windows. Export your entries as a ZIP first; Day One can import them on iPhone or Mac and then sync them to Android (on its free plan, switch your one active app to the phone). [More options](/compare/apple-journal-alternatives)' }
      ]
    }
  ],
  panel: {
    ...PANEL,
    links: [
      { label: 'All My Days vs Apple Journal', to: '/compare/apple-journal' },
      { label: 'All My Days vs Day One', to: '/compare/day-one' }
    ]
  },
  faqs: [
    { q: 'Is Day One better than Apple Journal?', a: 'For devices, writing tools and exports, yes. For price and simplicity on Apple devices, Apple Journal: it\'s free and already installed.' },
    { q: 'Can I use Apple Journal on Android or Windows?', a: 'No. Apple makes Journal for iPhone, iPad and Mac only. See [the alternatives](/compare/apple-journal-alternatives).' },
    { q: 'Are Apple Journal entries in my iCloud backup?', a: 'No. Apple says Journal entries sync to iCloud but aren\'t included in iCloud backups; they\'re only in encrypted backups made on a computer.' },
    { q: 'Is Day One free?', a: 'Its Basic plan is, with one photo per entry and one Day One app plus the web app. Silver is $49.99 a year. Details in [Is Day One free?](/compare/day-one-pricing)' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneWeb, SOURCES.dayOneBasicDevice, SOURCES.dayOneE2ee, SOURCES.dayOneExport, SOURCES.dayOneImportAppleJournal, SOURCES.dayOneHome, SOURCES.appleJournalStore, SOURCES.appleJournalProtect, SOURCES.appleJournalExport, SOURCES.appleICloudSecurity],
  reviewed: CHECKED,
  related: ['compare-apple-journal-alternatives', 'compare-day-one-pricing', 'compare-day-one', 'compare-apple-journal']
}

export const dayOneVsJourney: ContentPage = {
  id: 'compare-day-one-vs-journey',
  path: '/compare/day-one-vs-journey',
  kind: 'others',
  label: 'Day One vs Journey',
  summary: 'Two cross-platform journals at about $50 a year.',
  seoTitle: 'Day One vs Journey: Which Journal App Is Better?',
  description: 'Day One and Journey both run on every major platform and cost about $50 a year. How they differ on encryption, devices, payment options and import.',
  kicker: 'Compare',
  title: 'Day One or Journey?',
  accent: 'Closer than you\'d think.',
  answer: [
    'Day One for the deeper writing app, with encryption on by default for new journals. Journey for Linux and Wear OS, monthly or lifetime payment, and imports from other apps. Both cost about $50 a year.'
  ],
  verdict: {
    title: 'Quick pick',
    picks: [
      { name: 'Pick Day One if', points: ['You want encryption on, with nothing to set up', 'You want templates, prompts and audio transcription', 'You add lots of photos: up to 30 per entry'] },
      { name: 'Pick Journey if', points: ['You use Linux or a Wear OS watch', 'You\'d rather pay monthly, or once', 'You\'re arriving from Day One, Apple Journal or Daylio'] }
    ]
  },
  table: {
    caption: 'At a glance',
    columns: ['Day One', 'Journey'],
    rows: [
      { label: 'End-to-end encryption', cells: ['Yes, by default for new journals', 'Optional; you turn it on'] },
      { label: 'Devices', cells: [DAY_ONE_DEVICES, 'Those, plus Linux and Wear OS'] },
      { label: 'Price (US)', cells: [DAY_ONE_PRICE, 'Free version; about $50 a year'] },
      { label: 'Ways to pay', cells: ['Yearly', 'Monthly, yearly or lifetime'] },
      { label: 'Media per entry', cells: ['Up to 30 on Silver', 'Up to 20 on Membership'] },
      { label: 'Imports', cells: [DAY_ONE_IMPORTS, 'Day One, Daylio; Apple Journal on desktop'] },
      { label: 'Looking back', cells: ['On This Day', 'Throwback, on Membership'] },
      { label: 'Export', cells: [DAY_ONE_EXPORT, 'ZIP, PDF; Word, ePub on Membership'] }
    ]
  },
  sections: [
    {
      id: 'which-is-more-private',
      title: 'Which is more private?',
      blocks: [
        { p: 'Day One, by default: it encrypts new journals end to end automatically. Journey offers end-to-end encryption on every plan once you turn it on; even then, photos and videos are processed on its servers before they\'re encrypted, and entry dates stay unencrypted.' }
      ]
    },
    {
      id: 'moving-between-them',
      title: 'Can you move from Day One to Journey?',
      blocks: [
        { p: 'Yes. Export a JSON archive from Day One, then use Journey\'s Day One import. Going back, Day One\'s Android app imports a Journey export directly.' }
      ]
    }
  ],
  panel: {
    ...PANEL,
    links: [
      { label: 'All My Days vs Day One', to: '/compare/day-one' },
      { label: 'All My Days vs Journey', to: '/compare/journey' }
    ]
  },
  faqs: [
    { q: 'Is Journey better than Day One?', a: 'Neither outright. Day One has deeper writing tools and encryption on by default; Journey runs on more platforms, offers monthly and lifetime payment and imports from more apps.' },
    { q: 'Does Day One have a monthly plan?', a: 'No. Day One says monthly plans aren\'t offered at this time; Silver and Gold are yearly.' },
    { q: 'Which works on Linux?', a: 'Journey has a Linux app. Day One works on Linux only through its web app.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneSubscribe, SOURCES.dayOneE2ee, SOURCES.dayOneWeb, SOURCES.dayOneImport, SOURCES.dayOneImportJourney, SOURCES.dayOneImportAppleJournal, SOURCES.dayOneExport, SOURCES.dayOneHome, SOURCES.journeyHome, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.journeyImportAppleJournal],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one-pricing', 'compare-day-one', 'compare-journey']
}

export const dayOneVsDiarium: ContentPage = {
  id: 'compare-day-one-vs-diarium',
  path: '/compare/day-one-vs-diarium',
  kind: 'others',
  label: 'Day One vs Diarium',
  summary: 'A subscription service, or an app you buy once.',
  seoTitle: 'Day One vs Diarium: Subscription or One-Time Purchase?',
  description: 'Diarium is a one-time purchase with no account and sync through your own cloud. Day One is a subscription with its own encrypted sync and a web app.',
  kicker: 'Compare',
  title: 'Day One or Diarium?',
  accent: 'Rent the service, or own the app.',
  answer: [
    'Diarium if you\'d rather pay once and keep your journal in your own cloud storage, with no account. Day One if you want encrypted sync with nothing to set up, and a web app.'
  ],
  verdict: {
    title: 'Quick pick',
    picks: [
      { name: 'Pick Diarium if', points: ['You\'d rather pay once than every year', 'You don\'t want another account', 'You want your calendar, weather and Strava pulled in'] },
      { name: 'Pick Day One if', points: ['You want encrypted sync, set up for you', 'You need a web or Apple Watch app', 'You want templates, prompts and audio'] }
    ]
  },
  table: {
    caption: 'At a glance',
    columns: ['Day One', 'Diarium'],
    rows: [
      { label: 'How you pay', cells: [DAY_ONE_PRICE, 'Free; Pro once per platform'] },
      { label: 'Account', cells: ['Day One account', 'None needed'] },
      { label: 'Where entries sync', cells: ['Day One Sync', 'Your own cloud storage, on Pro'] },
      { label: 'End-to-end encryption', cells: ['Yes, by default for new journals', 'Optional beta, off by default'] },
      { label: 'Devices', cells: [DAY_ONE_DEVICES, 'Apple, Android, Windows; no web'] },
      { label: 'Integrations', cells: ['Strava, Zapier, IFTTT on Silver', 'On Pro: calendar, weather, Strava'] },
      { label: 'Imports', cells: [DAY_ONE_IMPORTS, 'Day One, Journey, Apple Journal'] },
      { label: 'Export', cells: [DAY_ONE_EXPORT, 'Text, HTML, JSON; PDF on Pro'] }
    ],
    note: 'On Windows, Diarium is a paid app that includes Pro. Its Apple Journal import runs on its iPhone and Mac apps, per its developer.'
  },
  sections: [
    {
      id: 'which-costs-less',
      title: 'Which costs less?',
      blocks: [
        { p: 'Over a few years, almost certainly Diarium: you pay once for each platform you use. Day One Silver is $49.99 every year, though its free Basic plan costs nothing. More in [Is Day One free?](/compare/day-one-pricing)' }
      ]
    }
  ],
  panel: {
    ...PANEL,
    links: [{ label: 'All My Days vs Day One', to: '/compare/day-one' }]
  },
  faqs: [
    { q: 'Is Diarium a subscription?', a: 'No. Diarium Pro is a one-time purchase per platform; on Windows the app is paid upfront and includes Pro.' },
    { q: 'Does Diarium need an account?', a: 'No. Sync, a Pro feature, uses your own OneDrive, Google Drive, iCloud, Dropbox or WebDAV.' },
    { q: 'Can Diarium import my Day One journal?', a: 'Yes. Diarium lists migration from Day One, Journey, Apple Journal, Daylio and others.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneE2ee, SOURCES.dayOneExport, SOURCES.dayOneHome, SOURCES.dayOneWeb, SOURCES.dayOneWindows, SOURCES.dayOneImportJourney, SOURCES.dayOneImportAppleJournal, SOURCES.diariumHome, SOURCES.diariumWindows, SOURCES.diariumEncryption, SOURCES.diariumAppleJournal],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one-pricing', 'compare-day-one-vs-journey', 'compare-day-one']
}
