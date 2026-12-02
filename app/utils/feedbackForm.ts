/** The beta feedback form (Google Forms) is configured as its pre-filled link, made with the placeholder answers
 * VERSION, PLATFORM and SCREEN; those answers are replaced with the app's context when the link is opened. Only
 * https links are used, and nothing personal is ever added to the link. */
export type FeedbackContext = { version: string; platform: string; screen: string }

const PLACEHOLDERS: Record<string, keyof FeedbackContext> = { VERSION: 'version', PLATFORM: 'platform', SCREEN: 'screen' }

export function feedbackFormLink(configured: unknown, context: FeedbackContext): string | null {
  let url: URL
  try { url = new URL(String(configured || '').trim()) } catch { return null }
  if (url.protocol !== 'https:') return null
  for (const [key, value] of [...url.searchParams]) {
    const field = PLACEHOLDERS[value]
    if (field) url.searchParams.set(key, context[field].slice(0, 120))
  }
  return url.toString()
}

/** The route pattern, never its values (ids, dates or search terms stay out of the form). */
export function feedbackScreen(route: { path: string; matched: Array<{ path: string }> }) {
  return route.matched.at(-1)?.path || route.path.split('?')[0] || '/'
}
