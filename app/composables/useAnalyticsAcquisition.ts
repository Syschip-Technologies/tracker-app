type AcquisitionTouch = { source: string; medium: string; campaign: string; capturedAt: string }

const FIRST_TOUCH_KEY = 'all-my-days:analytics-first-touch:v1'
const MAX_AGE_MS = 30 * 24 * 60 * 60_000

function allowlist(value: unknown) {
  return new Set(String(value || '').split(',').map(item => item.trim()).filter(Boolean))
}

function referrerSources(value: unknown) {
  try {
    const parsed = JSON.parse(String(value || '{}'))
    return typeof parsed === 'object' && parsed ? parsed as Record<string, string> : {}
  } catch {
    return {}
  }
}

export function useAnalyticsAcquisition() {
  const config = useRuntimeConfig()
  const sanitizeStoredTouch = (value: unknown): AcquisitionTouch | null => {
    if (!value || typeof value !== 'object') return null
    const parsed = value as Partial<AcquisitionTouch>
    const capturedAtMs = typeof parsed.capturedAt === 'string' ? Date.parse(parsed.capturedAt) : Number.NaN
    const age = Date.now() - capturedAtMs
    if (!Number.isFinite(capturedAtMs) || age < 0 || age > MAX_AGE_MS) return null
    const sources = allowlist(config.public.analytics?.sources)
    const media = allowlist(config.public.analytics?.media)
    const campaigns = allowlist(config.public.analytics?.campaigns)
    return {
      source: typeof parsed.source === 'string' && (['direct', 'other', 'unknown'].includes(parsed.source) || sources.has(parsed.source))
        ? parsed.source
        : 'other',
      medium: typeof parsed.medium === 'string' && (parsed.medium === 'unknown' || media.has(parsed.medium))
        ? parsed.medium
        : 'unknown',
      campaign: typeof parsed.campaign === 'string' && (parsed.campaign === 'unknown' || campaigns.has(parsed.campaign))
        ? parsed.campaign
        : 'unknown',
      capturedAt: new Date(capturedAtMs).toISOString()
    }
  }

  const read = (): AcquisitionTouch | null => {
    if (!import.meta.client) return null
    try {
      const parsed = sanitizeStoredTouch(JSON.parse(localStorage.getItem(FIRST_TOUCH_KEY) || 'null'))
      if (!parsed) {
        localStorage.removeItem(FIRST_TOUCH_KEY)
        return null
      }
      return parsed
    } catch {
      return null
    }
  }

  const captureFirstTouch = () => {
    const existing = read()
    if (existing) return existing
    const sources = allowlist(config.public.analytics?.sources)
    const media = allowlist(config.public.analytics?.media)
    const campaigns = allowlist(config.public.analytics?.campaigns)
    const params = new URLSearchParams(location.search)
    const requestedSource = params.get('utm_source') || undefined
    const requestedMedium = params.get('utm_medium') || undefined
    const requestedCampaign = params.get('utm_campaign') || undefined
    let source = requestedSource && sources.has(requestedSource) ? requestedSource : requestedSource ? 'other' : 'direct'
    if (!requestedSource && document.referrer) {
      try {
        const referrer = new URL(document.referrer)
        if (referrer.origin !== location.origin) {
          const mapped = referrerSources(config.public.analytics?.referrerMap)[referrer.hostname.toLowerCase()]
          source = mapped && sources.has(mapped) ? mapped : 'other'
        }
      } catch { /* malformed browser referrer is discarded */ }
    }
    const touch: AcquisitionTouch = {
      source,
      medium: requestedMedium && media.has(requestedMedium) ? requestedMedium : 'unknown',
      campaign: requestedCampaign && campaigns.has(requestedCampaign) ? requestedCampaign : 'unknown',
      capturedAt: new Date().toISOString()
    }
    try { localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(touch)) } catch { /* safe touch remains usable for this page only */ }
    return touch
  }

  const clear = () => {
    if (!import.meta.client) return
    try { localStorage.removeItem(FIRST_TOUCH_KEY) } catch { /* unavailable browser storage contains no server authority */ }
  }
  return { read, captureFirstTouch, clear }
}
