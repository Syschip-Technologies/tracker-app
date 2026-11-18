import {
  encodeSignupAttribution, NONE, PUBLIC_ENTRY_PAGES, UNKNOWN,
  type PublicCtaPlacement, type PublicEntry, type PublicPage
} from '~~/lib/domain/publicFunnel'

const AF_PATTERN = /^[A-Za-z0-9_.:~-]{1,600}$/

/** A signup attribution value from a URL, or undefined. The server validates it again before counting. */
export function signupAttributionFromQuery(value: unknown) {
  return typeof value === 'string' && AF_PATTERN.test(value) ? value : undefined
}

// Consent-free public funnel (lib/domain/publicFunnel.ts). The entry is classified once, on the server render
// of the page the visitor arrived on (server/middleware/03.public-entry-count.ts), and kept in state through
// client navigation, so a signup from /pricing after entering on / still belongs to that entry.
export function usePublicFunnel() {
  const entry = useState<PublicEntry | null>('public-funnel.entry', () =>
    import.meta.server ? (useRequestEvent()?.context.publicEntry as PublicEntry | undefined) ?? null : null)

  /** Link for a "Start free trial" button on a public page. */
  const signupLink = (ctaPage: PublicPage | null, placement: PublicCtaPlacement) => {
    const current = entry.value
    const af = encodeSignupAttribution({
      entryPage: current?.page ?? UNKNOWN,
      entryVersion: current?.version ?? UNKNOWN,
      source: current?.source ?? UNKNOWN,
      medium: current?.medium ?? UNKNOWN,
      campaign: current?.campaign ?? UNKNOWN,
      ctaPage: ctaPage ?? NONE,
      ctaPlacement: ctaPage ? placement : NONE
    })
    return { path: '/login', query: { tab: 'signup', af } }
  }

  return { entry, signupLink }
}

/** The public page a path is, if it is one. */
export function publicPageForPath(path: string): PublicPage | null {
  return (PUBLIC_ENTRY_PAGES as Record<string, PublicPage>)[path] ?? null
}

/**
 * Reports a completed web signup for the public total. Fire-and-forget: it starts at once (before a popup
 * closes), survives navigation (keepalive) and never affects sign-in. The server decides whether the account
 * is new and counts it at most once.
 */
export async function reportPublicSignup(af: string | undefined) {
  if (!import.meta.client || isCapacitorNativeRuntime()) return
  try {
    const { data } = await useSupabaseClient().auth.getSession()
    const token = data.session?.access_token
    if (!token) return
    void fetch('/api/analytics/public-signup', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(af ? { af } : {})
    }).catch(() => undefined)
  } catch {
    // Counting is best effort and never surfaces to the visitor.
  }
}
