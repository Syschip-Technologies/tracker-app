// All My Days compared with one other app (owner, 2026-11-30 and 2026-12-02: marketing pages, truthful, written to
// convert and to be read at a glance). The opening says what All My Days does and offers the trial; the table puts
// All My Days first in short answers, with rows for what only All My Days does (life chapters drafted for you,
// habit tracking) and none for encryption or export (owner, 2026-12-02). Where it runs and the missing import stay
// in their rows; no end-to-end encryption is answered in the FAQ. "Where All My Days is stronger" shows the product.
// Facts about the other app come from SOURCES (lib/marketing/apps.ts), where a feature its pages don't list reads
// "None listed"; ours come from OURS, which reads the code.
import { CHECKED, OURS, SOURCES } from '../apps'
import { APPS_LIVE } from '../site'
import type { ContentPage } from '../types'

const OUR_ORGANISED = 'Life chapters on one timeline'
const OUR_START = 'A few memories you speak or type'
const OUR_DAILY = 'Journal with mood and tags'
const OUR_CHAPTERS = 'Yes, drafted for you to review'
const OUR_HABITS = 'Yes, with reminders and milestones'
const OUR_PRICE = `${OURS.annual} a year or ${OURS.monthly} a month`

const PRIVACY_ANSWER = 'No. Your archive is private to your account and encrypted in transit, and it\'s never sold, used for ads or used to train AI models. It isn\'t end-to-end encrypted, so it\'s protected by our security rather than a key only you hold.'
const AFTER_TRIAL_ANSWER = `Nothing is charged automatically. Choose Pro (${OURS.annual} a year or ${OURS.monthly} a month) to keep adding; if you don't, nothing is deleted, and everything stays yours to view, search and export.`
const CAPTION = 'Eight things that change the decision'
const DAILY_STRENGTH = 'Then every day adds to it: your journal, mood and the habits you track sit beside that story, in the same place.'

const APPS_ANSWER = APPS_LIVE
  ? 'Yes. All My Days runs on iPhone, Android and in any modern browser, with one account and one Pro subscription.'
  : 'They\'re coming soon. Today All My Days runs in any modern browser, on Windows, Mac, Linux or a Chromebook, and one Pro subscription will cover the apps too.'

