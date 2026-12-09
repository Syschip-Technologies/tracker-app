import type { BrandId } from './brands'

// Invariants: the site header's Compare menu (owner, 2026-11-29; groups with Astra; restyled to the landing page,
// owner 2026-12-03). Kept apart from the page registry so the shared public layout carries a few labels, not every
// page's copy; every path is a page in lib/marketing/pages.ts (tests/marketing-pages.test.ts). Each group is titled
// like a landing heading (title + accent); items show the icons of the apps they're about. The hub lists the rest,
// including the other pairs.
export type CompareMenuItem = { label: string, note?: string, to: string, apps?: BrandId[] }

export const COMPARE_MENU: { groups: { title: string, accent: string, items: CompareMenuItem[] }[], more: CompareMenuItem[] } = {
  groups: [
    {
      title: 'All My Days',
      accent: 'compared',
      items: [
        { label: 'vs Day One', note: 'Your life story, or a writing journal', to: '/compare/day-one', apps: ['day-one'] },
        { label: 'vs Apple Journal', note: 'Your day there, your life story here', to: '/compare/apple-journal', apps: ['apple-journal'] },
        { label: 'vs Journey', note: 'The whole story, not just today', to: '/compare/journey', apps: ['journey'] }
      ]
    },
    {
      title: 'Choosing',
      accent: 'a journal',
      items: [
        { label: 'Day One vs Apple Journal', to: '/compare/day-one-vs-apple-journal', apps: ['day-one', 'apple-journal'] },
        { label: 'Day One alternatives', to: '/compare/day-one-alternatives', apps: ['day-one'] },
        { label: 'Apple Journal on Android or Windows', to: '/compare/apple-journal-alternatives', apps: ['apple-journal'] },
        { label: 'Is Day One free?', to: '/compare/day-one-pricing', apps: ['day-one'] }
      ]
    }
  ],
  more: [
    { label: 'How to make a timeline of your life', to: '/guides/life-timeline' },
    { label: 'All comparisons', to: '/compare' }
  ]
}
