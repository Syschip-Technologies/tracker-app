// All My Days compared with one other app (owner, 2026-11-29: marketing pages, truthful, written to convert;
// structure with Astra). The opening says what All My Days does and offers the trial; the table puts All My Days
// first and keeps each material trade-off in its row (no end-to-end encryption, apps coming soon, no import yet).
// Facts about the other app come from SOURCES (lib/marketing/apps.ts); ours come from OURS, which reads the code.
import { CHECKED, OURS, SOURCES } from '../apps'
import { APPS_LIVE } from '../site'
import type { ContentExample, ContentPage } from '../types'

const OUR_ORGANISED = '**Life chapters**, with the memories inside them and their photos, on one timeline'
const OUR_START = '**From what you remember:** speak or type a few memories, and Life Setup drafts your first chapters and memories for you to review'
const OUR_LOOKING_BACK = '**Memories and journal days come back** on their anniversaries'
const OUR_DAILY = '**One page per day**, with photos, mood and energy, and **habit tracking** with streaks and reminders beside it'
const OUR_PRICE = `**${OURS.annual} a year or ${OURS.monthly} a month**, after a ${OURS.trialDays}-day free trial of everything; no card needed`
const OUR_E2EE = '**No.** Private to your account and encrypted in transit; never sold, used for ads or used to train AI models'
const OUR_EXPORT = '**Everything in one ZIP:** your data as JSON, your journal as Markdown, and original photos and videos'
const OUR_STORAGE = `**${OURS.media} on Pro** for photos and video; memories, entries and habits are unlimited (the trial has ${OURS.trialMedia})`
const ourImport = (app: string) => `**Not yet.** Start from what you remember; your ${app} journal can stay where it is`

const PRIVACY_ANSWER = 'No. Your archive is private to your account and encrypted in transit, photos and videos open only through temporary links, and your data is never sold, used for ads or used to train AI models. It isn\'t end-to-end encrypted, so it is protected by our security rather than by a key only you hold.'
const AFTER_TRIAL_ANSWER = `Nothing is charged automatically. Choose Pro (${OURS.annual} a year or ${OURS.monthly} a month) to keep adding; if you don't, nothing is deleted, and everything stays yours to view, search and export.`
const APPS_ANSWER = APPS_LIVE
  ? 'Yes. All My Days runs on iPhone, Android and in any modern browser, with one account and one Pro subscription across them.'
  : 'They\'re coming soon. Today All My Days runs in any modern browser, on Windows, Mac, Linux or a Chromebook, and one Pro subscription will cover the apps too.'

/** One example of the first minutes, the same on every page (Life Setup drafts chapters and memories, with dates where given). */
const FIRST_CHAPTER: ContentExample = {
  after: 'table',
  title: 'How your story starts',
  intro: 'One example, from a sentence to a first chapter.',
  steps: [
    { kicker: 'You say', title: '"We moved to the coast in August 2020. Pepper came home that October."', text: 'Speak or type, as much or as little as you like. A few memories are enough to begin.' },
    { kicker: 'Life Setup drafts', title: 'A chapter, and a memory inside it', text: '**Moving to the coast**, from August 2020, with **Pepper comes home**, October 2020, inside it.' },
    { kicker: 'You decide', title: 'Nothing is added until you say so', text: 'Fix a date, rename a chapter, drop what\'s wrong. Then add photos, and your story has begun.' }
  ]
}