export const dayOne: ContentPage = {
  id: 'compare-day-one',
  path: '/compare/day-one',
  kind: 'ours',
  label: 'All My Days vs Day One',
  summary: 'Your whole life as a story, or a journal for writing entries.',
  seoTitle: 'All My Days vs Day One: Life Story or Writing Journal?',
  description: 'Day One is built for writing entries; All My Days turns the memories you have into a timeline of your life. Price, devices, privacy and export, side by side.',
  matchup: ['all-my-days', 'day-one'],
  answer: [
    'Day One is a journal for writing entries. All My Days builds a timeline of your whole life from the memories you already have, with a daily journal and habits beside it.'
  ],
  table: {
    caption: CAPTION,
    columns: ['All My Days', 'Day One'],
    ours: 0,
    rows: [
      { label: 'Organised as', cells: [OUR_ORGANISED, 'Journals of dated entries'] },
      { label: 'You start with', cells: [OUR_START, 'A blank entry or a prompt'] },
      { label: 'Life chapters', cells: [OUR_CHAPTERS, 'None listed'] },
      { label: 'Every day', cells: [OUR_DAILY, 'Entries, prompts and streaks'] },
      { label: 'Habit tracking', cells: [OUR_HABITS, 'Only journaling streaks and reminders'] },
      { label: 'Price (US)', cells: [OUR_PRICE, 'Free plan; Silver $49.99 a year'] },
      { label: 'Devices', cells: [OURS.devices, 'Apple, Android, Windows, web'] },
      { label: 'Imports other journals', cells: ['Not yet', 'Yes: Apple Journal (iPhone, Mac), text, CSV'] }
    ]
  },
  strengths: [
    'Day One begins with a blank entry. All My Days begins with the life you\'ve already lived: speak or type a few memories, and it drafts the chapters of your life on one timeline, for you to review.',
    DAILY_STRENGTH
  ],
  sections: [
    {
      id: 'keep-your-day-one-journal',
      title: 'Already keep a Day One journal?',
      blocks: [
        {
          list: [
            '**Keep it.** Nothing has to move, and Day One exports everything whenever you like.',
            '**Start your story beside it** with a few memories: Day One for long entries, All My Days for the shape of your life.',
            '**Importing Day One journals isn\'t available yet.**'
          ]
        }
      ]
    }
  ],
  invite: { after: 'keep-your-day-one-journal', text: 'Would you use an importer?', subject: 'Day One import', label: 'Tell us' },
  faqs: [
    { q: 'Is All My Days end-to-end encrypted like Day One?', a: `${PRIVACY_ANSWER} Day One encrypts new journals end to end by default.` },
    { q: 'Is there an All My Days app for iPhone or Android?', a: APPS_ANSWER },
    { q: 'What happens after the free trial?', a: AFTER_TRIAL_ANSWER },
    { q: 'Is Day One free?', a: 'Day One\'s Basic plan is free, with one photo per entry and one active Day One app plus the web app. Silver is $49.99 a year. Details in [Is Day One free?](/compare/day-one-pricing)' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneWeb, SOURCES.dayOneCollections, SOURCES.dayOneE2ee, SOURCES.dayOneImport, SOURCES.dayOneImportAppleJournal, SOURCES.dayOneExport, SOURCES.dayOneHome, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one-pricing', 'compare-day-one-alternatives', 'compare-day-one-vs-apple-journal', 'guide-life-timeline'],
  closing: { title: 'Start with', accent: 'the years you remember.' }
}

export const appleJournal: ContentPage = {
  id: 'compare-apple-journal',
  path: '/compare/apple-journal',
  kind: 'ours',
  label: 'All My Days vs Apple Journal',
  summary: 'Keep Apple Journal for today; keep your life story here, in any browser.',
  seoTitle: 'All My Days vs Apple Journal: Use Both, or Go Beyond Apple',
  description: 'Apple Journal is free for quick entries on iPhone, iPad and Mac. All My Days keeps the story of your whole life, in any browser. Side by side, and how to use both.',
  matchup: ['all-my-days', 'apple-journal'],
  answer: [
    'Apple Journal is free for quick entries about your day on iPhone, iPad and Mac. All My Days keeps the story of your whole life, in any browser, with a daily journal and habits beside it.'
  ],
  table: {
    caption: CAPTION,
    columns: ['All My Days', 'Apple Journal'],
    ours: 0,
    rows: [
      { label: 'Organised as', cells: [OUR_ORGANISED, 'Entries in journals, by date'] },
      { label: 'You start with', cells: [OUR_START, 'Suggestions from your day'] },
      { label: 'Life chapters', cells: [OUR_CHAPTERS, 'None listed'] },
      { label: 'Every day', cells: [OUR_DAILY, 'Entries, insights and streaks'] },
      { label: 'Habit tracking', cells: [OUR_HABITS, 'Only journaling streaks and reminders'] },
      { label: 'Price (US)', cells: [OUR_PRICE, 'Free'] },
      { label: 'Devices', cells: [OURS.devices, 'iPhone, iPad and Mac only'] },
      { label: 'Backups', cells: ['Backed up for you', 'Synced, but not in iCloud backups'] }
    ]
  },
  strengths: [
    'Apple Journal stays on iPhone, iPad and Mac. All My Days opens in any modern browser, so your story is there on Windows, Android, a Chromebook or a borrowed laptop.',
    'And it keeps more than today: the chapters, the people and the turning points of your whole life, on one timeline you can search.'
  ],
  sections: [
    {
      id: 'using-both',
      title: 'Keep Apple Journal too',
      blocks: [
        {
          list: [
            '**Apple Journal** for the two-minute entry before bed.',
            '**All My Days** for the chapters, the people and the turning points, on one timeline you can open anywhere.',
            '**They don\'t sync**, and All My Days can\'t import Apple Journal entries yet.'
          ]
        }
      ]
    }
  ],
  faqs: [
    { q: 'Is All My Days free like Apple Journal?', a: `No. After a ${OURS.trialDays}-day free trial with no card, Pro is ${OURS.annual} a year or ${OURS.monthly} a month. If you don't buy, nothing is charged or deleted.` },
    { q: 'Is there an All My Days app for iPhone?', a: APPS_ANSWER },
    { q: 'Is All My Days end-to-end encrypted like Apple Journal?', a: `${PRIVACY_ANSWER} Apple lists Journal among the iCloud data that is end-to-end encrypted.` },
    { q: 'Are Apple Journal entries in my iCloud backup?', a: 'Apple says Journal entries sync to iCloud but aren\'t included in iCloud backups; they\'re only in encrypted backups made on a computer.' }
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
  summary: 'Your whole life as a story, or a journal on every device.',
  seoTitle: 'All My Days vs Journey: Life Story or Everyday Journal?',
  description: 'Journey is a journal for writing on every device. All My Days turns the memories you have into a timeline of your life, with a journal and habits. Side by side.',
  matchup: ['all-my-days', 'journey'],
  answer: [
    'Journey is a journal for writing entries on almost any device. All My Days builds a timeline of your whole life from the memories you already have, with a daily journal and habits beside it.'
  ],
  table: {
    caption: CAPTION,
    columns: ['All My Days', 'Journey'],
    ours: 0,
    rows: [
      { label: 'Organised as', cells: [OUR_ORGANISED, 'Dated entries, in timeline and map views'] },
      { label: 'You start with', cells: [OUR_START, 'A new entry, with an AI companion'] },
      { label: 'Life chapters', cells: [OUR_CHAPTERS, 'None listed'] },
      { label: 'Every day', cells: [OUR_DAILY, 'Entries with a mood tag'] },
      { label: 'Habit tracking', cells: [OUR_HABITS, 'None listed'] },
      { label: 'Price (US)', cells: [OUR_PRICE, 'Free version; Membership about $50 a year'] },
      { label: 'Devices', cells: [OURS.devices, 'All major platforms, Linux and watches'] },
      { label: 'Imports other journals', cells: ['Not yet', 'Yes: Day One; Apple Journal on desktop'] }
    ]
  },
  strengths: [
    'Journey is built for today\'s entry. All My Days starts with the years before it: speak or type a few memories, and it drafts the chapters of your life on one timeline, for you to review.',
    DAILY_STRENGTH
  ],
  sections: [
    {
      id: 'keep-your-journey-journal',
      title: 'Already keep a Journey journal?',
      blocks: [
        {
          list: [
            '**Keep it.** Nothing has to move, and Journey exports to ZIP and PDF at any time.',
            '**Start your story beside it** with a few memories: Journey for entries, All My Days for the shape of your life.',
            '**Importing Journey entries isn\'t available yet.**'
          ]
        }
      ]
    }
  ],
  invite: { after: 'keep-your-journey-journal', text: 'Would you use an importer?', subject: 'Journey import', label: 'Tell us' },
  faqs: [
    { q: 'Is All My Days end-to-end encrypted?', a: `${PRIVACY_ANSWER} Journey offers end-to-end encryption on every plan once you turn it on in Journey Cloud Sync; even then, photos and videos are processed on its servers first, and entry dates stay unencrypted.` },
    { q: 'Is there an All My Days app for iPhone or Android?', a: APPS_ANSWER },
    { q: 'What happens after the free trial?', a: AFTER_TRIAL_ANSWER },
    { q: 'Does All My Days work on Linux?', a: 'Yes, in any modern browser. There\'s no separate desktop app.' }
  ],
  sources: [SOURCES.journeyHome, SOURCES.journeyBasics, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.journeyImportAppleJournal, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one-vs-journey', 'compare-day-one', 'compare-day-one-alternatives', 'guide-life-timeline'],
  closing: { title: 'Start with', accent: 'the years you remember.' }
}
