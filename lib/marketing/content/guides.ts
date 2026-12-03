// Guides, in the owner's voice (docs/voice.md). They open with a filled-in example, teach a method that works with
// paper or any app, and offer Life Setup where the reader would otherwise start by hand (owner, 2026-11-29).
import { CHECKED, OURS } from '../apps'
import { no, say, yes } from '../cells'
import type { ContentPage } from '../types'

export const lifeTimeline: ContentPage = {
  id: 'guide-life-timeline',
  path: '/guides/life-timeline',
  kind: 'guide',
  label: 'How to make a timeline of your life',
  summary: 'Seven steps and twelve prompts, with paper, a spreadsheet or an app.',
  seoTitle: 'How to Make a Timeline of Your Life: 7 Steps and 12 Prompts',
  description: 'A simple way to make a timeline of your life: chapters first, then turning points, then memories and photos. Seven steps, twelve prompts and what to use.',
  title: 'How to make a timeline of your life.',
  accent: 'Chapters first, then memories.',
  answer: [
    'To make a timeline of your life, start with the big chapters (where you lived, school, work, relationships), put them in order with rough years, then add the turning points between them and the memories inside each one. Don\'t start at birth and go forwards year by year; most people stall somewhere around primary school. Work from the outline down, and an afternoon is enough for a first draft.',
    'Paper works for a first go, a spreadsheet is easier to edit, and an app built for it lets you add photos and keep going for years.'
  ],
  table: {
    after: 'paper-spreadsheet-or-app',
    caption: 'Paper, a spreadsheet or an app',
    columns: ['Paper', 'A spreadsheet', 'An app'],
    rows: [
      { label: 'Good for', cells: [say('A first draft', 'In one sitting'), say('Sorting by date', 'Editing as you go'), say('Photos and detail', 'Keeping it going')] },
      { label: 'Photos', cells: [say('Stuck-on prints', 'If you have them'), say('Links, at best'), say('Attached', 'To each memory')] },
      { label: 'Changing it later', cells: [no('Hard to rearrange'), yes(), yes()] },
      { label: 'How long it lasts', cells: [say('As long as the paper'), say('As long as the file'), say('As long as the app', 'Choose one that exports')] }
    ]
  },
  example: {
    after: 'opening',
    title: 'A timeline of your life, filled in',
    intro: 'One example, chapters first. Each has rough years, a turning point or a memory or two, and a photo where there is one.',
    steps: [
      { kicker: '1998 – 2016', title: 'Growing up in Leeds', text: 'Turning point: **the offer from Bristol**, opened on the kitchen floor.' },
      { kicker: '2016 – 2019', title: 'University in Bristol', text: 'Memories: **the first flat**, and the night the results came out.' },
      { kicker: '2019 – 2020', title: 'First job, in London', text: 'Turning point: **the drive down to the coast** to see a house.' },
      { kicker: '2020 – now', title: 'Moving to the coast', text: 'Memories: **Pepper comes home**, October 2020, and her first beach.' }
    ]
  },
  figure: { after: 'all-my-days', caption: 'My Story on the web: memories and their photos along the timeline, with the chapter you\'re in now beside them.' },
  sections: [
    {
      id: 'steps',
      title: 'Seven steps to a timeline of your life',
      blocks: [
        { p: 'Think of it as writing a book backwards: the table of contents first, then the chapters, then the pages. An average life is about 4,000 weeks. You don\'t need all of them, just the ones that held it together.' },
        { p: 'If you only do one thing today, answer this for every place you\'ve lived: **Where was it? Roughly when? What do you remember?**' },
        {
          steps: [
            { title: 'List your chapters', text: 'Write down the big blocks of your life: each home, each school, each job, each long relationship. A chapter is anything with a beginning and an end. Most people find between eight and fifteen.' },
            { title: 'Put rough dates on them', text: 'Years are enough. If you can\'t place one, anchor it to something you can: a school year, a house move, a World Cup.' },
            { title: 'Mark the turning points', text: 'The moments where one chapter became the next: the offer letter, the phone call, the day the van came. These are the dates that hold the whole timeline together.' },
            { title: 'Fill each chapter with memories', text: 'Now go inside each chapter and add three to five memories. Small ones count, often most: the smell of the first flat, the drive home after the interview.' },
            { title: 'Add photos', text: 'Your phone\'s photo library is already a timeline, just one with no captions. Search it by year and place, and attach the best photo or two to each memory.' },
            { title: 'Ask someone who was there', text: 'Parents, brothers and sisters, and old friends remember different things, and often the dates you\'ve lost. One phone call can fill a whole chapter.' },
            { title: 'Keep it going', text: 'A timeline isn\'t finished when it reaches today. Add a line when something changes, and look back now and then. You\'ll be surprised what you had already forgotten.' }
          ]
        }
      ]
    },
    {
      id: 'prompts',
      title: 'Twelve prompts for when you\'re stuck',
      blocks: [
        {
          list: [
            'Where did you live at 5, 10, 15, 20 and 30?',
            'What was your first job, and how did you get it?',
            'Who was your closest friend at each school?',
            'What\'s the first holiday you remember?',
            'When did you first live away from home?',
            'Which year changed the most for you, and why?',
            'What did you spend your first real pay cheque on?',
            'Which song takes you straight back to one particular year?',
            'Where were you when you heard news you\'ll never forget?',
            'What\'s a decision that changed everything after it?',
            'What did an ordinary Saturday look like ten years ago?',
            'Who has been there in every chapter so far?'
          ]
        }
      ]
    },
    {
      id: 'paper-spreadsheet-or-app',
      title: 'Paper, a spreadsheet or an app?',
      blocks: [
        { p: 'Start on paper if a blank screen puts you off; a long strip and a pencil are hard to get wrong. Move to a spreadsheet when the dates start to multiply: one row per chapter or memory, with columns for the start year, the end year and a line of description, then sort by date. Choose an app once you want photos on each memory and a timeline you\'ll keep adding to for years. Whichever you choose, keep a copy somewhere else.' }
      ]
    },
    {
      id: 'all-my-days',
      title: 'Doing it in All My Days',
      blocks: [
        { p: 'This is the job All My Days is built for, so here\'s how the method maps onto it.' },
        {
          list: [
            '**My Story is the timeline:** your chapters in order, with the memories inside them and their photos.',
            '**Life Setup gives you a head start on the first steps.** Speak or type a few memories, and it drafts chapters and memories, with dates where you gave them. You review every item before anything is added.',
            '**Keeping it going is built in.** A daily journal holds today, one page per day, and on the anniversary of a memory it comes back to you.',
            '**You can always take it with you:** one ZIP with your data, your journal as Markdown, and your original photos and videos.'
          ]
        },
        { p: `Try it free for ${OURS.trialDays} days on the web, no card needed; then it's ${OURS.annual} a year or ${OURS.monthly} a month. If you don't buy, everything stays yours to view, search and export.` }
      ]
    },
    {
      id: 'school-project',
      title: 'Making a life timeline for school',
      blocks: [
        { p: 'For a school project, use the same method at a smaller size: eight to twelve events, each with a year, one sentence and a picture. Ask a parent about the early years (nobody remembers being two). Draw the line first and space the years evenly, so that busy years and quiet ones show up as they really were. A long strip of paper or one slide per event both work well.' }
      ]
    }
  ],
  panel: {
    after: 'steps',
    title: 'Skip the blank page',
    text: 'Tell Life Setup a few memories, spoken or typed, and All My Days drafts your first chapters and memories, with dates where you gave them. You review every item before anything is added, then add photos and keep going.'
  },
  faqs: [
    { q: 'What should I include in a timeline of my life?', a: 'Your chapters (homes, schools, jobs, relationships), the turning points between them, and a few memories inside each, with photos where you have them.' },
    { q: 'How far back should a life timeline go?', a: 'To your earliest memory, and a little further with help from family. For the years before you remember, a few facts are enough: where you were born and where you lived.' },
    { q: 'How long does it take to make a life timeline?', a: 'An afternoon for a first draft of chapters and turning points. The memories arrive over the following weeks, usually when something reminds you.' },
    { q: 'What is the best way to make a timeline of my life?', a: 'Start with chapters rather than dates, use something you can edit easily, attach photos, and keep adding to it.' },
    { q: 'Why make a timeline of your life?', a: 'It shows the shape of your life at a glance, which a diary never quite does. People make them for memoirs, family history and milestone birthdays, or simply to remember. Seeing the years laid out tends to bring back memories you didn\'t know you\'d kept.' }
  ],
  sources: [],
  reviewed: CHECKED,
  related: ['compare-apple-journal', 'compare-day-one', 'compare-day-one-alternatives'],
  closing: { title: 'Start with', accent: 'a few memories.' }
}
