// Invariants: consent-free aggregate counts for the public site (owner, 2026-11-13; docs/landing-strategy.md,
// Measurement). Entries are external-entry document requests to a public page; signups are first observed
// completions of recently created accounts. Both are daily totals keyed only by the bounded dimensions below,
// never by a person; every dimension is a bounded slug or an explicit sentinel. The same rules classify the
// request (server middleware) and validate what signup links carry, so a value the server would not count is
// never accepted from a URL either.
import type { AnalyticsPropertyPolicy } from './analytics'

/**
 * Public pages counted on entry, by pathname. Comparison and guide pages are listed here too (their content is
 * lib/marketing/pages.ts), so search visits and the trials they start are measured per page (T0054).
 */
export const PUBLIC_ENTRY_PAGES = {
  '/': 'landing',
  '/pricing': 'pricing',
  '/compare': 'compare',
  '/compare/day-one': 'compare-day-one',
  '/compare/apple-journal': 'compare-apple-journal',
  '/compare/journey': 'compare-journey',
  '/compare/day-one-vs-apple-journal': 'compare-day-one-vs-apple-journal',
  '/compare/day-one-vs-journey': 'compare-day-one-vs-journey',
  '/compare/day-one-vs-diarium': 'compare-day-one-vs-diarium',
  '/compare/day-one-alternatives': 'compare-day-one-alternatives',
  '/compare/apple-journal-alternatives': 'compare-apple-journal-alternatives',
  '/compare/day-one-pricing': 'compare-day-one-pricing',
  '/guides/life-timeline': 'guide-life-timeline'
} as const
export type PublicPage = typeof PUBLIC_ENTRY_PAGES[keyof typeof PUBLIC_ENTRY_PAGES]

/** The public page at a pathname, if it is one; a trailing slash names the same page (`/compare/` is `/compare`). */
export function publicPageAt(pathname: string): PublicPage | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname
  return (PUBLIC_ENTRY_PAGES as Record<string, PublicPage>)[path] ?? null
}

/**
 * Page versions, oldest first; the last is current. Bump (append) when a page changes enough to compare, and
 * keep older values: confirmation links minted under them still arrive after a release.
 */
export const PUBLIC_PAGE_VERSIONS: Record<PublicPage, readonly string[]> = {
  'landing': ['2026-11-11'],
  'pricing': ['2026-11-03'],
  'compare': ['2026-11-29', '2026-12-03'],
  'compare-day-one': ['2026-11-29', '2026-12-03'],
  'compare-apple-journal': ['2026-11-29', '2026-12-03'],
  'compare-journey': ['2026-11-29', '2026-12-03'],
  'compare-day-one-vs-apple-journal': ['2026-11-29', '2026-12-03'],
  'compare-day-one-vs-journey': ['2026-11-29', '2026-12-03'],
  'compare-day-one-vs-diarium': ['2026-11-29', '2026-12-03'],
  'compare-day-one-alternatives': ['2026-11-29', '2026-12-03'],
  'compare-apple-journal-alternatives': ['2026-11-29', '2026-12-03'],
  'compare-day-one-pricing': ['2026-11-29', '2026-12-03'],
  'guide-life-timeline': ['2026-11-29', '2026-12-03']
}

/**
 * Where a signup button sits. `nav` is the shared site header, so the page it was clicked on is kept separately.
 * On comparison and guide pages, `hero` is the opening's action, `table` follows the comparison table on our own
 * comparisons, and `panel` is the separate All My Days panel on pages about other apps and guides.
 */
export const PUBLIC_CTA_PLACEMENTS = ['nav', 'hero', 'closing', 'plan', 'table', 'panel'] as const
export type PublicCtaPlacement = typeof PUBLIC_CTA_PLACEMENTS[number]

export const UNKNOWN = 'unknown'
export const NONE = 'none'

export type PublicSource = { source: string; medium: string; campaign: string }
export type PublicEntry = PublicSource & { page: PublicPage; version: string }
export type PublicSignupAttribution = PublicSource & {
  entryPage: string
  entryVersion: string
  ctaPage: string
  ctaPlacement: string
}

const SLUG = /^[A-Za-z0-9_.:-]{1,96}$/

export function currentPageVersion(page: PublicPage) {
  const versions = PUBLIC_PAGE_VERSIONS[page]
  return versions[versions.length - 1]!
}

function referrerMap(value: unknown): Record<string, string> {
  try {
    const parsed = JSON.parse(String(value || '{}'))
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {}
  } catch {
    return {}
  }
}

