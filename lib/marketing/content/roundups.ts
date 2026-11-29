// Alternatives and pricing pages, in the plainer editorial register (docs/voice.md). All My Days appears as one
// clearly marked option, with its gaps stated as plainly as everyone else's. Facts come from SOURCES
// (lib/marketing/apps.ts) as read on CHECKED.
import { CHECKED, OURS, SOURCES } from '../apps'
import { APPS_LIVE, PLATFORMS_PHRASE } from '../site'
import type { ContentPage } from '../types'

const DISCLOSED = 'All My Days (which publishes this page)'
const OUR_GAPS = 'It isn\'t end-to-end encrypted, and it can\'t import from other apps yet.'
const OUR_MOBILE = APPS_LIVE ? 'Yes' : 'In the browser; app coming soon'

const OUR_OPTION = `A timeline of your life's chapters and memories, with a light daily journal and habits beside it, on ${PLATFORMS_PHRASE}. ${OURS.price}, after a ${OURS.trialDays}-day free trial with no card.`

export const dayOneAlternatives: ContentPage = {
  id: 'compare-day-one-alternatives',
  path: '/compare/day-one-alternatives',
  kind: 'others',
  label: 'Day One alternatives',
  summary: 'Leaving Day One? The options, and when to stay.',
  seoTitle: 'Day One Alternatives: Journal Apps Compared Honestly',
  description: 'The best Day One alternatives for price, privacy and platforms: Apple Journal, Journey, Diarium and All My Days, with how to take your journal with you.',
  kicker: 'Alternatives',
  title: 'Day One alternatives',
  accent: 'And when to stay put.',
  answer: [
    `The best Day One alternative depends on why you're leaving. For a free journal on Apple devices, Apple Journal. For the same encrypted, cross-platform journal with monthly or lifetime payment and a Day One importer, Journey. To pay once and skip accounts, Diarium, which also imports Day One journals. To keep your life as a story rather than a feed of entries, ${DISCLOSED}.`,
    'Leaving over price alone? Check Day One\'s free Basic plan first: it keeps unlimited journals and end-to-end encryption, with one photo per entry and backup from one device.'
  ],
  verdict: {
    title: 'The short version',
    picks: [
      { name: 'Apple Journal', points: ['Free, end-to-end encrypted and already on your iPhone.', 'iPhone, iPad and Mac only, and no import from Day One.'] },
      { name: 'Journey', points: ['End-to-end encrypted on every plan; runs on nearly everything, Linux included.', 'Imports Day One journals. Membership is about $50 a year, with monthly and lifetime options.'] },
      { name: 'Diarium', points: ['A one-time purchase per platform, with no account and sync through your own cloud storage.', 'Imports Day One journals. No web app.'] },
      { name: 'All My Days', points: [`Built for seeing your life as a story, not for daily writing. ${OURS.price}.`, OUR_GAPS] }
    ]
  },
  table: {
    caption: 'Day One alternatives at a glance',
    columns: ['Apple Journal', 'Journey', 'Diarium', 'All My Days'],
    rows: [
      { label: 'Best for', cells: ['Quick, private entries on Apple devices', 'Writing on every device', 'Paying once, with no account', 'Seeing your life as a story'] },
      { label: 'Price (US)', cells: ['Free', 'Free version; Membership about $50 a year, or monthly, or lifetime', 'Free on most platforms; Pro is a one-time purchase per platform', OURS.price] },
      { label: 'Apps', cells: ['iPhone, iPad and Mac', 'Android, iPhone, iPad, Mac, Windows, Linux, web and watches', 'Windows, Android, iPhone, iPad and Mac', OURS.platforms] },
      { label: 'End-to-end encryption', cells: ['Yes, in iCloud', 'Yes, on every plan', '—', 'No'] },
      { label: 'Imports Day One', cells: ['—', 'Yes', 'Yes', 'Not yet'] }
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
            '**The AI features.** You don\'t have to have them: they\'re on Gold, and Silver ($49.99 a year) has none of them.',
            '**You want something different, not another journal.** That\'s the case for All My Days, below.'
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
        { p: 'If you like Day One and want the same thing elsewhere, Journey is the nearest equivalent: end-to-end encryption on every plan, apps for Android, iPhone, iPad, Mac, Windows, Linux, the web and watches, and import guides for Day One and Day One Classic. Membership is $4.17 a month billed annually, about $50 a year, and it also sells monthly and lifetime options. [Day One vs Journey](/compare/day-one-vs-journey) compares the two.' }
      ]
    },
    {
      id: 'diarium',
      title: 'Diarium: pay once',
      blocks: [
        { p: 'Diarium suits people who are tired of subscriptions. Pro is a one-time purchase per platform (on Windows the app is paid and includes Pro), there\'s no account, and sync runs through your own OneDrive, Google Drive, iCloud, Dropbox or WebDAV. It imports Day One journals, and Pro can fill your day in from your calendar, weather, Strava, Apple Health and more. There\'s no web app. [Day One vs Diarium](/compare/day-one-vs-diarium) has the detail.' }
      ]
    },
    {
      id: 'all-my-days',
      title: 'All My Days: for the story, not the feed',
      blocks: [
        { p: `${DISCLOSED} is a different kind of app, so read this with that in mind. ${OUR_OPTION}` },
        { p: `Where Day One and the others keep entries by date, All My Days keeps the shape of a life: chapters such as a move or a job, the memories inside them with their photos, and those memories coming back on their anniversaries. Life Setup drafts a starting timeline from a few memories you speak or type, and you review every item. ${OUR_GAPS} If daily writing is the point, one of the journals above will suit you better.` }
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
            { title: 'Import it', text: 'Journey and Diarium both list a Day One import. Apple Journal and All My Days don\'t import Day One journals.' },
            { title: 'Check before you cancel', text: 'Open a few old entries in the new app, photos included. Day One\'s Basic plan is free, so there\'s no cost in keeping your account until you\'re sure.' }
          ]
        }
      ]
    }
  ],
  panel: {
    after: 'all-my-days',
    title: 'Curious about the story view?',
    text: `Try All My Days free for ${OURS.trialDays} days, no card needed. Start from a few memories and see your life laid out as chapters. If you don't buy, nothing is charged or deleted.`,
    links: [{ label: 'All My Days vs Day One, in full', to: '/compare/day-one' }]
  },
  faqs: [
    { q: 'What is the best free alternative to Day One?', a: 'On Apple devices, Apple Journal: free and end-to-end encrypted. Elsewhere, Journey has a free version and Diarium is free on most platforms. Day One\'s own Basic plan is free too.' },
    { q: 'Which Day One alternative can import my entries?', a: 'Journey and Diarium both list a Day One import. Export a JSON archive from Day One first.' },
    { q: 'Is there a Day One alternative without a subscription?', a: 'Yes. Diarium Pro is a one-time purchase per platform, Journey sells lifetime Membership, and Apple Journal is free.' },
    { q: 'Which alternative is end-to-end encrypted?', a: 'Apple Journal and Journey. Diarium\'s pages don\'t describe end-to-end encryption, and All My Days isn\'t end-to-end encrypted.' },
    { q: 'Which Day One alternative works on Linux?', a: 'Journey has a Linux app. All My Days works in any browser, Linux included.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOneExport, SOURCES.dayOneImport, SOURCES.appleJournalStore, SOURCES.appleICloudSecurity, SOURCES.journeyHome, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyImportExport, SOURCES.diariumHome, SOURCES.ourPricing, SOURCES.ourPrivacy],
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
    `There is no Apple Journal app for Android, Windows or the web: Apple makes Journal for iPhone, iPad and Mac only, and an "Apple Journal APK" is not from Apple. For a journal that works across platforms, Day One and Journey run on Android, Windows and the web; Diarium runs on Windows and Android without an account; and ${DISCLOSED} works in any browser.`,
    'Leaving an iPhone? Apple Journal exports all your entries as one ZIP file, and Journey and Diarium both list an Apple Journal import.'
  ],
  verdict: {
    title: 'What to use instead',
    picks: [
      { name: 'Day One', points: ['The most complete journal, on Android, Windows, the web and Apple devices.', 'End-to-end encrypted by default. Free Basic plan; Silver is $49.99 a year.'] },
      { name: 'Journey', points: ['Runs on nearly everything; end-to-end encrypted on every plan.', 'Imports Apple Journal entries. Membership is about $50 a year.'] },
      { name: 'Diarium', points: ['Windows and Android (and Apple devices), with no account; Pro is a one-time purchase.', 'Imports Apple Journal entries. No web app.'] },
      { name: 'All My Days', points: [`Works in any browser: a timeline of your life with a light journal and habits. ${OURS.price}.`, OUR_GAPS] }
    ]
  },
  table: {
    caption: 'Journal apps that run beyond Apple devices',
    columns: ['Day One', 'Journey', 'Diarium', 'All My Days'],
    rows: [
      { label: 'Android', cells: ['Yes', 'Yes', 'Yes, including Chromebooks', OUR_MOBILE] },
      { label: 'Windows', cells: ['Yes', 'Yes', 'Yes', 'In the browser'] },
      { label: 'Web', cells: ['Yes', 'Yes', '—', 'Yes'] },
      { label: 'iPhone', cells: ['Yes', 'Yes', 'Yes', OUR_MOBILE] },
      { label: 'Price (US)', cells: ['Basic free; Silver $49.99 a year', 'Free version; Membership about $50 a year', 'Free on most platforms; Pro is a one-time purchase per platform', OURS.price] },
      { label: 'End-to-end encryption', cells: ['Yes, by default', 'Yes, on every plan', '—', 'No'] },
      { label: 'Imports Apple Journal', cells: ['—', 'Yes', 'Yes', 'Not yet'] }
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
        {
          steps: [
            { title: 'Export from Journal on your iPhone', text: 'Journal can export all your entries at once. Apple saves them as one ZIP file with their photos, locations and media ([Apple\'s guide](https://support.apple.com/en-us/121822)).' },
            { title: 'Save the ZIP somewhere you keep', text: 'iCloud Drive, Google Drive or a computer. It\'s your copy, whatever app you choose next.' },
            { title: 'Import it', text: 'Journey has an Apple Journal import guide, and Diarium lists Apple Journal among the apps it migrates from. Day One and All My Days don\'t import Apple Journal.' },
            { title: 'Keep the ZIP', text: 'Even after a good import, keep the original export. If you ever change apps again, you start from the source.' }
          ]
        }
      ]
    },
    {
      id: 'iphone-and-windows',
      title: 'Using an iPhone and a Windows PC?',
      blocks: [
        { p: 'Apple Journal won\'t open on the PC, so choose a journal that runs on both. Day One and Journey have apps for each plus a web app; Diarium has both apps with no web version. All My Days runs in the browser on either.' }
      ]
    },
    {
      id: 'all-my-days',
      title: 'All My Days: a different kind of journal',
      blocks: [
        { p: `${DISCLOSED} isn't a like-for-like replacement for Apple Journal. ${OUR_OPTION}` },
        { p: `Apple Journal is a diary: entries in order. All My Days is closer to a photo album with captions, organised by the chapters of your life. ${OUR_GAPS} Plenty of iPhone users keep both: Apple Journal for today, All My Days for the story.` }
      ]
    }
  ],
  panel: {
    after: 'all-my-days',
    title: 'Try the story view in your browser',
    text: `All My Days runs on any computer or phone with a browser. Try it free for ${OURS.trialDays} days, no card needed. If you don't buy, nothing is charged or deleted.`,
    links: [{ label: 'All My Days vs Apple Journal', to: '/compare/apple-journal' }]
  },
  faqs: [
    { q: 'Is Apple Journal available on Android?', a: 'No. Apple makes Journal for iPhone, iPad and Mac only.' },
    { q: 'Can I use Apple Journal on Windows or the web?', a: 'No. There\'s no Windows app and no web version of Apple Journal.' },
    { q: 'Is the Apple Journal APK safe?', a: 'Apple doesn\'t publish Journal for Android, so any Apple Journal APK comes from someone else. Don\'t install it.' },
    { q: 'What\'s the closest thing to Apple Journal on Android?', a: 'Day One and Journey: both end-to-end encrypted, both on Android and iPhone. Journey and Diarium can import your Apple Journal export.' },
    { q: 'Can I move my Apple Journal entries to Android?', a: 'Yes. Export all entries from Journal on your iPhone as a ZIP, then import it into Journey or Diarium on Android.' }
  ],
  sources: [SOURCES.appleJournalStore, SOURCES.appleJournalExport, SOURCES.appleICloudSecurity, SOURCES.dayOneHome, SOURCES.dayOnePlans, SOURCES.dayOneE2ee, SOURCES.dayOneImport, SOURCES.journeyHome, SOURCES.journeyPlans, SOURCES.journeyImportExport, SOURCES.diariumHome, SOURCES.ourPricing, SOURCES.ourPrivacy],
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
    'Yes. Day One\'s Basic plan is free indefinitely: unlimited journals, end-to-end encryption, templates and On This Day, but one photo per entry and backup from only one device. For unlimited photos and sync across your devices you need Silver, $49.99 a year in the US, or Gold, $74.99 a year with AI features. Day One doesn\'t sell monthly plans.',
    'Silver is the plan Day One used to call Premium.'
  ],
  verdict: {
    title: 'Which plan fits',
    picks: [
      { name: 'Stay on Basic if', points: ['You write on one phone and rarely add more than one photo.', 'You want encryption and unlimited journals without paying.'] },
      { name: 'Pay for Silver if', points: ['You use more than one device.', 'You add photos and video freely: up to 30 per entry.', 'You want audio with transcription, drawings, PDFs or integrations such as Strava and Zapier.'] },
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
      { label: 'Devices', cells: ['Backup from one active device', 'Sync across all your devices', 'Sync across all your devices'] },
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
        { p: 'Two limits decide it for most people. You can attach one photo per entry, and backup runs from one active device only, so a journal on your phone and your laptop needs Silver.' }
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
    { q: 'Is Day One free?', a: 'Yes. The Basic plan is free indefinitely, with unlimited journals and end-to-end encryption, one photo per entry and backup from one device.' },
    { q: 'How much is Day One a month?', a: 'Day One doesn\'t sell monthly plans. Silver is $49.99 a year, about $4.17 a month; Gold is $74.99 a year.' },
    { q: 'Is Day One Premium worth it?', a: 'Premium is now called Silver. If you use more than one device or add photos often, it\'s what makes Day One a full journal. If you write on one phone, Basic may be all you need.' },
    { q: 'Is Day One encrypted on the free plan?', a: 'Yes. Basic includes end-to-end encryption with Day One Sync.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneSubscribe, SOURCES.dayOneE2ee, SOURCES.appleJournalStore, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.diariumHome, SOURCES.ourPricing],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one', 'compare-day-one-vs-journey', 'compare-day-one-vs-apple-journal'],
  closing: { title: 'Your life,', accent: 'as a story.' }
}
