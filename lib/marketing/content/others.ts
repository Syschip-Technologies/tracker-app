// Two other journal apps compared, in the plainer editorial register (docs/voice.md): no first person, All My Days
// only in the separate panel. Every claim comes from SOURCES (lib/marketing/apps.ts) as read on CHECKED; a feature
// one app's pages don't list is left out of the contrast rather than claimed missing.
import { CHECKED, SOURCES } from '../apps'
import type { ContentPage } from '../types'

const DAY_ONE_PRICE = 'Basic is free. Silver is $49.99 a year; Gold, with AI features, is $74.99 a year. No monthly plan.'
const DAY_ONE_APPS = 'iPhone, iPad, Mac, Apple Watch, Android, Windows and the web'
const DAY_ONE_E2EE = 'End-to-end encrypted by default for new journals; the key stays on your devices'
const DAY_ONE_MEDIA = 'Basic: one photo per entry. Silver and Gold: unlimited photos and videos, up to 30 per entry'
const DAY_ONE_EXPORT = 'PDF, JSON with media, plain text or Markdown, and CSV on iPhone and Android'

const PANEL_TEXT = 'Both of these are journals for today. All My Days, which publishes this page, keeps the story around your days: the chapters of your life and the memories inside them on one timeline, with a light daily journal and habits beside them, on the web and your phone. It isn\'t end-to-end encrypted, and it doesn\'t import from other apps yet.'

