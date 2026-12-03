// All My Days compared with one other app (owner, 2026-11-30, 2026-12-02 and 2026-12-03: marketing pages, truthful,
// written to convert and to be read at a glance). The opening says what All My Days does and offers the trial; the
// table puts All My Days first and asks what a reader choosing a journal looks for, in short answers: the daily
// journal, a life story, habits, looking back, writing help, photos, devices and price. A row where only one app has
// the feature names that app (`only`). No rows for encryption, export or import (owner): no end-to-end encryption is
// answered in the FAQ. "Where All My Days is stronger" shows the product. Facts about the other app come from SOURCES
// (lib/marketing/apps.ts), where a feature its pages don't list reads "None listed"; ours come from OURS and the
// product (Life Setup, My Story, Habits, Home's resurfacing). The pages launch with the iPhone and Android apps.
import { CHECKED, OURS, SOURCES } from '../apps'
import type { ContentPage } from '../types'

const OUR_DAILY = 'Yes, with mood, tags and photos'
const OUR_STORY = 'Yes, in chapters drafted for you'
const OUR_HABITS = 'Yes, with reminders and milestones'
const OUR_LOOK_BACK = 'Past days, memories and habit milestones'
const OUR_HELP = 'Speak or type; memories drafted for you'
const OUR_MEDIA = 'Yes, in days and memories'
const OUR_PRICE = `${OURS.annual} a year or ${OURS.monthly} a month`

