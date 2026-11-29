// Alternatives and pricing pages, in the plainer editorial register (docs/voice.md). They compare other apps only:
// All My Days appears in the one labelled panel, with its gaps stated as plainly as everyone else's (owner,
// 2026-11-29). Facts come from SOURCES (lib/marketing/apps.ts) as read on CHECKED.
import { CHECKED, OURS, SOURCES } from '../apps'
import { PLATFORMS_PHRASE } from '../site'
import type { ContentPage } from '../types'

const OUR_GAPS = 'It isn\'t end-to-end encrypted, and it can\'t import from other apps yet.'
const OUR_TRIAL = `${OURS.price}, after a ${OURS.trialDays}-day free trial with no card; if you don't buy, nothing is charged or deleted.`

export const dayOneAlternatives: ContentPage = {
  id: 'compare-day-one-alternatives',
  path: '/compare/day-one-alternatives',
  kind: 'others',
  label: 'Day One alternatives',
  summary: 'Leaving Day One? The options, and when to stay.',
  seoTitle: 'Day One Alternatives: Journal Apps Compared Honestly',
  description: 'The best Day One alternatives for price, privacy and platforms: Apple Journal, Journey and Diarium, and how to take your journal with you.',
  kicker: 'Alternatives',
  title: 'Day One alternatives',
  accent: 'And when to stay put.',
  answer: [
    'The best Day One alternative depends on why you\'re leaving. For a free journal on Apple devices, Apple Journal. For a cross-platform journal with optional end-to-end encryption, monthly or lifetime payment and a Day One importer, Journey. To pay once and skip accounts, Diarium, which also imports Day One journals.',
    'Leaving over price alone? Check Day One\'s free Basic plan first: it keeps unlimited journals and end-to-end encryption, with one photo per entry and one active Day One app plus the web app.'
  ],
  verdict: {
    title: 'The short version',
    picks: [
      { name: 'Apple Journal', points: ['Free, end-to-end encrypted and already on your iPhone.', 'iPhone, iPad and Mac only, and its pages list no way to import a Day One journal.'] },
      { name: 'Journey', points: ['Runs on nearly everything, Linux included, with optional end-to-end encryption on every plan.', 'Imports Day One journals. Membership is about $50 a year, with monthly and lifetime options.'] },
      { name: 'Diarium', points: ['A one-time purchase per platform, with no account and sync through your own cloud storage.', 'Imports Day One journals. No web app; end-to-end encryption is an opt-in beta.'] }
    ]
  },
  table: {
    caption: 'Day One alternatives at a glance',
    columns: ['Apple Journal', 'Journey', 'Diarium'],
    rows: [
      { label: 'Best for', cells: ['Quick, private entries on Apple devices', 'Writing on every device', 'Paying once, with no account'] },
      { label: 'Price (US)', cells: ['Free', 'Free version; Membership about $50 a year, or monthly, or lifetime', 'Free on most platforms; Pro is a one-time purchase per platform'] },
      { label: 'Apps', cells: ['iPhone, iPad and Mac', 'Android, iPhone, iPad, Mac, Windows, Linux, web and watches', 'Windows, Android, iPhone, iPad and Mac'] },
      { label: 'End-to-end encryption', cells: ['Yes, by default, in iCloud', 'Optional on every plan; you turn it on in Journey Cloud Sync', 'Optional beta for cloud sync, per its developer'] },
      { label: 'Imports Day One', cells: ['—', 'Yes', 'Yes'] }
    ],
    note: 'A dash means the app\'s own pages don\'t list it.'
  },
  sections: [
    {
      id: 'why-are-you-leaving',
      title: 'Why are you leaving Day One?',
      blocks: [
        { p: 'Day One is a very good journal, so the right replacement depends on the reason. Match yours:' },
        {
          list: [
            '**The price.** Day One\'s Basic plan is free for good; Apple Journal is free on Apple devices; Diarium is a one-time purchase. See [Is Day One free?](/compare/day-one-pricing)',
            '**Subscriptions in general.** Diarium sells a one-time Pro licence per platform; Journey sells lifetime Membership.',
            '**Your devices.** Journey runs on Linux and Wear OS as well as everything Day One covers.',
            '**The AI features.** You don\'t have to have them: they\'re on Gold, and Silver ($49.99 a year) has none of them.'
          ]
        }
      ]
    },
    {
      id: 'apple-journal',
      title: 'Apple Journal: free, if you\'re all Apple',
      blocks: [
        { p: 'Apple Journal is free, end-to-end encrypted in iCloud and already on your iPhone, iPad and Mac. It has journaling suggestions drawn from your day, multiple journals, and handwriting with Apple Pencil. It has no Android, Windows or web app, and nothing on its pages describes importing a Day One journal. [Day One vs Apple Journal](/compare/day-one-vs-apple-journal) goes into detail.' }
      ]
    },
    {
      id: 'journey',
      title: 'Journey: the closest match',
      blocks: [
        { p: 'If you like Day One and want the same thing elsewhere, Journey is the nearest equivalent: apps for Android, iPhone, iPad, Mac, Windows, Linux, the web and watches, and import guides for Day One and Day One Classic. It offers end-to-end encryption on every plan, but you turn it on yourself in Journey Cloud Sync, and photos and videos pass through its servers before they\'re encrypted. Membership is $4.17 a month billed annually, about $50 a year, and it also sells monthly and lifetime options. [Day One vs Journey](/compare/day-one-vs-journey) compares the two.' }
      ]
    },
    {
      id: 'diarium',
      title: 'Diarium: pay once',
      blocks: [
        { p: 'Diarium suits people who are tired of subscriptions. Pro is a one-time purchase per platform (on Windows the app is paid and includes Pro), there\'s no account, and sync runs through your own OneDrive, Google Drive, iCloud, Dropbox or WebDAV. Its developer offers end-to-end encryption for that sync as an opt-in beta. It imports Day One journals, and Pro can fill your day in from your calendar, weather, Strava, Apple Health and more. There\'s no web app. [Day One vs Diarium](/compare/day-one-vs-diarium) has the detail.' }
      ]
    },
    {
      id: 'take-your-journal-with-you',
      title: 'How to take your Day One journal with you',
      blocks: [
        {
          steps: [
            { title: 'Export everything', text: 'Day One exports a JSON archive (a ZIP with your photos and media) from every app. For PDF, plain text or CSV, use the iPhone or Android app; the web and Windows apps export JSON only.' },
            { title: 'Keep the archive safe', text: 'Save the ZIP somewhere you\'ll still have in ten years, whatever you choose next. It\'s your copy.' },
            { title: 'Import it', text: 'Journey and Diarium both list a Day One import. Apple Journal doesn\'t.' },
            { title: 'Check before you cancel', text: 'Open a few old entries in the new app, photos included. Day One\'s Basic plan is free, so there\'s no cost in keeping your account until you\'re sure.' }
          ]
        }
      ]
    }
  ],
  panel: {
    after: 'verdict',
    title: 'Want the story, not another journal?',
    text: `All My Days, which publishes this page, isn't a Day One replacement. It keeps a timeline of your life's chapters and memories, with a light daily journal and habits beside it, on ${PLATFORMS_PHRASE}. ${OUR_GAPS} ${OUR_TRIAL}`,
    links: [{ label: 'All My Days vs Day One, in full', to: '/compare/day-one' }]
  },
  faqs: [
    { q: 'What is the best free alternative to Day One?', a: 'On Apple devices, Apple Journal: free and end-to-end encrypted. Elsewhere, Journey has a free version and Diarium is free on most platforms. Day One\'s own Basic plan is free too.' },
    { q: 'Which Day One alternative can import my entries?', a: 'Journey and Diarium both list a Day One import. Export a JSON archive from Day One first.' },
    { q: 'Is there a Day One alternative without a subscription?', a: 'Yes. Diarium Pro is a one-time purchase per platform, Journey sells lifetime Membership, and Apple Journal is free.' },
    { q: 'Which alternative is end-to-end encrypted?', a: 'Apple Journal, by default. Journey offers it on every plan once you turn it on in its cloud sync, and Diarium\'s developer offers it for cloud sync as an opt-in beta. Day One itself encrypts new journals end to end by default.' },
    { q: 'Which Day One alternative works on Linux?', a: 'Journey has a Linux app. Day One works there only through its web app in a browser.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOneWeb, SOURCES.dayOneExport, SOURCES.dayOneImport, SOURCES.appleJournalStore, SOURCES.appleICloudSecurity, SOURCES.journeyHome, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.diariumHome, SOURCES.diariumEncryption, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one', 'compare-day-one-vs-journey', 'compare-day-one-vs-diarium', 'compare-day-one-pricing'],
  closing: { title: 'Your life,', accent: 'as a story.' }
}

export const appleJournalAlternatives: ContentPage = {
  id: 'compare-apple-journal-alternatives',
  path: '/compare/apple-journal-alternatives',
  kind: 'others',
  label: 'Apple Journal for Android and Windows',
  summary: 'There\'s no Apple Journal off Apple devices. What to use instead.',
  seoTitle: 'Apple Journal for Android or Windows? What to Use Instead',
  description: 'There is no Apple Journal app for Android, Windows or the web. The journals that run there, and how to move your Apple Journal entries.',
  kicker: 'Alternatives',
  title: 'Apple Journal on Android or Windows?',
  accent: 'Here\'s what to use instead.',
  answer: [
    'There is no Apple Journal app for Android, Windows or the web: Apple makes Journal for iPhone, iPad and Mac only, and an "Apple Journal APK" is not from Apple. For a journal that works across platforms, Day One and Journey run on Android, Windows and the web, and Diarium runs on Windows and Android without an account.',
    'Leaving an iPhone? Export your entries from Apple Journal first. Day One imports them on iPhone or Mac, Journey on its Mac, Windows or Linux app, and the new journal then syncs to your Android phone.'
  ],
  verdict: {
    title: 'What to use instead',
    picks: [
      { name: 'Day One', points: ['The most complete journal, on Android, Windows, the web and Apple devices, with end-to-end encryption on by default.', 'Imports Apple Journal on iPhone and Mac. Free Basic plan; Silver is $49.99 a year.'] },
      { name: 'Journey', points: ['Runs on nearly everything, with optional end-to-end encryption on every plan.', 'Imports Apple Journal on its Mac, Windows and Linux apps. Membership is about $50 a year.'] },
      { name: 'Diarium', points: ['Windows and Android (and Apple devices), with no account; Pro is a one-time purchase.', 'No web app. Its Apple Journal import runs on its Apple apps, its developer says.'] }
    ]
  },
  table: {
    caption: 'Journal apps that run beyond Apple devices',
    columns: ['Day One', 'Journey', 'Diarium'],
    rows: [
      { label: 'Android', cells: ['Yes', 'Yes', 'Yes, including Chromebooks'] },
      { label: 'Windows', cells: ['Yes', 'Yes', 'Yes'] },
      { label: 'Web', cells: ['Yes', 'Yes', '—'] },
      { label: 'iPhone', cells: ['Yes', 'Yes', 'Yes'] },
      { label: 'Price (US)', cells: ['Basic free; Silver $49.99 a year', 'Free version; Membership about $50 a year', 'Free on most platforms; Pro is a one-time purchase per platform'] },
      { label: 'End-to-end encryption', cells: ['Yes, by default', 'Optional on every plan; you turn it on in Journey Cloud Sync', 'Optional beta for cloud sync, per its developer'] },
      { label: 'Imports Apple Journal', cells: ['On iPhone and Mac', 'On its Mac, Windows and Linux apps', 'On its Apple apps, per its developer (November 2025)'] }
    ],
    note: 'A dash means the app\'s own pages don\'t list it.'
  },
  sections: [
    {
      id: 'is-there-apple-journal-for-android',
      title: 'Is there an Apple Journal app for Android or Windows?',
      blocks: [
        { p: 'No. Apple offers Journal on iPhone, iPad and Mac. There\'s no Android app, no Windows app and no web version, and Apple hasn\'t announced one. If you use more than Apple\'s devices, you need a different journal.' }
      ]
    },
    {
      id: 'apk-warning',
      title: 'What about Apple Journal APKs?',
      blocks: [
        { p: 'Sites offering an "Apple Journal APK" or "Apple Journal for PC" aren\'t Apple, and Apple doesn\'t publish Journal for Android or Windows. A journal is the most personal thing on your phone, and an app from an unknown source can read everything you write in it. Install journal apps only from Google Play, the Microsoft Store or the developer\'s own site.' }
      ]
    },
    {
      id: 'move-your-entries',
      title: 'How to move your Apple Journal entries',
      blocks: [
        { p: 'The import happens on a device your new app supports for it, not always on the Android phone itself. Then the entries sync across.' },
        {
          steps: [
            { title: 'Export from Journal on your iPhone', text: 'Journal can export all your entries at once. Apple saves them as one ZIP file with their photos, locations and media ([Apple\'s guide](https://support.apple.com/en-us/121822)).' },
            { title: 'Save the ZIP somewhere you keep', text: 'iCloud Drive, Google Drive or a computer. It\'s your copy, whatever app you choose next.' },
            { title: 'Import it where your new app allows', text: 'Day One imports Apple Journal on iPhone or Mac ([Day One\'s guide](https://dayoneapp.com/guides/tips-and-tutorials/importing-from-apple-journal/)). Journey imports it on its Mac, Windows or Linux app ([Journey\'s guide](https://support.journey.cloud/en/categories/import-export-publish/articles/import-apple-journal)). Diarium lists Apple Journal among the apps it migrates from; in November 2025 its developer said the import runs on its iPhone and Mac apps, not on Windows or Android.' },
            { title: 'Sync to your Android phone', text: 'Install the same app on Android and sign in to the same account or sync. Your imported entries follow. On Day One\'s free Basic plan, only one Day One app can be active at a time.' },
            { title: 'Keep the ZIP', text: 'Even after a good import, keep the original export. If you ever change apps again, you start from the source.' }
          ]
        }
      ]
    },
    {
      id: 'iphone-and-windows',
      title: 'Using an iPhone and a Windows PC?',
      blocks: [
        { p: 'Apple Journal won\'t open on the PC, so choose a journal that runs on both. Day One and Journey have apps for each, plus a web app; Diarium has both apps but no web version.' }
      ]
    }
  ],
  panel: {
    after: 'verdict',
    title: 'Want your life story in any browser?',
    text: `All My Days, which publishes this page, works in any browser, on Windows and Android included. It isn't a like-for-like replacement for Apple Journal: it keeps a timeline of your life's chapters and memories, with a light daily journal and habits beside it, and plenty of iPhone users keep both. ${OUR_GAPS} ${OUR_TRIAL}`,
    links: [{ label: 'All My Days vs Apple Journal', to: '/compare/apple-journal' }]
  },
  faqs: [
    { q: 'Is Apple Journal available on Android?', a: 'No. Apple makes Journal for iPhone, iPad and Mac only.' },
    { q: 'Can I use Apple Journal on Windows or the web?', a: 'No. There\'s no Windows app and no web version of Apple Journal.' },
    { q: 'Is the Apple Journal APK safe?', a: 'Apple doesn\'t publish Journal for Android, so any Apple Journal APK comes from someone else. Don\'t install it.' },
    { q: 'What\'s the closest thing to Apple Journal on Android?', a: 'Day One, with end-to-end encryption on by default, or Journey, where it\'s an option you turn on. Both run on Android and iPhone, and both import Apple Journal entries: Day One on iPhone or Mac, Journey on a computer.' },
    { q: 'Can I move my Apple Journal entries to Android?', a: 'Yes, in two steps. Export all your entries from Journal on your iPhone, import the ZIP with Day One on iPhone or Mac (or Journey on a computer), then install that app on Android and sync.' }
  ],
  sources: [SOURCES.appleJournalStore, SOURCES.appleJournalExport, SOURCES.appleICloudSecurity, SOURCES.dayOneHome, SOURCES.dayOnePlans, SOURCES.dayOneE2ee, SOURCES.dayOneImportAppleJournal, SOURCES.journeyHome, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportAppleJournal, SOURCES.diariumHome, SOURCES.diariumEncryption, SOURCES.diariumAppleJournal, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-apple-journal', 'compare-day-one-vs-apple-journal', 'compare-day-one-alternatives', 'guide-life-timeline'],
  closing: { title: 'Keep the story', accent: 'anywhere.' }
}

export const dayOnePricing: ContentPage = {
  id: 'compare-day-one-pricing',
  path: '/compare/day-one-pricing',
  kind: 'others',
  label: 'Is Day One free?',
  summary: 'Day One\'s Basic, Silver and Gold plans, and what happened to Premium.',
  seoTitle: 'Is Day One Free? Day One Pricing and Plans Explained',
  description: 'Day One has a free Basic plan with limits. Silver is $49.99 a year and Gold $74.99. What each plan includes, what happened to Premium, and cheaper options.',
  kicker: 'Pricing',
  title: 'Is Day One free?',
  accent: 'Yes, with limits.',
  answer: [
    'Yes. Day One\'s Basic plan is free indefinitely: unlimited journals, end-to-end encryption, templates and On This Day. Its limits are one photo per entry and one active Day One app at a time; the web app doesn\'t count, so a phone plus a browser stays free. For unlimited photos and two or more Day One apps, such as an iPhone and a Mac, you need Silver, $49.99 a year in the US, or Gold, $74.99 a year with AI features. Day One doesn\'t sell monthly plans.',
    'Silver is the plan Day One used to call Premium.'
  ],
  verdict: {
    title: 'Which plan fits',
    picks: [
      { name: 'Stay on Basic if', points: ['You write on one phone, perhaps with the web app on a computer, and rarely add more than one photo.', 'You want encryption and unlimited journals without paying.'] },
      { name: 'Pay for Silver if', points: ['You use two Day One apps, such as an iPhone and a Mac or iPad.', 'You add photos and video freely: up to 30 per entry.', 'You want audio with transcription, drawings, PDFs or integrations such as Strava and Zapier.'] },
      { name: 'Pay for Gold if', points: ['You want Day One\'s AI features: Daily Chat, Entry Highlights, Go Deeper, title suggestions and AI images.'] }
    ]
  },
  table: {
    caption: 'Day One plans compared (US prices)',
    columns: ['Basic', 'Silver', 'Gold'],
    rows: [
      { label: 'Price', cells: ['Free', '$49.99 a year', '$74.99 a year'] },
      { label: 'Journals', cells: ['Unlimited', 'Unlimited', 'Unlimited'] },
      { label: 'Photos and video', cells: ['One photo per entry', 'Unlimited, up to 30 per entry', 'Unlimited, up to 30 per entry'] },
      { label: 'Devices', cells: ['One active Day One app, plus the web app', 'All your Day One apps, in sync', 'All your Day One apps, in sync'] },
      { label: 'End-to-end encryption', cells: ['Yes, with Day One Sync', 'Yes', 'Yes'] },
      { label: 'Prompts, templates, On This Day, reminders, streaks', cells: ['Yes', 'Yes', 'Yes'] },
      { label: 'Audio and transcription', cells: ['—', 'Yes', 'Yes'] },
      { label: 'Drawings and PDFs', cells: ['—', 'Yes', 'Yes'] },
      { label: 'Strava, Zapier and IFTTT', cells: ['—', 'Yes', 'Yes'] },
      { label: 'AI features', cells: ['—', '—', 'Daily Chat, Entry Highlights, Go Deeper, title suggestions, AI images and summaries of several entries'] },
      { label: 'Printed books', cells: ['—', '25% off', '35% off'] }
    ],
    note: 'A dash means the plan doesn\'t include it. Prices are Day One\'s US prices.'
  },
  sections: [
    {
      id: 'is-basic-enough',
      title: 'Is the free plan enough?',
      blocks: [
        { p: 'For a single phone and mostly words, yes. Basic isn\'t a trial: it keeps unlimited journals, daily prompts, templates, reminders, On This Day and end-to-end encryption for as long as you like.' },
        { p: 'Two limits decide it for most people. You can attach one photo per entry, and only one Day One app can be active at a time. The web app doesn\'t count, so a phone plus a browser on your laptop works on Basic; a phone plus the Mac or iPad app needs Silver. Day One\'s Windows app is free for everyone for a limited time and doesn\'t count either.' }
      ]
    },
    {
      id: 'what-happened-to-premium',
      title: 'What happened to Day One Premium?',
      blocks: [
        { p: 'Day One renamed Premium to Silver and added Gold above it. Silver keeps what Premium was known for: unlimited photos and video, sync across all your devices, audio, PDFs and integrations. Gold adds Day One\'s AI features and a bigger discount on printed books. If you search for "Day One Premium price", the answer you want is Silver: $49.99 a year in the US.' }
      ]
    },
    {
      id: 'monthly',
      title: 'Does Day One have a monthly plan?',
      blocks: [
        { p: 'No. Day One says monthly plans aren\'t offered at this time. Silver works out at about $4.17 a month, paid as $49.99 once a year.' }
      ]
    },
    {
      id: 'cheaper-options',
      title: 'Cheaper ways to keep a journal',
      blocks: [
        {
          list: [
            '**Apple Journal** is free and end-to-end encrypted, on iPhone, iPad and Mac only. [Day One vs Apple Journal](/compare/day-one-vs-apple-journal)',
            '**Journey** has a free version, and its Membership costs about the same as Silver, with monthly and lifetime options. [Day One vs Journey](/compare/day-one-vs-journey)',
            '**Diarium** is free on most platforms, with a one-time Pro purchase per platform. [Day One vs Diarium](/compare/day-one-vs-diarium)'
          ]
        },
        { p: 'All of them, and when each makes sense, are in [Day One alternatives](/compare/day-one-alternatives).' }
      ]
    }
  ],
  panel: {
    after: 'cheaper-options',
    title: 'Not after another journal?',
    text: `All My Days, which publishes this page, costs the same as Silver, ${OURS.annual} a year, or ${OURS.monthly} a month, after a ${OURS.trialDays}-day free trial with no card. It does a different job: a timeline of your life's chapters and memories, with a light daily journal and habits beside it. ${OUR_GAPS}`,
    links: [{ label: 'All My Days vs Day One', to: '/compare/day-one' }]
  },
  faqs: [
    { q: 'Is Day One free?', a: 'Yes. The Basic plan is free indefinitely, with unlimited journals and end-to-end encryption, one photo per entry, and one active Day One app plus the web app.' },
    { q: 'How much is Day One a month?', a: 'Day One doesn\'t sell monthly plans. Silver is $49.99 a year, about $4.17 a month; Gold is $74.99 a year.' },
    { q: 'Is Day One Premium worth it?', a: 'Premium is now called Silver. If you use two Day One apps, say an iPhone and a Mac, or add photos often, it\'s what makes Day One a full journal. If you write on one phone, with the web app when you\'re at a computer, Basic may be all you need.' },
    { q: 'Is Day One encrypted on the free plan?', a: 'Yes. Basic includes end-to-end encryption with Day One Sync.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneSubscribe, SOURCES.dayOneWeb, SOURCES.dayOneWindows, SOURCES.dayOneE2ee, SOURCES.appleJournalStore, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.diariumHome, SOURCES.ourPricing],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one', 'compare-day-one-vs-journey', 'compare-day-one-vs-apple-journal'],
  closing: { title: 'Your life,', accent: 'as a story.' }
}
