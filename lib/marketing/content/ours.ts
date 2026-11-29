// All My Days compared with one other app, in the owner's voice (docs/voice.md). Facts about the other app come
// from SOURCES (lib/marketing/apps.ts); ours come from OURS, which reads the code that enforces them.
import { CHECKED, OURS, SOURCES } from '../apps'
import type { ContentPage } from '../types'

const OUR_ENCRYPTION = 'Private to your account and encrypted in transit; not end-to-end encrypted'
const OUR_EXPORT = 'Everything in one ZIP: your data as JSON, your journal as Markdown, and original photos and videos'
const OUR_TIMELINE = 'Yes: your chapters and the memories inside them, on one timeline'
const OUR_RESURFACING = 'Memories and journal days come back on their anniversaries'
const OUR_PRIVACY_PROMISES = 'never sold, never used for ads and never used to train AI models; photos and videos open through temporary links, never public ones'
const AFTER_TRIAL = 'If you don\'t buy, nothing is charged or deleted: your archive stays yours to view, search and export.'

const OUR_PICKS = {
  bigPicture: 'You want the big picture: the move, the job, the relationship, as chapters, with the moments that happened inside them.',
  fromMemory: 'Most of your life isn\'t written down anywhere. Life Setup starts you from a few memories, spoken or typed, and you review every item before it\'s added.',
  oneArchive: 'You\'d rather keep your journal, habits and memories in one archive than in three apps.',
  resurfacing: 'You like the idea of an old memory finding you again, on the day it happened.'
}

const LIFE_SETUP = '[Life Setup](/guides/life-timeline) gets you there quickly: speak or type a few memories, and it drafts a starting timeline you review before anything is added. Then a daily journal keeps today, one page per day, habits sit quietly beside it, and on the anniversary of a memory or a journal day it comes back to you.'