/**
 * Traffic source of an entry, mirroring the consented first-touch classifier (useAnalyticsAcquisition):
 * an allowlisted utm_source, else 'other'; with no utm_source, a mapped referring host, else 'other'; no
 * referrer is 'direct'. Returns null for a same-origin referrer, campaign codes or not: that is a reload or an
 * internal hop, not an entry.
 */
export function classifyPublicSource(input: {
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  referrer?: string | null
  ownHost: string
}, policy: AnalyticsPropertyPolicy, referrerMapValue: unknown): PublicSource | null {
  let host: string | null = null
  if (input.referrer) {
    try {
      host = new URL(input.referrer).hostname.toLowerCase()
    } catch {
      host = ''
    }
  }
  if (host === input.ownHost.toLowerCase()) return null
  const medium = input.utmMedium && policy.media?.has(input.utmMedium) ? input.utmMedium : UNKNOWN
  const campaign = input.utmCampaign && policy.campaigns?.has(input.utmCampaign) ? input.utmCampaign : UNKNOWN
  if (input.utmSource) {
    return { source: policy.sources?.has(input.utmSource) ? input.utmSource : 'other', medium, campaign }
  }
  if (host === null) return { source: 'direct', medium, campaign }
  const mapped = host ? referrerMap(referrerMapValue)[host] : undefined
  return { source: mapped && policy.sources?.has(mapped) ? mapped : 'other', medium, campaign }
}

/** Whether a request looks like an automated fetch rather than a person opening the page (a rough filter). */
export function isLikelyAutomatedRequest(headers: { userAgent?: string | null; purpose?: string | null }) {
  if (headers.purpose && /prefetch|prerender|preview/i.test(headers.purpose)) return true
  const ua = headers.userAgent || ''
  if (!ua) return true
  return /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|httpclient|go-http|node-fetch|axios/i.test(ua)
}

const SEPARATOR = '~'

/** The signup attribution a public CTA link carries in one `af` query value, through email and OAuth returns. */
export function encodeSignupAttribution(value: PublicSignupAttribution) {
  return [value.entryPage, value.entryVersion, value.source, value.medium, value.campaign, value.ctaPage, value.ctaPlacement]
    .join(SEPARATOR)
}

export const UNATTRIBUTED_SIGNUP: PublicSignupAttribution = {
  entryPage: UNKNOWN, entryVersion: UNKNOWN, source: UNKNOWN, medium: UNKNOWN, campaign: UNKNOWN,
  ctaPage: NONE, ctaPlacement: NONE
}

const PAGES = new Set<string>(Object.values(PUBLIC_ENTRY_PAGES))
const PLACEMENTS = new Set<string>(PUBLIC_CTA_PLACEMENTS)

/**
 * Validates an `af` value against the same allowlists the server counts with. A missing or malformed value is
 * unattributed (unknown), never 'direct': a dropped parameter must not look like direct traffic.
 */
export function parseSignupAttribution(raw: unknown, policy: AnalyticsPropertyPolicy): PublicSignupAttribution {
  if (typeof raw !== 'string' || raw.length > 600) return UNATTRIBUTED_SIGNUP
  const parts = raw.split(SEPARATOR)
  if (parts.length !== 7 || !parts.every(part => SLUG.test(part))) return UNATTRIBUTED_SIGNUP
  const [entryPage, entryVersion, source, medium, campaign, ctaPage, ctaPlacement] = parts as [
    string, string, string, string, string, string, string]
  const knownEntry = PAGES.has(entryPage) && PUBLIC_PAGE_VERSIONS[entryPage as PublicPage].includes(entryVersion)
  const knownSource = ['direct', 'other', UNKNOWN].includes(source) || Boolean(policy.sources?.has(source))
  return {
    entryPage: knownEntry ? entryPage : UNKNOWN,
    entryVersion: knownEntry ? entryVersion : UNKNOWN,
    source: knownEntry && knownSource ? source : UNKNOWN,
    medium: knownEntry && (medium === UNKNOWN || policy.media?.has(medium)) ? medium : UNKNOWN,
    campaign: knownEntry && (campaign === UNKNOWN || policy.campaigns?.has(campaign)) ? campaign : UNKNOWN,
    ctaPage: PAGES.has(ctaPage) ? ctaPage : NONE,
    ctaPlacement: PAGES.has(ctaPage) && PLACEMENTS.has(ctaPlacement) ? ctaPlacement : NONE
  }
}

/** UTC calendar day for a daily total. */
export function countDay(now = new Date()) {
  return now.toISOString().slice(0, 10)
}

/** How long after account creation a first completion still counts as that account's signup. */
export const SIGNUP_COUNT_WINDOW_MS = 7 * 24 * 60 * 60_000
