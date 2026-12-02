// Each app's look on the comparison pages (owner, 2026-12-02): its own colour, and its own icon where its owner's
// rules allow one. Apple's trademark guidelines allow its icons only under a written licence from Apple, so Apple
// Journal appears by name alone, in our typeface, with a colour of our choosing. A name always identifies the app;
// the icon only decorates it. The icons are copies served from public/compare/logos, never hotlinked.
export type BrandId = 'all-my-days' | 'day-one' | 'apple-journal' | 'journey' | 'diarium'

export type Brand = {
  name: string
  /** The company to name in "not affiliated with", when it differs from the app's name. */
  company?: string
  /** Bright tone: glows, tints and column marks on the dark page. */
  hue: string
  /** Deep tone: a filled half of the opening, with white text at 4.5:1 or more. */
  deep: string
  logo?: string
}

export const BRANDS: Record<BrandId, Brand> = {
  'all-my-days': { name: 'All My Days', hue: '#3b82f6', deep: '#1d4ed8', logo: '/brand/mark-small.svg' },
  'day-one': { name: 'Day One', hue: '#4ec1fc', deep: '#1e75ae', logo: '/compare/logos/day-one.svg' },
  'apple-journal': { name: 'Apple Journal', company: 'Apple', hue: '#c77dff', deep: '#7c3aed' },
  'journey': { name: 'Journey', hue: '#00c8ed', deep: '#00687b', logo: '/compare/logos/journey.webp' },
  'diarium': { name: 'Diarium', hue: '#5875f7', deep: '#3a52d6', logo: '/compare/logos/diarium.webp' }
}

/** The brand a table column names, if it names an app. */
export const brandNamed = (name: string) => Object.values(BRANDS).find(brand => brand.name === name)
