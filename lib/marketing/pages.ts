// Invariants: the one registry of public content pages. The /compare hub, the [slug] routes, the sitemap and
// llms.txt all read it, and every page id is a PUBLIC_ENTRY_PAGES slug at the same path, so a page that renders is
// also counted, attributed and listed (tests/marketing-pages.test.ts). Adding a page: write it in content/,
// add it here and to PUBLIC_ENTRY_PAGES / PUBLIC_PAGE_VERSIONS in lib/domain/publicFunnel.ts.
import type { PublicPage } from '../domain/publicFunnel'
import { CHECKED } from './apps'
import { lifeTimeline } from './content/guides'
import { dayOneVsAppleJournal, dayOneVsDiarium, dayOneVsJourney } from './content/others'
import { appleJournal, dayOne, journey } from './content/ours'
import { appleJournalAlternatives, dayOneAlternatives, dayOnePricing } from './content/roundups'
import type { ContentPage, Rich } from './types'

export const CONTENT_PAGES: readonly ContentPage[] = [
  dayOne, appleJournal, journey,
  dayOneVsAppleJournal, dayOneVsJourney, dayOneVsDiarium,
  dayOneAlternatives, appleJournalAlternatives, dayOnePricing,
  lifeTimeline
]

const BY_ID = new Map(CONTENT_PAGES.map(page => [page.id, page]))
const BY_PATH = new Map(CONTENT_PAGES.map(page => [page.path, page]))

export const contentPageById = (id: PublicPage) => BY_ID.get(id)

/** The content page for a route under /compare or /guides, or undefined (the route then 404s). */
export const contentPageAt = (section: 'compare' | 'guides', slug: unknown) =>
  typeof slug === 'string' ? BY_PATH.get(`/${section}/${slug}`) : undefined

/**
 * The /compare hub (owner, 2026-11-29; structure with Astra): our three comparisons first, then the questions
 * readers arrive with, each one link to the page that answers it, then every other page by group.
 */
export const HUB = {
  id: 'compare' as const satisfies PublicPage,
  path: '/compare',
  seoTitle: 'Compare Journal Apps: Day One, Apple Journal, Journey and More',
  description: 'All My Days, Day One, Apple Journal, Journey and Diarium side by side: what each is for, price, devices, privacy and export, with sources.',
  kicker: 'Compare',
  title: 'Compare journal apps.',
  accent: 'Find the one that fits.',
  answer: [
    'Most journal apps are built for writing about today. All My Days is built for the story of your whole life: speak or type a few memories, and it drafts the chapters for you to review, with a daily journal and habits beside them. See how it compares, or start from the question you came with.'
  ] as Rich[],
  featured: ['compare-day-one', 'compare-apple-journal', 'compare-journey'] satisfies PublicPage[],
  questions: [
    { q: 'Looking for a Day One alternative?', to: '/compare/day-one-alternatives' },
    { q: 'Moving off Apple devices?', to: '/compare/apple-journal-alternatives' },
    { q: 'What does Day One cost?', to: '/compare/day-one-pricing' },
    { q: 'Day One or Apple Journal?', to: '/compare/day-one-vs-apple-journal' },
    { q: 'Day One or Journey?', to: '/compare/day-one-vs-journey' },
    { q: 'Day One or Diarium?', to: '/compare/day-one-vs-diarium' },
    { q: 'How do I make a timeline of my life?', to: '/guides/life-timeline' }
  ],
  groups: [
    { title: 'Choosing between other apps', pages: ['compare-day-one-vs-apple-journal', 'compare-day-one-vs-journey', 'compare-day-one-vs-diarium'] },
    { title: 'Alternatives and prices', pages: ['compare-day-one-alternatives', 'compare-apple-journal-alternatives', 'compare-day-one-pricing'] },
    { title: 'Guides', pages: ['guide-life-timeline'] }
  ] satisfies { title: string, pages: PublicPage[] }[],
  reviewed: CHECKED,
  closing: { title: 'Start with', accent: 'the years you remember.' }
}

/** Every indexable public URL, for the sitemap and llms.txt. `lastmod` is set where the page carries a date. */
export const INDEXABLE_PAGES: readonly { path: string, title: string, lastmod?: string }[] = [
  { path: '/', title: 'All My Days' },
  { path: '/pricing', title: 'Pricing' },
  { path: HUB.path, title: HUB.title, lastmod: HUB.reviewed },
  ...CONTENT_PAGES.map(page => ({ path: page.path, title: page.label, lastmod: page.reviewed })),
  { path: '/privacy', title: 'Privacy Policy' },
  { path: '/terms', title: 'Terms of Service' }
]
