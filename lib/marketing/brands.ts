// Each app's look on the comparison pages (owner, 2026-12-02): its own colour, and its own icon where its owner's
// rules allow one. Apple's trademark guidelines allow its icons and the Apple logo only under a written licence from
// Apple, so Apple Journal shows a generic journal symbol we drew (owner, 2026-12-03), in a colour of our choosing,
// never Apple's artwork. A name always identifies the app; the icon only decorates it. The icons are copies served
// from public/app-icons, never hotlinked, and every one sits on the same tile (MarketingAppIcon). Not under
// public/compare: a static folder at a page's path makes the server redirect /compare to /compare/.
export type BrandId = 'all-my-days' | 'day-one' | 'apple-journal' | 'journey' | 'diarium'

export type Brand = {
  name: string
  /** The company to name in "not affiliated with", when it differs from the app's name. */
  company?: string
  /** Bright tone: glows, tints and column marks on the dark page. */
  hue: string
  /** Deep tone: a filled half of the opening, with white text at 4.5:1 or more. */
  deep: string
  logo: string
  /** The icon is a full tile of its own (an app icon); otherwise it is a mark, inset on a tile. */
  full?: boolean
  /** The tile behind a mark (default: a tint of the app's colour). */
  plate?: string
  /** The app's own page, for the outbound link in the last row of our comparison tables (owner, 2026-12-03). */
  site?: { url: string, label: string }
}

export const BRANDS: Record<BrandId, Brand> = {
  'all-my-days': { name: 'All My Days', hue: '#3b82f6', deep: '#1d4ed8', logo: '/brand/mark-small.svg', plate: '#fff' },
  'day-one': { name: 'Day One', hue: '#4ec1fc', deep: '#1e75ae', logo: '/app-icons/day-one.svg', plate: '#fff', site: { url: 'https://dayoneapp.com/', label: 'dayoneapp.com' } },
  'apple-journal': { name: 'Apple Journal', company: 'Apple', hue: '#c77dff', deep: '#7c3aed', logo: '/app-icons/journal-symbol.svg', full: true, site: { url: 'https://apps.apple.com/us/app/journal/id6447391597', label: 'On the App Store' } },
  'journey': { name: 'Journey', hue: '#00c8ed', deep: '#00687b', logo: '/app-icons/journey.webp', full: true, site: { url: 'https://journey.cloud/', label: 'journey.cloud' } },
  'diarium': { name: 'Diarium', hue: '#5875f7', deep: '#3a52d6', logo: '/app-icons/diarium.webp', full: true }
}

/** The brand a table column names, if it names an app. */
export const brandNamed = (name: string) => Object.values(BRANDS).find(brand => brand.name === name)