export const dayOne: ContentPage = {
  id: 'compare-day-one',
  path: '/compare/day-one',
  kind: 'ours',
  label: 'All My Days vs Day One',
  summary: 'Day One is the deeper writing journal; All My Days keeps your life as a story.',
  seoTitle: 'All My Days vs Day One: Which Journal App Fits You?',
  description: 'Day One is the deeper writing journal; All My Days keeps your whole life as a story. An honest comparison of price, privacy, apps and export.',
  kicker: 'Compare',
  title: 'All My Days or Day One?',
  accent: 'An honest answer.',
  answer: [
    'Day One is the most complete journaling app you can buy: end-to-end encryption by default, apps for nearly every device you own, and writing tools for every kind of entry. All My Days does a different job. It puts the chapters and memories of your whole life on one timeline, keeps a light daily journal and your habits beside it, and brings old moments back on their anniversaries.',
    'So the answer depends on what you\'re keeping. If you write most days and privacy is your first question, choose Day One. If you want to see your life as a story, including the years you never wrote down, try All My Days.'
  ],
  verdict: {
    title: 'Who should choose which',
    picks: [
      {
        name: 'Choose Day One if',
        points: [
          'You write most days, sometimes several entries a day, and want prompts, templates, tags, audio and integrations such as Strava or Zapier.',
          'End-to-end encryption is non-negotiable. Day One turns it on by default for new journals; we don\'t offer it.',
          'You want a free plan you can keep using: Basic allows one photo per entry and one Day One app at a time, plus the web app.',
          'You need an Apple Watch or Windows app.'
        ]
      },
      { name: 'Choose All My Days if', points: [OUR_PICKS.bigPicture, OUR_PICKS.fromMemory, OUR_PICKS.oneArchive, OUR_PICKS.resurfacing] }
    ]
  },
  table: {
    caption: 'All My Days and Day One at a glance',
    columns: ['All My Days', 'Day One'],
    rows: [
      { label: 'Built for', cells: ['Seeing your life as a story: chapters, memories, a light daily journal and habits', 'Writing: a deep, flexible journal for daily entries'] },
      { label: 'Price (US)', cells: [OURS.price, 'Basic is free. Silver is $49.99 a year; Gold, with AI features, is $74.99 a year. No monthly plan.'] },
      { label: 'Free option', cells: [`${OURS.trial}. ${AFTER_TRIAL}`, 'Basic, free indefinitely: unlimited journals, one photo per entry, one active Day One app plus the web app'] },
      { label: 'Apps', cells: [OURS.platforms, 'iPhone, iPad, Mac, Apple Watch, Android, Windows and the web'] },
      { label: 'Encryption', cells: [OUR_ENCRYPTION, 'End-to-end encrypted by default for new journals; only you hold the key'] },
      { label: 'Life timeline', cells: [OUR_TIMELINE, 'No: entries by date, with calendar, map and media views'] },
      { label: 'Old memories', cells: [OUR_RESURFACING, 'On This Day'] },
      { label: 'Daily journal', cells: ['One page per day: a few lines or a longer entry, photos, mood and energy', 'As many entries a day as you like, across unlimited journals, with prompts and templates'] },
      { label: 'Habits', cells: ['Habit tracking with streaks, history and phone reminders', 'Journaling streaks and reminders, for the writing habit'] },
      { label: 'Photos and video', cells: [`Pro: ${OURS.media} for photos and video; memories, entries and habits are unlimited (the trial has ${OURS.trialMedia})`, 'Basic: one photo per entry. Silver and Gold: unlimited photos and videos, up to 30 per entry'] },
      { label: 'Export', cells: [OUR_EXPORT, 'PDF, JSON with media, plain text or Markdown, and CSV on iPhone and Android'] }
    ]
  },
  figure: { after: 'where-all-my-days-is-different', caption: 'My Story on the web: memories and their photos along the timeline, with the chapter you\'re in now beside them.' },
  sections: [
    {
      id: 'where-day-one-is-better',
      title: 'Where Day One is better',
      blocks: [
        { p: 'Better you hear this from us than find it out in month three.' },
        {
          list: [
            '**End-to-end encryption.** New Day One journals are encrypted on your device before they reach Day One\'s servers, with a key only you hold. Day One says it can\'t read them, and neither could anyone who broke in.',
            '**Every device.** iPhone, iPad, Mac, Apple Watch, Android, Windows and a web app.',
            '**Writing tools.** Daily prompts, templates, tags, location, audio with transcription, drawings, PDF scans, and integrations with Strava, Zapier, IFTTT, email and SMS.',
            '**Room for a lot of writing.** Unlimited journals, and as many entries a day as you like.',
            '**A real free plan.** Basic never expires; you give up photos and sync for it, not time.',
            '**Printed books.** Silver and Gold come with a discount on printed journals.'
          ]
        }
      ]
    },
    {
      id: 'where-all-my-days-is-different',
      title: 'Where All My Days is different',
      blocks: [
        { p: 'A journal fills up from the day you start it. You can backdate an entry, but a list of entries is an awkward place to keep the thirty years before that. A Day One library is wonderful once you have ten years of it; the trouble is everything earlier.' },
        { p: 'All My Days starts with the shape of your life instead. My Story is a timeline of chapters (the move to the coast, the years with Sam) with the memories that happened inside them, each with its photos.' },
        { p: LIFE_SETUP },
        { p: 'Think of it as the difference between a diary and a photo album with captions. Both are worth keeping; they answer different questions.' }
      ]
    },
    {
      id: 'privacy',
      title: 'Privacy, plainly',
      blocks: [
        { p: 'This is the biggest real difference between the two, so here it is without the marketing.' },
        { p: 'Day One\'s new journals are end-to-end encrypted by default. Entries are encrypted on your device and the key stays with you (backed up to iCloud or Google Drive if you choose). Someone who broke into Day One\'s servers would find nothing readable.' },
        { p: `All My Days is private, but not in that way. Your archive is private to your account, encrypted in transit, ${OUR_PRIVACY_PROMISES}. But it isn't end-to-end encrypted, so it is protected by our security rather than by a key only you hold. If that's a dealbreaker, choose Day One. We'd rather lose you than pretend otherwise.` }
      ]
    },
    {
      id: 'price',
      title: 'What each costs',
      blocks: [
        { p: `Day One Silver and All My Days cost the same: ${OURS.annual} a year. Day One adds a free Basic plan and a $74.99 Gold plan with AI features, and doesn't sell monthly plans. All My Days has one plan, Pro, at ${OURS.annual} a year or ${OURS.monthly} a month, after a ${OURS.trialDays}-day free trial with no card. ${AFTER_TRIAL} Prices in your currency are on the [pricing page](/pricing).` },
        { p: 'More on Day One\'s plans in [Is Day One free?](/compare/day-one-pricing)' }
      ]
    },
    {
      id: 'using-both-or-switching',
      title: 'Using both, or switching',
      blocks: [
        { p: 'You don\'t have to choose. Day One is a fine home for daily writing, and All My Days can hold the story above it: the chapters, the people, the turning points. Nothing syncs between them, so you\'d keep each one yourself.' },
        { p: 'Can you bring a Day One journal into All My Days? Not yet. Day One lets you export everything as JSON or PDF whenever you like, so your entries are never stuck. If an importer would make the difference for you, tell us below; we\'re deciding whether to build one.' }
      ]
    }
  ],
  invite: {
    title: 'Want your Day One journal in All My Days?',
    text: 'We can\'t import Day One journals yet. If you would use an importer, email us and we\'ll tell you if we build one.',
    subject: 'Day One import',
    label: 'Email us'
  },
  faqs: [
    { q: 'Is All My Days end-to-end encrypted like Day One?', a: 'No. Your archive is private to your account, encrypted in transit, and never sold or used for ads or AI training, but it isn\'t end-to-end encrypted. Day One encrypts new journals end to end by default.' },
    { q: 'Is Day One free?', a: 'Day One has a free Basic plan with one photo per entry and one active Day One app plus the web app. Silver ($49.99 a year) adds unlimited photos and sync across all your Day One apps; Gold ($74.99) adds AI features. Details in [Is Day One free?](/compare/day-one-pricing)' },
    { q: 'Can I import my Day One entries into All My Days?', a: 'Not yet. Day One exports JSON and PDF at any time, so you can always keep a full copy. If you would use an importer, email us from this page.' },
    { q: 'Which is better for remembering my life, not just my days?', a: 'All My Days. It\'s built around a timeline of your life\'s chapters and memories, starting from what you remember today. Day One is better for writing about your days as they happen.' },
    { q: 'Does All My Days work on Windows?', a: 'Yes, in any modern browser on Windows, Mac, Linux or a Chromebook. There\'s no separate desktop app.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneWeb, SOURCES.dayOneE2ee, SOURCES.dayOneExport, SOURCES.dayOneOnThisDay, SOURCES.dayOneHome, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one-pricing', 'compare-day-one-alternatives', 'compare-day-one-vs-apple-journal', 'compare-journey'],
  closing: { title: 'Your life,', accent: 'as a story.' }
}

export const appleJournal: ContentPage = {
  id: 'compare-apple-journal',
  path: '/compare/apple-journal',
  kind: 'ours',
  label: 'All My Days vs Apple Journal',
  summary: 'Apple Journal is free on Apple devices; All My Days keeps the story above your days, anywhere.',
  seoTitle: 'All My Days vs Apple Journal: Which Should You Use?',
  description: 'Apple Journal is free and private on iPhone, iPad and Mac. All My Days keeps your whole life story, on the web and your phone. An honest comparison.',
  kicker: 'Compare',
  title: 'All My Days or Apple Journal?',
  accent: 'Maybe both.',
  answer: [
    'Apple Journal is free, already on your iPhone, and end-to-end encrypted, so for a quick entry about your day it\'s hard to beat. It also runs only on Apple\'s devices: iPhone, iPad and Mac.',
    'All My Days does a different job. It keeps the chapters and memories of your whole life on one timeline, with a light journal and habits beside them, on the web and your phone. Plenty of people will be happiest with both: Apple Journal for today, All My Days for the story.'
  ],
  verdict: {
    title: 'Who should choose which',
    picks: [
      {
        name: 'Choose Apple Journal if',
        points: [
          'You only use Apple devices and don\'t plan to change.',
          'You want something free, private and already installed.',
          'You like Apple\'s journaling suggestions, prompted by what you\'ve been doing.',
          'You write by hand or sketch with Apple Pencil on iPad.'
        ]
      },
      {
        name: 'Choose All My Days if',
        points: [
          'You want to see your life as chapters and memories, not a feed of entries.',
          'You use Android, Windows or a browser, or might switch phones one day.',
          OUR_PICKS.oneArchive,
          OUR_PICKS.resurfacing
        ]
      }
    ]
  },
  table: {
    caption: 'All My Days and Apple Journal at a glance',
    columns: ['All My Days', 'Apple Journal'],
    rows: [
      { label: 'Built for', cells: ['Remembering a life: chapters, memories, a light daily journal and habits', 'Quick, private entries about your day'] },
      { label: 'Price (US)', cells: [OURS.price, 'Free'] },
      { label: 'Apps', cells: [OURS.platforms, 'iPhone, iPad and Mac only'] },
      { label: 'Encryption', cells: [OUR_ENCRYPTION, 'End-to-end encrypted in iCloud'] },
      { label: 'Life timeline', cells: [OUR_TIMELINE, 'No: entries in one or more journals, browsed by date'] },
      { label: 'Daily writing', cells: ['One page per day with photos, mood and energy', 'Entries with photos, handwriting and sketches, journaling suggestions, multiple journals'] },
      { label: 'Habits', cells: ['Habit tracking with streaks, history and reminders', 'Journaling streaks and insights'] },
      { label: 'Export', cells: [OUR_EXPORT, 'All entries as one ZIP with their photos, locations and media; print or save PDFs'] },
      { label: 'Backups', cells: ['Kept on our servers, with encrypted backups', 'Synced to iCloud, but not included in iCloud backups; only in encrypted backups made on a computer'] }
    ]
  },
  figure: { after: 'what-all-my-days-adds', caption: 'My Story on the web: memories and their photos along the timeline, with the chapter you\'re in now beside them.' },
  sections: [
    {
      id: 'why-apple-journal-is-a-great-default',
      title: 'Why Apple Journal is a great default',
      blocks: [
        { p: 'It\'s free, it\'s already there, and it\'s private: Apple lists Journal among the iCloud data that is end-to-end encrypted, even with standard settings. You can lock it with Face ID, keep several journals, write by hand on iPad, and let suggestions nudge you after you\'ve been somewhere or done something. For a two-minute entry before bed, nothing is quicker.' }
      ]
    },
    {
      id: 'where-it-stops',
      title: 'Where it stops',
      blocks: [
        { p: 'Apple Journal lives where Apple lives. There\'s no Android app, no Windows app and no web version, so a journal you keep for twenty years is tied to the phones you buy for twenty years. You can export everything as a ZIP, but nothing outside Apple\'s devices opens Apple Journal itself.' },
        { p: 'It\'s also a journal in the classic sense: entries, in order. That\'s the right shape for today. It\'s an awkward shape for all the years before you started writing.' }
      ]
    },
    {
      id: 'what-all-my-days-adds',
      title: 'What All My Days adds',
      blocks: [
        { p: 'A timeline of your life, rather than a list of entries. My Story holds your chapters (a home, a job, a relationship) and the memories inside them, with their photos.' },
        { p: LIFE_SETUP },
        { p: 'And it works in any browser, so your archive isn\'t tied to one kind of phone. Export takes everything with you in one ZIP whenever you like.' }
      ]
    },
    {
      id: 'using-both',
      title: 'Using both',
      blocks: [
        { p: 'If you love Apple Journal for quick entries, keep it. Use All My Days for the layer above: the moves, the jobs, the people, the turning points, with photos. The two don\'t sync, so think of them as a diary and an album on the same shelf.' },
        { p: 'Can you move Apple Journal entries into All My Days? Not yet. Apple Journal can export all your entries as a ZIP file, so you can always keep a copy.' }
      ]
    },
    {
      id: 'apple-journal-backups',
      title: 'One thing to know about Apple Journal backups',
      blocks: [
        { p: 'Apple Journal entries sync to iCloud, but Apple says they aren\'t included in iCloud backups; they\'re only in encrypted backups made on a computer. If you rely on iCloud backups alone, check that Journal is turned on under Saved to iCloud in Settings.' }
      ]
    }
  ],
  faqs: [
    { q: 'Is Apple Journal private?', a: 'Yes. Apple lists Journal data as end-to-end encrypted in iCloud with standard settings, and you can lock the app with Face ID, Touch ID or your passcode.' },
    { q: 'Is Apple Journal available on Android or Windows?', a: 'No. Apple offers Journal on iPhone, iPad and Mac only. See [journal apps for Android, Windows and the web](/compare/apple-journal-alternatives).' },
    { q: 'Can I move my Apple Journal entries to All My Days?', a: 'Not yet. Apple Journal can export all your entries as a ZIP file, so you can keep a copy anywhere.' },
    { q: 'Is All My Days free like Apple Journal?', a: `No. There's a ${OURS.trialDays}-day free trial with no card, then one plan, Pro, at ${OURS.annual} a year or ${OURS.monthly} a month. ${AFTER_TRIAL}` }
  ],
  sources: [SOURCES.appleJournalStore, SOURCES.appleJournalProtect, SOURCES.appleJournalExport, SOURCES.appleICloudSecurity, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-apple-journal-alternatives', 'compare-day-one-vs-apple-journal', 'compare-day-one', 'guide-life-timeline'],
  closing: { title: 'Keep the story', accent: 'around your days.' }
}

export const journey: ContentPage = {
  id: 'compare-journey',
  path: '/compare/journey',
  kind: 'ours',
  label: 'All My Days vs Journey',
  summary: 'Journey is the journal for every device; All My Days keeps your life as a story.',
  seoTitle: 'All My Days vs Journey: Which Journal App Fits You?',
  description: 'Journey runs on almost every device, with optional end-to-end encryption; All My Days keeps your life as a story on one timeline. An honest comparison.',
  kicker: 'Compare',
  title: 'All My Days or Journey?',
  accent: 'Two different jobs.',
  answer: [
    'Journey is the journal that runs on almost anything: Android, iPhone, iPad, Mac, Windows, Linux, the web and even smartwatches, with end-to-end encryption you can turn on with any plan, and importers for Day One, Apple Journal and Daylio. Its Membership costs about $50 a year.',
    'All My Days is narrower and more opinionated: a timeline of your life\'s chapters and memories, a light daily journal and habits, on the web and your phone. Choose Journey to write everywhere; choose All My Days to see your life as a story.'
  ],
  verdict: {
    title: 'Who should choose which',
    picks: [
      {
        name: 'Choose Journey if',
        points: [
          'You want one journal on every device you own, Linux and smartwatches included.',
          'End-to-end encryption matters to you; Journey offers it on every plan once you turn it on.',
          'You\'re leaving Day One, Apple Journal or Daylio and want your old entries brought across.',
          'You\'d like to pay once: Journey sells lifetime options as well as subscriptions.'
        ]
      },
      { name: 'Choose All My Days if', points: [OUR_PICKS.bigPicture, OUR_PICKS.fromMemory, OUR_PICKS.oneArchive, OUR_PICKS.resurfacing] }
    ]
  },
  table: {
    caption: 'All My Days and Journey at a glance',
    columns: ['All My Days', 'Journey'],
    rows: [
      { label: 'Built for', cells: ['Remembering a life: chapters, memories, a light daily journal and habits', 'Writing everywhere: a journal for every device'] },
      { label: 'Price (US)', cells: [OURS.price, 'A free version; Membership is $4.17 a month billed annually (about $50 a year), with monthly and lifetime options'] },
      { label: 'Apps', cells: [OURS.platforms, 'Android, iPhone, iPad, Mac, Windows, Linux, web, Wear OS and Apple Watch'] },
      { label: 'Encryption', cells: [OUR_ENCRYPTION, 'Optional end-to-end encryption in Journey Cloud Sync, on every plan; media is processed on its servers before it\'s encrypted'] },
      { label: 'Life timeline', cells: [OUR_TIMELINE, '—'] },
      { label: 'Old memories', cells: [OUR_RESURFACING, 'Throwback, on Membership'] },
      { label: 'Import from other apps', cells: ['Not yet', 'Day One and Daylio; Apple Journal on its Mac, Windows and Linux apps'] },
      { label: 'Export', cells: [OUR_EXPORT, 'ZIP and PDF; Word and ePub on Membership (up to 1,000 entries a month)'] },
      { label: 'Storage', cells: [`Pro: ${OURS.media} for photos and video; memories, entries and habits are unlimited (the trial has ${OURS.trialMedia})`, 'Membership: 10 GB and 5,000 entries on Journey Cloud Sync, up to 20 files per entry'] },
      { label: 'AI', cells: ['Optional: Life Setup drafts memories from what you say or type, and you review each one', 'An AI chat companion, with more chat on Membership'] }
    ]
  },
  figure: { after: 'where-all-my-days-is-different', caption: 'My Story on the web: memories and their photos along the timeline, with the chapter you\'re in now beside them.' },
  sections: [
    {
      id: 'where-journey-is-better',
      title: 'Where Journey is better',
      blocks: [
        {
          list: [
            '**Platforms.** If it has a screen, Journey probably runs on it: Android, iPhone, iPad, Mac, Windows, Linux, the web, Wear OS and Apple Watch.',
            '**End-to-end encryption on every plan,** including the free one, once you turn it on in Journey Cloud Sync.',
            '**Getting your past in.** Journey has import guides for Day One, Apple Journal and Daylio.',
            '**Ways out, too.** Export to ZIP and PDF, and on Membership to Word and ePub.',
            '**Sharing.** Shared journals and web links, plus Zapier and journaling by email.',
            '**Paying once.** Lifetime Membership and per-platform licences, if you dislike subscriptions.'
          ]
        }
      ]
    },
    {
      id: 'where-all-my-days-is-different',
      title: 'Where All My Days is different',
      blocks: [
        { p: 'A journal on every device is like having a notebook in every room. Lovely, but it\'s still a notebook. What most of us are missing isn\'t another page; it\'s the table of contents.' },
        { p: 'All My Days is that table of contents. My Story puts the chapters of your life (a home, a job, a relationship) on one timeline, with the memories that happened inside them.' },
        { p: LIFE_SETUP }
      ]
    },
    {
      id: 'privacy',
      title: 'Privacy, plainly',
      blocks: [
        { p: 'Journey offers end-to-end encryption on every plan, once you turn it on in Journey Cloud Sync with a passphrase. Two limits, in Journey\'s own words: photos, audio and video go to its servers to be processed before they\'re encrypted (the originals are then deleted), and some metadata, such as the date and time of each entry, stays unencrypted.' },
        { p: `All My Days is private to your account, encrypted in transit, ${OUR_PRIVACY_PROMISES}. It isn't end-to-end encrypted. If that matters more to you than the timeline, Journey is the better choice.` }
      ]
    },
    {
      id: 'price',
      title: 'What each costs',
      blocks: [
        { p: `Close to the same for a year. Journey's Membership is $4.17 a month billed annually, about $50, and it also sells monthly and lifetime options and keeps a free version. All My Days is ${OURS.annual} a year or ${OURS.monthly} a month, after a ${OURS.trialDays}-day free trial with no card. ${AFTER_TRIAL} Prices in your currency are on the [pricing page](/pricing).` }
      ]
    },
    {
      id: 'using-both-or-switching',
      title: 'Using both, or switching',
      blocks: [
        { p: 'Journey for writing everywhere, All My Days for the story: the two can sit side by side. Nothing syncs between them.' },
        { p: 'All My Days can\'t import a Journey journal yet. Journey exports to ZIP and PDF, so you can always keep a full copy.' }
      ]
    }
  ],
  faqs: [
    { q: 'Is Journey end-to-end encrypted?', a: 'It can be. Journey offers end-to-end encryption on every plan, including the free one, but you turn it on yourself in Journey Cloud Sync. Photos and other media are processed on its servers before they\'re encrypted, and entry dates stay unencrypted.' },
    { q: 'Is Journey free?', a: 'There\'s a free version with limited access. Membership, about $50 a year, unlocks Journey on every platform, including the web.' },
    { q: 'Can I import my Journey entries into All My Days?', a: 'Not yet. Journey exports to ZIP and PDF at any time, so you can keep a full copy.' },
    { q: 'Does All My Days work on Linux?', a: 'Yes, in any modern browser. There\'s no separate desktop app.' }
  ],
  sources: [SOURCES.journeyHome, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.journeyImportAppleJournal, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one-vs-journey', 'compare-day-one', 'compare-day-one-alternatives', 'guide-life-timeline'],
  closing: { title: 'Your life,', accent: 'as a story.' }
}
