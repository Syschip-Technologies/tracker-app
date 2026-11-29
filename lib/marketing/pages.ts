// Invariants: the one registry of public content pages. The /compare hub, the [slug] routes, the sitemap and
// llms.txt all read it, and every page id is a PUBLIC_ENTRY_PAGES slug at the same path, so a page that renders is
// also counted, attributed and listed (tests/marketing-pages.test.ts). Adding a page: write it in content/,
// add it here and to PUBLIC_ENTRY_PAGES / PUBLIC_PAGE_VERSIONS in lib/domain/publicFunnel.ts.
import type { PublicPage } from '../domain/publicFunnel'
import { CHECKED } from './apps'
import { APPS_LIVE } from './site'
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

/** The /compare hub. Its quick answers send each reader to the right app, ours or not (owner, 2026-11-29). */
export const HUB = {
  id: 'compare' as const satisfies PublicPage,
  path: '/compare',
  seoTitle: 'Compare Journal Apps: Day One, Apple Journal, Journey and More',
  description: 'Honest comparisons of journal apps: All My Days, Day One, Apple Journal, Journey and Diarium. Price, privacy, platforms and export, with sources.',
  kicker: 'Compare',
  title: 'Compare journal apps',
  accent: 'Honestly.',
  answer: [
    'Every page here says who should choose the other app, and why. All My Days makes a different kind of journal app, so the facts about the others come from their own pages, with the date they were checked, and our gaps are stated as plainly as theirs.'
  ] as Rich[],
  quickAnswers: [
    { q: 'Free, private and only on Apple devices?', a: 'Apple Journal.', to: '/compare/day-one-vs-apple-journal' },
    { q: 'End-to-end encryption on by default, on every device?', a: 'Day One.', to: '/compare/day-one-vs-journey' },
    { q: 'Every device, Linux included, with encryption you switch on?', a: 'Journey.', to: '/compare/day-one-vs-journey' },
    { q: 'Pay once, with no account?', a: 'Diarium.', to: '/compare/day-one-vs-diarium' },
    { q: 'Need a journal on Android or Windows instead of Apple Journal?', a: 'Day One, Journey or Diarium.', to: '/compare/apple-journal-alternatives' },
    { q: 'Want to see your life as a story, not a feed of entries?', a: 'All My Days.', to: '/compare/day-one' },
    {
      q: APPS_LIVE
        ? 'Need end-to-end encryption, or to bring an old journal with you?'
        : 'Need end-to-end encryption, a phone app today, or to bring an old journal with you?',
      a: 'Not All My Days: choose Day One (encryption on by default) or Journey (you turn it on).',
      to: '/compare/day-one-vs-journey'
    }
  ],
  groups: [
    { title: 'All My Days compared', pages: ['compare-day-one', 'compare-apple-journal', 'compare-journey'] },
    { title: 'Choosing between other apps', pages: ['compare-day-one-vs-apple-journal', 'compare-day-one-vs-journey', 'compare-day-one-vs-diarium'] },
    { title: 'Alternatives and prices', pages: ['compare-day-one-alternatives', 'compare-apple-journal-alternatives', 'compare-day-one-pricing'] },
    { title: 'Guides', pages: ['guide-life-timeline'] }
  ] satisfies { title: string, pages: PublicPage[] }[],
  reviewed: CHECKED,
  closing: { title: 'Your life,', accent: 'as a story.' }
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
