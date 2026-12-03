// Alternatives and pricing pages, in the plainer editorial register (docs/voice.md). They compare other apps only
// and answer the reader's own question first (why they're leaving, where Apple Journal runs, what Day One costs),
// briefly (owner, 2026-11-30); All My Days appears in the one labelled panel, which says where it starts fresh.
// Facts come from SOURCES (lib/marketing/apps.ts) as read on CHECKED.
import { CHECKED, OURS, SOURCES } from '../apps'
import { no, say, yes } from '../cells'
import type { ContentPage } from '../types'

export const dayOneAlternatives: ContentPage = {
  id: 'compare-day-one-alternatives',
  path: '/compare/day-one-alternatives',
  kind: 'others',
  label: 'Day One alternatives',
  summary: 'Leaving Day One? The right app for your reason.',
  seoTitle: 'Day One Alternatives: The Right Journal for Why You\'re Leaving',
  description: 'The best Day One alternatives for price, privacy and platforms: Apple Journal, Journey and Diarium, and how to take your journal with you.',
  brand: 'day-one',
  covers: ['day-one', 'apple-journal', 'diarium', 'journey'],
  title: 'Day One alternatives,',
  accent: 'matched to why you\'re leaving.',
  answer: [
    'It depends on why you\'re leaving: Apple Journal to go free on Apple devices, Diarium to pay once, Journey for Linux, a watch or a monthly plan. Journey and Diarium both import Day One journals.'
  ],
  table: {
    caption: 'Find your reason',
    columns: ['Consider', 'Watch out for', 'Imports Day One?'],
    rows: [
      { label: 'You want it free', cells: [say('Apple Journal', 'Free on Apple devices'), say('Apple devices only', 'No Android or web'), no()] },
      { label: 'Only the price bothers you', cells: [say('Day One Basic', 'The free plan'), say('One photo per entry', 'One app plus the web'), say('It\'s Day One')] },
      { label: 'You\'re done with subscriptions', cells: [say('Diarium', 'Pro paid once'), say('No web app'), yes()] },
      { label: 'You want Linux, a watch or monthly pay', cells: [say('Journey', 'Linux, Wear OS, monthly'), say('Encryption is opt-in', 'You turn it on'), yes()] },
      { label: 'You don\'t want AI features', cells: [say('Day One Silver', 'AI is Gold only'), say('Still $49.99 a year'), say('It\'s Day One')] }
    ]
  },
  sections: [
    {
      id: 'take-your-journal-with-you',
      title: 'Taking your Day One journal with you',
      blocks: [
        {
          steps: [
            { title: 'Export everything', text: 'Day One exports a JSON archive, with your photos, from any of its apps.' },
            { title: 'Import it', text: 'Journey and Diarium both list a Day One import. Apple Journal doesn\'t.' },
            { title: 'Check before you cancel', text: 'Open a few old entries in the new app. Basic is free, so keep your account until you\'re sure.' }
          ]
        }
      ]
    }
  ],
  panel: {
    after: 'table',
    title: 'Leaving for the bigger picture?',
    text: 'Start a timeline of your life from the memories you have, with a daily journal and habits beside it. Speak or type a few, and All My Days drafts your first chapters for you to review.',
    caveat: 'It isn\'t end-to-end encrypted, and it doesn\'t import Day One journals yet.',
    links: [{ label: 'All My Days vs Day One', to: '/compare/day-one' }]
  },
  faqs: [
    { q: 'What is the best free alternative to Day One?', a: 'On Apple devices, Apple Journal. Elsewhere, Journey has a free version and Diarium is free on most platforms. Day One\'s own Basic plan is free too.' },
    { q: 'Which Day One alternative can import my entries?', a: 'Journey and Diarium. Export a JSON archive from Day One first.' },
    { q: 'Is there a Day One alternative without a subscription?', a: 'Yes. Diarium Pro is a one-time purchase per platform, Journey sells a lifetime Membership, and Apple Journal is free.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOneWeb, SOURCES.dayOneExport, SOURCES.dayOneImport, SOURCES.appleJournalStore, SOURCES.appleICloudSecurity, SOURCES.journeyHome, SOURCES.journeyMembership, SOURCES.journeyAppStore, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.diariumHome, SOURCES.diariumEncryption, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one', 'compare-day-one-vs-journey', 'compare-day-one-vs-diarium', 'compare-day-one-pricing']
}

export const appleJournalAlternatives: ContentPage = {
  id: 'compare-apple-journal-alternatives',
  path: '/compare/apple-journal-alternatives',
  kind: 'others',
  label: 'Apple Journal for Android and Windows',
  summary: 'There\'s no Apple Journal off Apple devices. What to use instead.',
  seoTitle: 'Apple Journal for Android or Windows? What to Use Instead',
  description: 'There is no Apple Journal app for Android, Windows or the web. The journals that run there, and how to move your Apple Journal entries.',
  brand: 'apple-journal',
  title: 'Apple Journal on Android or Windows?',
  accent: 'Here\'s what to use instead.',
  answer: [
    'There isn\'t one: Apple makes Journal for iPhone, iPad and Mac only. On Android or Windows, use Day One or Journey, which also run on the web, or Diarium, which needs no account.'
  ],
  verdict: {
    title: 'Quick pick',
    picks: [
      { name: 'Day One', points: ['Encryption on by default for new journals', 'Imports Apple Journal on iPhone or Mac', 'Free plan; Silver $49.99 a year'] },
      { name: 'Journey', points: ['Runs on nearly everything', 'Imports Apple Journal on its desktop apps', 'Free version; $49.99 a year'] },
      { name: 'Diarium', points: ['No account; Pro is paid once', 'Imports Apple Journal on its Apple apps', 'No web app'] }
    ]
  },
  table: {
    caption: 'Six things that change the decision',
    columns: ['Day One', 'Journey', 'Diarium'],
    rows: [
      { label: 'Android', cells: [yes(), yes(), yes()] },
      { label: 'Windows', cells: [yes(), yes(), yes('Paid app')] },
      { label: 'Web', cells: [yes(), yes(), no()] },
      { label: 'Imports Apple Journal', cells: [say('On iPhone or Mac'), say('On its desktop apps'), say('On its Apple apps')] },
      { label: 'Price (US)', cells: [say('$49.99 a year', 'No monthly · free plan'), say('$49.99 a year', '$6.99 a month in app · free plan'), say('Pro paid once', 'Free version; paid on Windows')] },
      { label: 'End-to-end encryption', cells: [yes('By default for new journals'), say('Optional', 'You turn it on'), say('Optional beta', 'Off by default')] }
    ]
  },
  sections: [
    {
      id: 'move-your-entries',
      title: 'Moving your Apple Journal entries',
      blocks: [
        {
          steps: [
            { title: 'Export from Journal on your iPhone', text: 'All your entries, as one ZIP with their photos ([Apple\'s guide](https://support.apple.com/en-us/121822)).' },
            { title: 'Import where your new app allows', text: 'Day One on iPhone or Mac; Journey on its Mac, Windows or Linux app.' },
            { title: 'Sync to Android or Windows', text: 'Install the same app there and sign in. On Day One\'s free plan, make the new device your one active Day One app (you can switch once every 30 days; for now, the Windows app doesn\'t count). Keep the ZIP as your copy.' }
          ]
        }
      ]
    }
  ],
  panel: {
    after: 'table',
    title: 'Starting fresh on Windows or the web?',
    text: 'All My Days runs on iPhone, Android and the web. Speak or type a few memories, and it drafts a timeline of your life for you to review, with a daily journal and habits beside it.',
    caveat: 'It isn\'t end-to-end encrypted, and it doesn\'t import Apple Journal entries yet.',
    links: [{ label: 'All My Days vs Apple Journal', to: '/compare/apple-journal' }]
  },
  faqs: [
    { q: 'Is Apple Journal available on Android or Windows?', a: 'No. Apple makes Journal for iPhone, iPad and Mac only, with no web version.' },
    { q: 'Is the Apple Journal APK safe?', a: 'Apple doesn\'t publish Journal for Android, so any Apple Journal APK comes from someone else. Don\'t install it: a journal app can read everything you write in it.' },
    { q: 'Can I move my Apple Journal entries to Android?', a: 'Yes. Export them from Journal on your iPhone, import the ZIP with Day One on iPhone or Mac (or Journey on a computer), then install that app on Android and sync. On Day One\'s free plan, switch your active device to the Android phone.' }
  ],
  sources: [SOURCES.appleJournalStore, SOURCES.appleJournalExport, SOURCES.appleICloudSecurity, SOURCES.dayOneHome, SOURCES.dayOnePlans, SOURCES.dayOneBasicDevice, SOURCES.dayOneWindows, SOURCES.dayOneE2ee, SOURCES.dayOneImportAppleJournal, SOURCES.journeyHome, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportAppleJournal, SOURCES.diariumHome, SOURCES.diariumEncryption, SOURCES.diariumAppleJournal, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-apple-journal', 'compare-day-one-vs-apple-journal', 'compare-day-one-alternatives', 'guide-life-timeline']
}

export const dayOnePricing: ContentPage = {
  id: 'compare-day-one-pricing',
  path: '/compare/day-one-pricing',
  kind: 'others',
  label: 'Is Day One free?',
  summary: 'Day One\'s Basic, Silver and Gold plans, and what happened to Premium.',
  seoTitle: 'Is Day One Free? Day One Pricing and Plans Explained',
  description: 'Day One has a free Basic plan with limits. Silver is $49.99 a year and Gold $74.99. What each plan includes, what happened to Premium, and cheaper options.',
  brand: 'day-one',
  title: 'Is Day One free?',
  accent: 'Yes, with limits.',
  answer: [
    'Yes. Basic is free indefinitely, with one photo per entry and one Day One app plus the web app. Silver is $49.99 a year, Gold $74.99, and there\'s no monthly plan.'
  ],
  table: {
    caption: 'Day One plans (US prices)',
    columns: ['Basic', 'Silver', 'Gold'],
    rows: [
      { label: 'Price', cells: [say('Free'), say('$49.99 a year'), say('$74.99 a year')] },
      { label: 'Photos and video', cells: [say('One photo', 'Per entry'), say('Up to 30', 'Per entry'), say('Up to 30', 'Per entry')] },
      { label: 'Day One apps', cells: [say('One app', 'Plus web and Windows, for now'), say('All apps', 'In sync'), say('All apps', 'In sync')] },
      { label: 'End-to-end encryption', cells: [yes(), yes(), yes()] },
      { label: 'Audio, drawings, PDFs', cells: [no(), yes(), yes()] },
      { label: 'Strava, Zapier, IFTTT', cells: [no(), yes(), yes()] },
      { label: 'AI features', cells: [no(), no(), yes()] },
      { label: 'Printed books', cells: [say('No discount'), say('25% off'), say('35% off')] }
    ]
  },
  sections: [
    {
      id: 'which-plan-fits',
      title: 'Which plan fits?',
      blocks: [
        {
          list: [
            '**Basic** if you write on one phone, perhaps with the web or Windows app on a computer, and rarely add more than one photo. You can switch which app is active once every 30 days.',
            '**Silver** if you use two Day One apps, such as an iPhone and a Mac, or add photos freely.',
            '**Gold** only for Day One\'s AI features.'
          ]
        }
      ]
    },
    {
      id: 'cheaper-options',
      title: 'Cheaper ways to keep a journal',
      blocks: [
        {
          list: [
            '**Apple Journal:** free, on iPhone, iPad and Mac only. [Compare](/compare/day-one-vs-apple-journal)',
            '**Journey:** a free version, with monthly (in its apps), yearly and lifetime Membership. [Compare](/compare/day-one-vs-journey)',
            '**Diarium:** free on most platforms; Pro is paid once. [Compare](/compare/day-one-vs-diarium)'
          ]
        }
      ]
    }
  ],
  panel: {
    after: 'which-plan-fits',
    title: 'Paying for a journal? Make it your life story.',
    text: `All My Days costs the same as Silver, ${OURS.annual} a year, or ${OURS.monthly} a month, and does a different job: speak or type a few memories, and it drafts a timeline of your life for you to review.`,
    caveat: 'It isn\'t end-to-end encrypted, and it doesn\'t import Day One journals yet.',
    links: [{ label: 'All My Days vs Day One', to: '/compare/day-one' }]
  },
  faqs: [
    { q: 'How much is Day One a month?', a: 'Day One doesn\'t sell monthly plans. Silver is $49.99 a year, about $4.17 a month; Gold is $74.99 a year.' },
    { q: 'What happened to Day One Premium?', a: 'It\'s now called Silver, at $49.99 a year in the US. Gold, above it, adds the AI features.' },
    { q: 'Is Day One encrypted on the free plan?', a: 'Yes. Basic includes end-to-end encryption with Day One Sync.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneSubscribe, SOURCES.dayOneWeb, SOURCES.dayOneBasicDevice, SOURCES.dayOneWindows, SOURCES.dayOneE2ee, SOURCES.appleJournalStore, SOURCES.journeyMembership, SOURCES.journeyAppStore, SOURCES.journeyPlans, SOURCES.diariumHome, SOURCES.ourPricing],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one', 'compare-day-one-vs-journey', 'compare-day-one-vs-apple-journal']
}
