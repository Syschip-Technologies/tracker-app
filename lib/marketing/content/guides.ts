// Guides, in the owner's voice (docs/voice.md). They open with a filled-in example, teach a method that works with
// paper or any app, and offer Life Setup where the reader would otherwise start by hand (owner, 2026-11-29). Built
// for what searchers want, to make one now (owner, 2026-12-03): a short answer with the trial, the example, one-line
// steps, ticked lines and prompt chips, a ticks table, the panel and four short answers.
import { CHECKED } from '../apps'
import { no, partly, yes } from '../cells'
import type { ContentPage } from '../types'

export const lifeTimeline: ContentPage = {
  id: 'guide-life-timeline',
  path: '/guides/life-timeline',
  kind: 'guide',
  label: 'How to make a timeline of your life',
  summary: 'Five steps, an example and prompts, with paper, a spreadsheet or an app.',
  seoTitle: 'How to Make a Timeline of Your Life: 5 Steps, an Example and Prompts',
  description: 'Make a timeline of your life in an afternoon: chapters first, then turning points, memories and photos. Five steps, a filled-in example and prompts for when you\'re stuck.',
  title: 'How to make a timeline of your life.',
  accent: 'Chapters first, then memories.',
  action: 'Make my timeline free',
  answer: [
    'Start with the big chapters of your life, put rough years on them, then add the turning points and a few memories inside each. Work from the outline down, and an afternoon is enough for a first draft.'
  ],
  example: {
    after: 'opening',
    title: 'A timeline of your life, filled in',
    intro: 'Four chapters, each with rough years and a turning point or a memory.',
    steps: [
      { kicker: '1998 – 2016', title: 'Growing up in Leeds', text: 'Turning point: **the offer from Bristol**, opened on the kitchen floor.' },
      { kicker: '2016 – 2019', title: 'University in Bristol', text: 'Memories: **the first flat**, and the night the results came out.' },
      { kicker: '2019 – 2020', title: 'First job, in London', text: 'Turning point: **the drive down to the coast** to see a house.' },
      { kicker: '2020 – now', title: 'Moving to the coast', text: 'Memories: **Pepper comes home**, October 2020, and her first beach.' }
    ]
  },
  sections: [
    {
      id: 'steps',
      title: 'Five steps to your timeline',
      blocks: [
        {
          steps: [
            { title: 'List your chapters', text: 'Homes, schools, jobs, relationships. Most people find eight to fifteen.' },
            { title: 'Add rough years', text: 'Years are enough. Ask family for the ones you\'ve lost.' },
            { title: 'Mark the turning points', text: 'The moments one chapter became the next.' },
            { title: 'Add memories and photos', text: 'Three to five per chapter; your camera roll is already a timeline.' },
            { title: 'Keep it going', text: 'Add a line when something changes.' }
          ]
        }
      ]
    },
    {
      id: 'what-to-include',
      title: 'What to include',
      blocks: [
        {
          ticks: [
            '**Chapters:** homes, schools, jobs, relationships',
            '**Turning points:** moves, offers, the day it changed',
            '**Memories:** small ones count, often most',
            '**Photos:** the best one or two per memory'
          ]
        },
        { p: '**Stuck? Try one of these:**' },
        {
          chips: [
            'Where did you live at 10, 20 and 30?',
            'Your first job',
            'Your closest friend at each school',
            'The first holiday you remember',
            'The year that changed the most',
            'A decision that changed everything',
            'A song that takes you back',
            'Who has been there all along?'
          ]
        }
      ]
    },
    {
      id: 'paper-spreadsheet-or-app',
      title: 'Paper, a spreadsheet or an app?',
      blocks: [
        { p: 'Paper for a first go, a spreadsheet once the dates multiply, an app for photos and years of adding. Whichever you choose, keep a copy somewhere else.' }
      ]
    },
    {
      id: 'school-project',
      title: 'For a school project',
      blocks: [
        { p: 'The same method, smaller: eight to twelve events, each with a year, a sentence and a picture. Ask a parent about the early years, and space the years evenly along the line.' }
      ]
    }
  ],
  table: {
    after: 'paper-spreadsheet-or-app',
    caption: 'Which one suits you',
    columns: ['Paper', 'A spreadsheet', 'An app'],
    rows: [
      { label: 'Quick first draft', cells: [yes('In one sitting'), partly('Set up columns first'), yes()] },
      { label: 'Easy to change', cells: [no(), yes(), yes()] },
      { label: 'Sorted by date', cells: [no(), yes(), yes()] },
      { label: 'Photos on memories', cells: [partly('Stuck-on prints'), no(), yes()] },
      { label: 'Keeps going for years', cells: [partly('As long as the paper'), yes(), yes('Pick one that exports')] }
    ]
  },
  panel: {
    after: 'paper-spreadsheet-or-app',
    title: 'Skip the blank page',
    points: [
      '**Speak or type** a few memories',
      '**Chapters drafted** for you to review',
      '**Photos and a journal** beside them'
    ]
  },
  faqs: [
    { q: 'How long does it take to make a life timeline?', a: 'An afternoon for a first draft of chapters and turning points. The memories arrive over the following weeks, usually when something reminds you.' },
    { q: 'How far back should a life timeline go?', a: 'To your earliest memory, and a little further with help from family: where you were born and where you lived.' },
    { q: 'Why make a timeline of your life?', a: 'To see the shape of your life at a glance: for a memoir, family history, a milestone birthday, or simply to remember.' },
    { q: 'Can I take my timeline out of All My Days?', a: 'Yes, at any time: one ZIP with your data, your journal as Markdown, and your original photos and videos.' }
  ],
  sources: [],
  reviewed: CHECKED,
  related: ['compare-apple-journal', 'compare-day-one', 'compare-day-one-alternatives'],
  closing: { title: 'Start with', accent: 'a few memories.' }
}
