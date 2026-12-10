// Invariants: one owner for the public site's identity. Canonical URLs, the sitemap, llms.txt and structured
// data always name the production origin, whichever deployment renders them (previews are never indexable).
// STORE_LINKS is the single switch for "the apps are in the stores": the landing hero, its FAQ and every
// comparison page read it, so platform claims change together (docs/landing-strategy.md).

export const SITE_ORIGIN = 'https://allmydays.co'
export const SITE_NAME = 'All My Days'

/** Store listings; both set means the native apps are public. */
export const STORE_LINKS: { ios: string | null, android: string | null } = { ios: null, android: null }
export const APPS_LIVE = Boolean(STORE_LINKS.ios && STORE_LINKS.android)

/** Absolute production URL for a site path. */
export const siteUrl = (path: string) => `${SITE_ORIGIN}${path === '/' ? '/' : path.replace(/\/+$/, '')}`

/** Where All My Days runs, in one phrase that stays true before and after the store release. */
export const PLATFORMS_PHRASE = APPS_LIVE
  ? 'the web, iPhone and Android'
  : 'the web, with iPhone and Android apps on the way'

/** One sentence that says what the product is, for structured data, llms.txt and page context. */
export const SITE_SUMMARY = `All My Days is a private journal and life-timeline app for ${PLATFORMS_PHRASE}: `
  + 'the chapters and memories of your life on one timeline, a daily journal with photos, habits, '
  + 'and old memories that resurface on their anniversaries.'

/**
 * The demo account's My Story on the web (design/video/capture/landing-media.sh). The landing hero and the
 * comparison pages show this same capture, so the product is shown one way everywhere.
 */
// Enable only in a build that includes the approved landing media set.
export const LANDING_MEDIA_AVAILABLE = false

export const STORY_SCREENSHOT = {
  src: '/landing/hero-story.webp',
  alt: 'My Story in All My Days on the web: Clara\'s memories with their photos along a timeline, beside her current chapter, Joseph and Clara',
  width: 2080,
  height: 1170
} as const