const PRIVACY_ANSWER = 'Only you can see your archive. It\'s encrypted in transit, never sold, used for ads or used to train AI models, and AI features are opt-in. It isn\'t end-to-end encrypted, so it\'s protected by our security rather than a key only you hold.'
const AFTER_TRIAL_ANSWER = `You keep everything, and nothing is charged automatically. Choose Pro (${OURS.annual} a year or ${OURS.monthly} a month) to keep adding; if you don't, your archive stays yours to view, search and export.`
const CAPTION = 'Eight things that change the decision'
const DAILY_STRENGTH = 'Then every day adds to it: your journal, mood and habits sit beside that story in one place, and Home brings back past days, memories and milestones.'
const STORY_AND_HABITS = 'It drafts the chapters of your life from a few memories you speak or type, on one timeline, and tracks your habits with reminders and milestones beside your daily journal. Home brings back past days, memories and milestones.'
const APPS_ANSWER = 'Yes. All My Days runs on iPhone, Android and the web, with one account and one Pro subscription.'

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
      { label: 'Daily journal', cells: [OUR_DAILY, 'Yes, with tags, photos and templates'] },
      { label: 'Life story timeline', cells: [OUR_STORY, 'None listed'], only: 0 },
      { label: 'Habit tracking', cells: [OUR_HABITS, 'Only journaling streaks'], only: 0 },
      { label: 'Looking back', cells: [OUR_LOOK_BACK, 'On This Day'] },
      { label: 'Writing help', cells: [OUR_HELP, 'Prompts, templates; audio on Silver'] },
      { label: 'Photos and videos', cells: [OUR_MEDIA, '1 per entry free; 30 on Silver'] },
      { label: 'Devices', cells: [OURS.devices, 'Apple, Android, Windows, web'] },
      { label: 'Price (US)', cells: [OUR_PRICE, 'Free plan; Silver $49.99 a year'] }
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
    { q: 'What can All My Days do that Day One can\'t?', a: STORY_AND_HABITS },
    { q: 'Is All My Days on iPhone and Android?', a: APPS_ANSWER },
    { q: 'How private is All My Days?', a: `${PRIVACY_ANSWER} Day One encrypts new journals end to end by default.` },
    { q: 'What happens after the free trial?', a: AFTER_TRIAL_ANSWER },
    { q: 'Day One has a free plan. Why pay for All My Days?', a: `Day One\'s free Basic plan allows one photo per entry and one app plus the web, and Silver is $49.99 a year. All My Days Pro is ${OURS.annual} a year, with your life story and habit tracking included, and you can try all of it free for ${OURS.trialDays} days. Details in [Is Day One free?](/compare/day-one-pricing)` }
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
  summary: 'Keep Apple Journal for today; keep your life story here, on any device.',
  seoTitle: 'All My Days vs Apple Journal: Use Both, or Go Beyond Apple',
  description: 'Apple Journal is free for quick entries on iPhone, iPad and Mac. All My Days keeps the story of your whole life on iPhone, Android and the web. Side by side, and how to use both.',
  matchup: ['all-my-days', 'apple-journal'],
  answer: [
    'Apple Journal is free for quick entries about your day on iPhone, iPad and Mac. All My Days keeps the story of your whole life on iPhone, Android and the web, with a daily journal and habits beside it.'
  ],
  table: {
    caption: CAPTION,
    columns: ['All My Days', 'Apple Journal'],
    ours: 0,
    rows: [
      { label: 'Daily journal', cells: [OUR_DAILY, 'Yes, with photos and suggestions'] },
      { label: 'Life story timeline', cells: [OUR_STORY, 'None listed'], only: 0 },
      { label: 'Habit tracking', cells: [OUR_HABITS, 'Only journaling streaks'], only: 0 },
      { label: 'Looking back', cells: [OUR_LOOK_BACK, 'None listed'], only: 0 },
      { label: 'Writing help', cells: [OUR_HELP, 'Suggestions from your day'] },
      { label: 'Photos and videos', cells: [OUR_MEDIA, 'Yes, in entries'] },
      { label: 'Devices', cells: [OURS.devices, 'iPhone, iPad and Mac only'], only: 0 },
      { label: 'Price (US)', cells: [OUR_PRICE, 'Free'] }
    ]
  },
  strengths: [
    'Apple Journal stays on iPhone, iPad and Mac. All My Days runs on iPhone, Android and the web, so your story is there on any phone or computer, a borrowed laptop included.',
    'And it keeps more than today: the chapters, people and turning points of your whole life on one timeline, with your habits beside it and past days brought back on Home.'
  ],
  sections: [
    {
      id: 'using-both',
      title: 'Keep Apple Journal too',
      blocks: [
        {
          list: [
            '**Apple Journal** for the two-minute entry before bed.',
            '**All My Days** for the chapters, the people and the turning points, on one timeline on any device.',
            '**They don\'t sync**, and All My Days can\'t import Apple Journal entries yet.'
          ]
        }
      ]
    }
  ],
  faqs: [
    { q: 'Apple Journal is free. Why use All My Days?', a: `Apple Journal is for today's entry on Apple devices. All My Days keeps the story of your whole life, with chapters drafted for you from a few memories and your habits beside a daily journal, on iPhone, Android and the web. Try it free for ${OURS.trialDays} days with no card; then Pro is ${OURS.annual} a year or ${OURS.monthly} a month.` },
    { q: 'Can I use All My Days on Android or Windows?', a: 'Yes. All My Days runs on iPhone, Android and the web, so your story opens on any phone or computer with one account.' },
    { q: 'Are my entries backed up?', a: 'All My Days backs up your archive for you. Apple says Journal entries sync to iCloud but aren\'t included in iCloud backups; they\'re only in encrypted backups made on a computer.' },
    { q: 'How private is All My Days?', a: `${PRIVACY_ANSWER} Apple lists Journal among the iCloud data that is end-to-end encrypted.` }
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
      { label: 'Daily journal', cells: [OUR_DAILY, 'Yes, with mood tags and photos'] },
      { label: 'Life story timeline', cells: [OUR_STORY, 'None listed'], only: 0 },
      { label: 'Habit tracking', cells: [OUR_HABITS, 'None listed'], only: 0 },
      { label: 'Looking back', cells: [OUR_LOOK_BACK, 'Throwback, on Membership'] },
      { label: 'Writing help', cells: [OUR_HELP, 'Odyssey, an AI companion'] },
      { label: 'Photos and videos', cells: [OUR_MEDIA, 'Up to 20 per entry on Membership'] },
      { label: 'Devices', cells: [OURS.devices, 'All major platforms, Linux and watches'] },
      { label: 'Price (US)', cells: [OUR_PRICE, 'Free version; Membership about $50 a year'] }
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
    { q: 'What does All My Days do that Journey doesn\'t?', a: STORY_AND_HABITS },
    { q: 'Is All My Days on iPhone and Android?', a: APPS_ANSWER },
    { q: 'How private is All My Days?', a: `${PRIVACY_ANSWER} Journey offers end-to-end encryption on every plan once you turn it on in Journey Cloud Sync; even then, photos and videos are processed on its servers first, and entry dates stay unencrypted.` },
    { q: 'What happens after the free trial?', a: AFTER_TRIAL_ANSWER },
    { q: 'Does All My Days work on Linux?', a: 'Yes, in any modern browser, with the same account as your phone.' }
  ],
  sources: [SOURCES.journeyHome, SOURCES.journeyBasics, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.journeyImportAppleJournal, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one-vs-journey', 'compare-day-one', 'compare-day-one-alternatives', 'guide-life-timeline'],
  closing: { title: 'Start with', accent: 'the years you remember.' }
}
