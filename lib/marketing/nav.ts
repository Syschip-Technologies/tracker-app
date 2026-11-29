// Invariants: the site header's Compare menu (owner, 2026-11-29; groups with Astra). Kept apart from the page
// registry so the shared public layout carries a few labels, not every page's copy; every path is a page in
// lib/marketing/pages.ts (tests/marketing-pages.test.ts). The hub lists the rest, including the other pairs.
export type CompareMenuItem = { label: string, note?: string, to: string }

export const COMPARE_MENU: { groups: { title: string, items: CompareMenuItem[] }[] } = {
  groups: [
    {
      title: 'All My Days compared with',
      items: [
        { label: 'Day One', note: 'Your life story, or a writing journal', to: '/compare/day-one' },
        { label: 'Apple Journal', note: 'Your day there, your life story here', to: '/compare/apple-journal' },
        { label: 'Journey', note: 'The whole story, not just today', to: '/compare/journey' }
      ]
    },
    {
      title: 'Choosing a journal',
      items: [
        { label: 'Day One vs Apple Journal', to: '/compare/day-one-vs-apple-journal' },
        { label: 'Day One alternatives', to: '/compare/day-one-alternatives' },
        { label: 'Apple Journal on Android or Windows', to: '/compare/apple-journal-alternatives' },
        { label: 'Is Day One free?', to: '/compare/day-one-pricing' }
      ]
    },
    {
      title: 'Explore',
      items: [
        { label: 'All comparisons', to: '/compare' },
        { label: 'How to make a timeline of your life', to: '/guides/life-timeline' }
      ]
    }
  ]
}