export const dayOneVsAppleJournal: ContentPage = {
  id: 'compare-day-one-vs-apple-journal',
  path: '/compare/day-one-vs-apple-journal',
  kind: 'others',
  label: 'Day One vs Apple Journal',
  summary: 'Free and Apple-only, or paid and everywhere.',
  seoTitle: 'Day One vs Apple Journal: Price, Privacy and Features',
  description: 'Apple Journal is free and private on iPhone, iPad and Mac. Day One costs $49.99 a year and runs everywhere. Price, privacy, apps and export compared.',
  kicker: 'Compare',
  title: 'Day One or Apple Journal?',
  accent: 'It depends on your devices.',
  answer: [
    'Apple Journal is free, comes with iPhone, iPad and Mac, and is end-to-end encrypted in iCloud. Day One costs $49.99 a year for its Silver plan (a free Basic plan allows one photo per entry), runs on Android, Windows and the web as well as Apple\'s devices, has far more writing tools, and also encrypts new journals end to end by default.',
    'If every device you own is made by Apple and you want quick, private entries, Apple Journal does the job well. If you use anything else, or want templates, tags, integrations and full exports, Day One is worth paying for.'
  ],
  verdict: {
    title: 'Who should choose which',
    picks: [
      {
        name: 'Choose Apple Journal if',
        points: [
          'Every device you own is an iPhone, iPad or Mac, and you expect that to stay true.',
          'You want a journal that costs nothing and is already installed.',
          'You like suggestions drawn from your photos, places and activity.',
          'You write by hand or sketch with Apple Pencil.'
        ]
      },
      {
        name: 'Choose Day One if',
        points: [
          'You use Android, Windows or a browser, or might switch phones one day.',
          'You want templates, tags, daily prompts, audio with transcription and integrations such as Strava, Zapier and IFTTT.',
          'You want to export in several formats: PDF, JSON, Markdown and more.',
          'You\'d like printed books of your journal; Silver and Gold come with a discount.'
        ]
      }
    ]
  },
  table: {
    caption: 'Day One and Apple Journal at a glance',
    columns: ['Day One', 'Apple Journal'],
    rows: [
      { label: 'Price (US)', cells: [DAY_ONE_PRICE, 'Free'] },
      { label: 'Apps', cells: [DAY_ONE_APPS, 'iPhone, iPad and Mac only'] },
      { label: 'Encryption', cells: [DAY_ONE_E2EE, 'End-to-end encrypted in iCloud, even with standard settings'] },
      { label: 'Journals', cells: ['Unlimited journals, on every plan', 'Multiple journals'] },
      { label: 'Photos and video', cells: [DAY_ONE_MEDIA, 'Photos and other media in entries, with handwriting and sketches on iPad'] },
      { label: 'Writing help', cells: ['Daily prompts, templates, tags, reminders and streaks; audio with transcription on Silver', 'Journaling suggestions from your day, with insights and streaks'] },
      { label: 'Looking back', cells: ['On This Day, plus calendar, map and media views', 'Insights and streaks'] },
      { label: 'Integrations', cells: ['Strava, Zapier and IFTTT on Silver', '—'] },
      { label: 'Export', cells: [DAY_ONE_EXPORT, 'All entries as one ZIP with their photos, locations and media; print or save PDFs'] },
      { label: 'Backups', cells: ['Day One Sync; on Basic, one active Day One app plus the web app', 'Synced to iCloud, but not included in iCloud backups'] }
    ],
    note: 'A dash means the app\'s own pages don\'t list it.'
  },
  sections: [
    {
      id: 'is-apple-journal-enough',
      title: 'Is Apple Journal enough?',
      blocks: [
        { p: 'For many people, yes. It\'s free, it\'s private, and it\'s already on the phone. It locks with Face ID, Touch ID or your passcode, keeps several journals, and suggests moments worth writing about after you\'ve been somewhere or taken photos.' },
        { p: 'Its limit is reach. There\'s no Android app, no Windows app and no web version, so the journal goes only where Apple\'s devices go.' }
      ]
    },
    {
      id: 'what-day-one-adds',
      title: 'What does Day One add?',
      blocks: [
        {
          list: [
            '**Every platform:** iPhone, iPad, Mac, Apple Watch, Android, Windows and the web.',
            '**Writing tools:** daily prompts, templates, tags, location, audio with transcription and drawings.',
            '**Integrations:** Strava, Zapier and IFTTT on Silver.',
            '**Exports:** PDF, JSON with media, plain text or Markdown, and CSV on mobile.',
            '**AI features** on Gold ($74.99 a year): Daily Chat, Entry Highlights, Go Deeper and title suggestions.'
          ]
        },
        { p: 'Day One\'s free Basic plan includes unlimited journals, On This Day and encryption, but allows one photo per entry and one active Day One app at a time; the web app doesn\'t count toward that.' }
      ]
    },
    {
      id: 'which-is-more-private',
      title: 'Which is more private?',
      blocks: [
        { p: 'Both are end-to-end encrypted, which is the strongest kind of privacy a journal can offer: entries are encrypted on your device, and the company running the servers can\'t read them.' },
        { p: 'Apple lists Journal among the iCloud data that is end-to-end encrypted with standard settings. Day One encrypts new journals end to end by default and keeps the key on your devices, with an optional backup of the key to iCloud or Google Drive. Lose every device and that backup, and the entries can\'t be recovered, by you or anyone else.' }
      ]
    },
    {
      id: 'switching-phones',
      title: 'What happens if you switch to Android?',
      blocks: [
        { p: 'Apple Journal stays behind. You can export every entry as a ZIP file with its photos and media, but no Apple Journal app exists for Android or Windows to open it. Day One runs on both, which is the main reason people pay for it, and it can import your Apple Journal entries directly on iPhone or Mac before you switch.' },
        { p: 'Planning a move? [Journal apps for Android, Windows and the web](/compare/apple-journal-alternatives) covers the options, including apps that import Apple Journal\'s export.' }
      ]
    }
  ],
  panel: {
    after: 'verdict',
    title: 'Neither is built for the big picture',
    text: PANEL_TEXT,
    links: [
      { label: 'All My Days vs Day One', to: '/compare/day-one' },
      { label: 'All My Days vs Apple Journal', to: '/compare/apple-journal' }
    ]
  },
  faqs: [
    { q: 'Is Day One better than Apple Journal?', a: 'For writing tools, exports and platforms, yes. For price and simplicity on Apple devices, Apple Journal wins: it\'s free and already installed. Both are end-to-end encrypted.' },
    { q: 'Is Apple Journal end-to-end encrypted?', a: 'Yes. Apple lists Journal data as end-to-end encrypted in iCloud with standard settings.' },
    { q: 'Is Day One free?', a: 'It has a free Basic plan with one photo per entry and one active Day One app plus the web app. Silver is $49.99 a year and Gold $74.99. Details in [Is Day One free?](/compare/day-one-pricing)' },
    { q: 'Can I use Apple Journal on Android or Windows?', a: 'No. Apple Journal runs on iPhone, iPad and Mac only. Day One and several other journals run on Android and Windows; see [the alternatives](/compare/apple-journal-alternatives).' },
    { q: 'Are Apple Journal entries in my iCloud backup?', a: 'Apple says Journal entries sync to iCloud but aren\'t included in iCloud backups; they\'re only in encrypted backups made on a computer.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneWeb, SOURCES.dayOneE2ee, SOURCES.dayOneExport, SOURCES.dayOneImportAppleJournal, SOURCES.dayOneHome, SOURCES.appleJournalStore, SOURCES.appleJournalProtect, SOURCES.appleJournalExport, SOURCES.appleICloudSecurity],
  reviewed: CHECKED,
  related: ['compare-apple-journal-alternatives', 'compare-day-one-pricing', 'compare-day-one', 'compare-apple-journal'],
  closing: { title: 'Keep the story', accent: 'around your days.' }
}

export const dayOneVsJourney: ContentPage = {
  id: 'compare-day-one-vs-journey',
  path: '/compare/day-one-vs-journey',
  kind: 'others',
  label: 'Day One vs Journey',
  summary: 'Two encrypted, cross-platform journals at about $50 a year.',
  seoTitle: 'Day One vs Journey: Which Journal App Is Better?',
  description: 'Day One and Journey both offer end-to-end encryption, run on every major platform and cost about $50 a year. How they differ on apps, media, payment options and import.',
  kicker: 'Compare',
  title: 'Day One or Journey?',
  accent: 'Closer than you\'d think.',
  answer: [
    'Day One and Journey are the two cross-platform journals most people end up choosing between. Both offer end-to-end encryption (on by default in Day One, switched on by you in Journey), both run on iPhone, Android, Mac, Windows and the web, and both cost about $50 a year.',
    'Day One is the more polished writing app, with up to 30 photos or videos per entry, templates and audio transcription. Journey reaches further: Linux and Wear OS too, monthly and lifetime payment options, and importers for Day One, Apple Journal and Daylio.'
  ],
  verdict: {
    title: 'Who should choose which',
    picks: [
      {
        name: 'Choose Day One if',
        points: [
          'You want end-to-end encryption on from the start, with nothing to set up.',
          'You want the most complete writing tools: templates, daily prompts, audio with transcription, drawings and PDFs.',
          'You attach a lot of media: Silver allows up to 30 photos or videos per entry.',
          'You\'d like a free plan with unlimited journals, and can live with one photo per entry.',
          'You\'d like printed books of your journal, at a discount on Silver and Gold.'
        ]
      },
      {
        name: 'Choose Journey if',
        points: [
          'You use Linux or a Wear OS watch.',
          'You\'d rather pay monthly, or once: Journey sells monthly, annual and lifetime options. Day One sells annual plans only.',
          'You\'re leaving Day One, Apple Journal or Daylio and want your entries brought across.',
          'You want shared journals or to publish entries as web links.'
        ]
      }
    ]
  },
  table: {
    caption: 'Day One and Journey at a glance',
    columns: ['Day One', 'Journey'],
    rows: [
      { label: 'Price (US)', cells: [DAY_ONE_PRICE, 'A free version; Membership is $4.17 a month billed annually (about $50 a year), with monthly and lifetime options; one-time licences per platform'] },
      { label: 'Apps', cells: [DAY_ONE_APPS, 'Android, iPhone, iPad, Mac, Windows, Linux, web, Wear OS and Apple Watch'] },
      { label: 'Encryption', cells: [DAY_ONE_E2EE, 'Optional end-to-end encryption in Journey Cloud Sync, on every plan; media is processed on its servers before it\'s encrypted, and entry dates stay unencrypted'] },
      { label: 'Media', cells: [DAY_ONE_MEDIA, 'Membership: up to 20 files per entry, 10 GB and 5,000 entries on Journey Cloud Sync'] },
      { label: 'Looking back', cells: ['On This Day, plus calendar, map and media views', 'Throwback, on Membership'] },
      { label: 'AI', cells: ['Gold: Daily Chat, Entry Highlights, Go Deeper, title suggestions and AI images', 'An AI chat companion, with more chat on Membership'] },
      { label: 'Integrations', cells: ['Strava, Zapier and IFTTT on Silver', 'Zapier and journaling by email, on Membership'] },
      { label: 'Import', cells: ['Day One JSON, plain text and CSV; Journey exports on Android; Apple Journal on iPhone and Mac', 'Day One, Day One Classic and Daylio; Apple Journal on its Mac, Windows and Linux apps'] },
      { label: 'Export', cells: [DAY_ONE_EXPORT, 'ZIP and PDF; Word and ePub on Membership (up to 1,000 entries a month)'] }
    ]
  },
  sections: [
    {
      id: 'how-they-differ',
      title: 'How are Day One and Journey different?',
      blocks: [
        { p: 'Think of them as two well-made notebooks from different shops. On paper they match: encrypted, cross-platform, similar prices. The differences show up in use.' },
        {
          list: [
            '**Day One** leans into the writing itself: templates, prompts, audio transcription, drawings, rich media up to 30 items per entry, and a large set of views for looking back (calendar, map, media, On This Day).',
            '**Journey** leans into reach and flexibility: more platforms, more ways to pay, shared journals and publishing, and importers that make it easy to arrive from another app.'
          ]
        }
      ]
    },
    {
      id: 'which-is-more-private',
      title: 'Which is more private?',
      blocks: [
        { p: 'Day One has the stronger default. It encrypts new journals end to end automatically, with the key kept on your devices and optionally backed up to iCloud or Google Drive.' },
        { p: 'Journey offers end-to-end encryption on every plan, including the free one, but you turn it on yourself in Journey Cloud Sync with a passphrase. Journey is open about two limits: photos, audio and video go to its servers to be processed before they\'re encrypted (the originals are then deleted), and some metadata, such as the date and time of each entry, stays unencrypted. Journey also says it shows no ads and doesn\'t sell your data.' }
      ]
    },
    {
      id: 'which-costs-less',
      title: 'Which costs less?',
      blocks: [
        { p: 'For a year of the full app, neither: Day One Silver is $49.99 and Journey\'s Membership is $4.17 a month billed annually, about $50. The difference is flexibility. Journey also sells monthly and lifetime Membership, and one-time licences per platform (the web isn\'t included in those). Day One has no monthly plan, but its free Basic plan is usable for years if you can live with one photo per entry and one Day One app plus the web app.' },
        { p: 'More on Day One\'s plans in [Is Day One free?](/compare/day-one-pricing)' }
      ]
    },
    {
      id: 'moving-between-them',
      title: 'Can you move from Day One to Journey?',
      blocks: [
        { p: 'Yes. Day One exports everything as a JSON archive with media, and Journey has an import guide for Day One (and for Day One Classic). Going the other way, Day One\'s Android app imports a Journey export directly; on other devices, Day One asks you to convert it to its JSON format first.' }
      ]
    }
  ],
  panel: {
    after: 'verdict',
    title: 'Both keep your days. Neither keeps the story.',
    text: PANEL_TEXT,
    links: [
      { label: 'All My Days vs Day One', to: '/compare/day-one' },
      { label: 'All My Days vs Journey', to: '/compare/journey' }
    ]
  },
  faqs: [
    { q: 'Is Journey better than Day One?', a: 'Neither is better outright. Day One has the deeper writing tools and more media per entry; Journey runs on more platforms, offers monthly and lifetime payment and imports from other apps. Both offer end-to-end encryption, but only Day One turns it on by default.' },
    { q: 'Can Journey import Day One entries?', a: 'Yes. Journey has import guides for Day One and Day One Classic, using the JSON archive Day One exports.' },
    { q: 'Does Day One have a monthly plan?', a: 'No. Day One says monthly plans aren\'t offered at this time; Silver and Gold are annual.' },
    { q: 'Which journal app works on Linux?', a: 'Of these two, Journey: it lists a Linux app. Day One works on Linux only through its web app in a browser.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneSubscribe, SOURCES.dayOneE2ee, SOURCES.dayOneWeb, SOURCES.dayOneImport, SOURCES.dayOneImportJourney, SOURCES.dayOneImportAppleJournal, SOURCES.dayOneExport, SOURCES.dayOneHome, SOURCES.journeyHome, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.journeyImportAppleJournal],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one-pricing', 'compare-day-one', 'compare-journey'],
  closing: { title: 'Your life,', accent: 'as a story.' }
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
    'Diarium is the journal for people who dislike subscriptions: Pro is a one-time purchase per platform, there\'s no account, and sync runs through your own cloud storage (OneDrive, Google Drive, iCloud, Dropbox or WebDAV). Day One is a subscription, $49.99 a year for Silver, with its own end-to-end encrypted sync and a web app.',
    'Choose Diarium to own your setup and pay once. Choose Day One for sync that is encrypted end to end without any setup, and for a journal you can open in a browser.'
  ],
  verdict: {
    title: 'Who should choose which',
    picks: [
      {
        name: 'Choose Diarium if',
        points: [
          'You\'d rather pay once than every year.',
          'You don\'t want another account: Diarium needs none.',
          'You want your journal stored in your own cloud storage, or only on your device.',
          'You\'d like your day filled in for you: Diarium Pro can pull in your calendar, weather, Strava, Apple Health, Last.fm and more.',
          'You\'re leaving Day One and want to bring your entries: Diarium imports Day One journals.'
        ]
      },
      {
        name: 'Choose Day One if',
        points: [
          'You want sync that is end-to-end encrypted by default, with nothing to set up.',
          'You need a web app, or an Apple Watch app.',
          'You want templates, daily prompts and audio with transcription.',
          'You\'d like printed books of your journal, at a discount on Silver and Gold.'
        ]
      }
    ]
  },
  table: {
    caption: 'Day One and Diarium at a glance',
    columns: ['Day One', 'Diarium'],
    rows: [
      { label: 'Price (US)', cells: [DAY_ONE_PRICE, 'Free on most platforms; Pro is a one-time purchase per platform. On Windows the app is paid and includes Pro. No subscription.'] },
      { label: 'Account', cells: ['A Day One account for sync and backup', 'None needed'] },
      { label: 'Apps', cells: [DAY_ONE_APPS, 'Windows, Android (including Chromebooks), iPhone, iPad and Mac'] },
      { label: 'Sync', cells: ['Day One Sync, end-to-end encrypted by default', 'Pro: through your own OneDrive, Google Drive, iCloud, Dropbox or WebDAV'] },
      { label: 'Encryption', cells: [DAY_ONE_E2EE, 'Optional end-to-end encryption for cloud sync, offered as a beta by its developer; off by default'] },
      { label: 'Media', cells: [DAY_ONE_MEDIA, 'Photos, videos, audio, PDFs and other files; unlimited attachments on Pro'] },
      { label: 'Looking back', cells: ['On This Day, plus calendar, map and media views', 'An On this day page and notifications'] },
      { label: 'Integrations', cells: ['Strava, Zapier and IFTTT on Silver', 'On Pro: calendar, weather, Strava, Apple Health, Health Connect, Google Timeline, Last.fm, GitHub and more'] },
      { label: 'Import', cells: ['Day One JSON, plain text and CSV; Journey exports on Android; Apple Journal on iPhone and Mac', 'Day One, Journey, Apple Journal, Daylio, Diaro, Evernote and others (Apple Journal on its Apple apps)'] },
      { label: 'Export', cells: [DAY_ONE_EXPORT, 'Plain text, HTML and JSON; PDF and Word on Pro'] }
    ],
    note: 'A dash means the app\'s own pages don\'t list it.'
  },
  sections: [
    {
      id: 'renting-or-owning',
      title: 'Renting or owning: what\'s the real difference?',
      blocks: [
        { p: 'Day One is a service. You pay each year, and in return Day One runs the sync, the encryption, the backups and the web app for you.' },
        { p: 'Diarium is an app you buy. Pay once per platform, and the journal lives on your device or in cloud storage you already have. Nobody else runs a server for it, and nobody else holds an account for you. The trade-off is that you look after that storage yourself.' }
      ]
    },
    {
      id: 'which-is-more-private',
      title: 'Which is more private?',
      blocks: [
        { p: 'They take different routes. Day One encrypts new journals end to end by default, so its servers hold only data they can\'t read. Diarium keeps your journal off servers of its own: there\'s no account, and your entries stay on your device or in cloud storage you already use, behind a password, PIN or biometric lock.' },
        { p: 'Diarium\'s developer offers end-to-end encryption for cloud sync as an opt-in beta, set up when you first connect a cloud service. It\'s off by default, so unless you\'ve set it up, your journal is as private as the cloud account it syncs to. If you want end-to-end encryption on by default, with nothing to set up, choose Day One.' }
      ]
    },
    {
      id: 'which-costs-less',
      title: 'Which costs less?',
      blocks: [
        { p: 'Over a few years, almost certainly Diarium: you pay once for each platform you use. Day One Silver is $49.99 every year, though its free Basic plan (one photo per entry, one active Day One app plus the web app) costs nothing at all.' },
        { p: 'More on Day One\'s plans in [Is Day One free?](/compare/day-one-pricing)' }
      ]
    },
    {
      id: 'windows',
      title: 'Which is better on Windows?',
      blocks: [
        { p: 'Both have Windows apps. Diarium\'s is a single purchase that includes Pro. Day One says its Windows app is free for everyone for a limited time and doesn\'t count toward Basic\'s one-app limit.' }
      ]
    }
  ],
  panel: {
    after: 'verdict',
    title: 'Neither is built for the big picture',
    text: PANEL_TEXT,
    links: [
      { label: 'All My Days vs Day One', to: '/compare/day-one' },
      { label: 'Day One alternatives', to: '/compare/day-one-alternatives' }
    ]
  },
  faqs: [
    { q: 'Is Diarium a subscription?', a: 'No. Diarium Pro is a one-time purchase per platform; on Windows the app is paid upfront and includes Pro.' },
    { q: 'Does Diarium need an account?', a: 'No. Diarium says you can start journaling without creating an account or signing in. Sync, a Pro feature, uses your own cloud storage.' },
    { q: 'Can Diarium import my Day One journal?', a: 'Yes. Diarium lists migration from Day One, Journey, Apple Journal, Daylio, Diaro, Evernote and other apps.' },
    { q: 'Does Diarium have a web app?', a: 'Its pages list Windows, Android (including Chromebooks), iPhone, iPad and Mac, and no web app. Day One has one.' },
    { q: 'Is Day One end-to-end encrypted?', a: 'Yes. Day One encrypts new journals end to end by default, and the key stays on your devices.' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneE2ee, SOURCES.dayOneExport, SOURCES.dayOneHome, SOURCES.dayOneWeb, SOURCES.dayOneWindows, SOURCES.dayOneImportJourney, SOURCES.dayOneImportAppleJournal, SOURCES.diariumHome, SOURCES.diariumWindows, SOURCES.diariumEncryption, SOURCES.diariumAppleJournal],
  reviewed: CHECKED,
  related: ['compare-day-one-alternatives', 'compare-day-one-pricing', 'compare-day-one-vs-journey', 'compare-day-one'],
  closing: { title: 'Your life,', accent: 'as a story.' }
}