export const dayOne: ContentPage = {
  id: 'compare-day-one',
  path: '/compare/day-one',
  kind: 'ours',
  label: 'All My Days vs Day One',
  summary: 'Your whole life as a story, or a journal for writing entries.',
  seoTitle: 'All My Days vs Day One: Life Story or Writing Journal?',
  description: 'Day One is built for writing entries; All My Days turns the memories you have into a timeline of your life. Features, prices, privacy and export, side by side.',
  kicker: 'Compare',
  title: 'All My Days vs Day One.',
  accent: 'Start with the years you never wrote down.',
  answer: [
    'All My Days turns the memories you already have into a timeline of your life: speak or type a few, review the chapters it drafts, then keep a daily journal and habits beside them. Day One is a journal for writing individual entries, with prompts, templates and as many journals as you like.'
  ],
  table: {
    caption: 'All My Days and Day One, side by side',
    columns: ['All My Days', 'Day One'],
    ours: 0,
    rows: [
      { label: 'How memories are organised', cells: [OUR_ORGANISED, '**Journals of dated entries**, with calendar, map and media views; grouping journals into collections takes Silver or Gold'] },
      { label: 'Getting started', cells: [OUR_START, '**From today:** a blank entry, with daily prompts and templates; older entries can be backdated'] },
      { label: 'Looking back', cells: [OUR_LOOKING_BACK, '**On This Day** shows entries from the same date in past years'] },
      { label: 'Daily journal and habits', cells: [OUR_DAILY, '**As many entries a day as you like**, with streaks for the writing habit; audio, drawings and integrations on Silver'] },
      { label: 'Devices', cells: [OURS.devices, '**iPhone, iPad, Mac, Apple Watch, Android, Windows and the web**'] },
      { label: 'Price (US)', cells: [OUR_PRICE, '**Basic is free**, with one photo per entry and one Day One app plus the web app. Silver is $49.99 a year; Gold, with AI features, $74.99. No monthly plan.'] },
      { label: 'End-to-end encryption', cells: [OUR_E2EE, '**Yes**, on by default for new journals'] },
      { label: 'Bringing a journal across', cells: [ourImport('Day One'), 'Imports Day One JSON, plain text and CSV, Journey exports on Android, and Apple Journal on iPhone and Mac'] },
      { label: 'Export', cells: [OUR_EXPORT, 'PDF, JSON with media, plain text or Markdown, and CSV on iPhone and Android'] }
    ]
  },
  example: FIRST_CHAPTER,
  sections: [
    {
      id: 'keep-your-day-one-journal',
      title: 'Can I keep my Day One journal?',
      blocks: [
        { p: 'Yes, and you don\'t have to move it. All My Days can\'t import Day One journals yet, so start with a few memories and see whether the story suits you; your Day One entries stay exactly where they are. Day One exports everything as JSON or PDF whenever you like.' },
        { p: 'Plenty of people will use both: Day One for long entries, All My Days for the shape around them. The chapters, the people and the turning points, and the years before you started writing.' }
      ]
    },
    {
      id: 'a-story-not-a-feed',
      title: 'Why a story, not a feed of entries?',
      blocks: [
        { p: 'A journal fills up from the day you start it. A Day One library is wonderful once you have ten years of it; the trouble is everything earlier, and a list of dated entries is an awkward place to keep the thirty years before that.' },
        { p: 'All My Days starts with the shape of your life instead: the move to the coast, the years at university, the job that changed everything, each with the memories that happened inside it. Think of it as the difference between a diary and a photo album with captions. And on the anniversary of a memory, it comes back to you.' }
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
    { q: 'Is All My Days end-to-end encrypted like Day One?', a: `${PRIVACY_ANSWER} Day One encrypts new journals end to end by default.` },
    { q: 'Is there an All My Days app for iPhone or Android?', a: APPS_ANSWER },
    { q: 'What happens after the free trial?', a: AFTER_TRIAL_ANSWER },
    { q: 'Is Day One free?', a: 'Day One has a free Basic plan with one photo per entry and one active Day One app plus the web app. Silver ($49.99 a year) adds unlimited photos and sync across all your Day One apps; Gold ($74.99) adds AI features. Details in [Is Day One free?](/compare/day-one-pricing)' }
  ],
  sources: [SOURCES.dayOnePlans, SOURCES.dayOnePricingGuide, SOURCES.dayOneWeb, SOURCES.dayOneCollections, SOURCES.dayOneE2ee, SOURCES.dayOneImport, SOURCES.dayOneImportJourney, SOURCES.dayOneImportAppleJournal, SOURCES.dayOneExport, SOURCES.dayOneOnThisDay, SOURCES.dayOneHome, SOURCES.ourPricing, SOURCES.ourPrivacy],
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
  kicker: 'Compare',
  title: 'All My Days vs Apple Journal.',
  accent: 'Your day there. Your life story here.',
  answer: [
    'Apple Journal is free and built in, for quick, private entries about your day on iPhone, iPad and Mac. All My Days keeps the story around those days: speak or type a few memories, review the chapters it drafts, and see your life on one timeline, with a daily journal and habits beside it, in any browser. Many people will keep both.'
  ],
  table: {
    caption: 'All My Days and Apple Journal, side by side',
    columns: ['All My Days', 'Apple Journal'],
    ours: 0,
    rows: [
      { label: 'How memories are organised', cells: [OUR_ORGANISED, '**Entries** in one or more journals, browsed by date'] },
      { label: 'Getting started', cells: [OUR_START, '**From today:** suggestions based on your photos, places and activity'] },
      { label: 'Looking back', cells: [OUR_LOOKING_BACK, '**Insights and streaks**'] },
      { label: 'Daily journal and habits', cells: [OUR_DAILY, '**Entries with photos**, handwriting and sketches, and journaling streaks'] },
      { label: 'Devices', cells: [OURS.devices, '**iPhone, iPad and Mac only**'] },
      { label: 'Price (US)', cells: [OUR_PRICE, '**Free**'] },
      { label: 'End-to-end encryption', cells: [OUR_E2EE, '**Yes**, in iCloud, even with standard settings'] },
      { label: 'Backups', cells: ['**Kept for you** on our servers, with encrypted backups', '**Synced to iCloud, but not in iCloud backups**; only in encrypted backups made on a computer'] },
      { label: 'Export', cells: [OUR_EXPORT, '**One ZIP** of all entries with their photos, locations and media; print or save PDFs'] }
    ]
  },
  example: FIRST_CHAPTER,
  sections: [
    {
      id: 'using-both',
      title: 'How to use both',
      blocks: [
        { p: 'Keep Apple Journal for the two-minute entry before bed. Use All My Days for the layer above it.' },
        {
          list: [
            '**In Apple Journal:** today\'s thoughts, handwriting on iPad, and suggestions drawn from your day.',
            '**In All My Days:** the moves, the jobs, the people and the turning points, as chapters with the memories inside them, plus a page per day and your habits if you want them.',
            '**Looking back:** your memories come back on their anniversaries, so the old chapters don\'t stay buried.'
          ]
        },
        { p: 'The two don\'t sync, and All My Days can\'t import Apple Journal entries yet. Journal exports all your entries as a ZIP whenever you like, so you always have a copy.' }
      ]
    },
    {
      id: 'beyond-apple',
      title: 'If you might leave Apple one day',
      blocks: [
        { p: 'Apple Journal runs only on iPhone, iPad and Mac, so a journal you keep for twenty years is tied to the phones you buy for twenty years. All My Days runs in any modern browser, on Windows, Linux and Chromebooks too, and exports everything in one ZIP. More options in [journal apps for Android, Windows and the web](/compare/apple-journal-alternatives).' }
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
    { q: 'Is All My Days free like Apple Journal?', a: `No. After a ${OURS.trialDays}-day free trial with no card, Pro is ${OURS.annual} a year or ${OURS.monthly} a month. If you don't buy, nothing is charged or deleted.` },
    { q: 'Is there an All My Days app for iPhone?', a: APPS_ANSWER },
    { q: 'Is All My Days end-to-end encrypted like Apple Journal?', a: `${PRIVACY_ANSWER} Apple lists Journal among the iCloud data that is end-to-end encrypted.` },
    { q: 'Is Apple Journal available on Android or Windows?', a: 'No. Apple offers Journal on iPhone, iPad and Mac only. See [journal apps for Android, Windows and the web](/compare/apple-journal-alternatives).' }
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
  kicker: 'Compare',
  title: 'All My Days vs Journey.',
  accent: 'The whole story, not just today\'s entry.',
  answer: [
    'All My Days is for the story of your whole life: speak or type a few memories, review the chapters it drafts, then keep a daily journal and habits beside them, in any browser. Journey is a journal for writing entries on almost any device, Linux and watches included.'
  ],
  table: {
    caption: 'All My Days and Journey, side by side',
    columns: ['All My Days', 'Journey'],
    ours: 0,
    rows: [
      { label: 'How memories are organised', cells: [OUR_ORGANISED, '**Dated entries**, in timeline, calendar, map and photo views'] },
      { label: 'Devices', cells: [OURS.devices, '**Android, iPhone, iPad, Mac, Windows, Linux, web, Wear OS and Apple Watch**'] },
      { label: 'Bringing a journal across', cells: [ourImport('Journey'), 'Imports Day One and Daylio; Apple Journal on its Mac, Windows and Linux apps'] },
      { label: 'Getting started', cells: [OUR_START, '**From today:** a new entry, with an AI chat companion built in'] },
      { label: 'Looking back', cells: [OUR_LOOKING_BACK, '**Throwback** to past entries, on Membership'] },
      { label: 'Daily journal and habits', cells: [OUR_DAILY, '**Entries** with photos, video, audio and a mood tag'] },
      { label: 'Price (US)', cells: [OUR_PRICE, '**A free version**; Membership is about $50 a year, with monthly and lifetime options'] },
      { label: 'Storage', cells: [OUR_STORAGE, '**Membership: 10 GB** and 5,000 entries on Journey Cloud Sync'] },
      { label: 'End-to-end encryption', cells: [OUR_E2EE, '**Optional**, on every plan, once you turn it on in Journey Cloud Sync; media is processed on its servers first and entry dates stay unencrypted'] },
      { label: 'Export', cells: [OUR_EXPORT, '**ZIP and PDF**; Word and ePub on Membership'] }
    ]
  },
  example: FIRST_CHAPTER,
  sections: [
    {
      id: 'keep-your-journey-journal',
      title: 'Can I keep my Journey journal?',
      blocks: [
        { p: 'Yes. All My Days can\'t import Journey entries yet, so keep writing there if you like and start your story here with a few memories. Journey exports to ZIP and PDF at any time, so you always have a full copy.' }
      ]
    },
    {
      id: 'a-story-not-a-feed',
      title: 'Why a story, not more entries?',
      blocks: [
        { p: 'A journal on every device is like a notebook in every room. Lovely, but it\'s still a notebook. What most of us are missing isn\'t another page; it\'s the table of contents.' },
        { p: 'All My Days is that table of contents. My Story puts the chapters of your life (a home, a job, a relationship) on one timeline, with the memories that happened inside them, and brings them back on their anniversaries.' }
      ]
    }
  ],
  faqs: [
    { q: 'Is All My Days end-to-end encrypted?', a: `${PRIVACY_ANSWER} Journey offers end-to-end encryption on every plan once you turn it on in Journey Cloud Sync.` },
    { q: 'Is there an All My Days app for iPhone or Android?', a: APPS_ANSWER },
    { q: 'What happens after the free trial?', a: AFTER_TRIAL_ANSWER },
    { q: 'Does All My Days work on Linux?', a: 'Yes, in any modern browser. There\'s no separate desktop app.' }
  ],
  sources: [SOURCES.journeyHome, SOURCES.journeyBasics, SOURCES.journeyMembership, SOURCES.journeyPlans, SOURCES.journeyEncryption, SOURCES.journeyImportExport, SOURCES.journeyImportAppleJournal, SOURCES.ourPricing, SOURCES.ourPrivacy],
  reviewed: CHECKED,
  related: ['compare-day-one-vs-journey', 'compare-day-one', 'compare-day-one-alternatives', 'guide-life-timeline'],
  closing: { title: 'Start with', accent: 'the years you remember.' }
}
