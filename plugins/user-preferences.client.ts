const FONT_MAP: Record<string, string> = {
  'ibm-plex-sans': 'IBM Plex Sans',
  'outfit': 'Outfit',
  'source-sans-3': 'Source Sans 3',
  // Back-compat
  'source-sans-pro': 'Source Sans 3',
  'figtree': 'Figtree',
  'inter': 'Inter',
  'geist': 'Geist'
}

function getCookieValue(source: string, name: string): string | null {
  if (!source) return null
  try {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = source.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`))
    if (!match) return null
    try {
      return decodeURIComponent(match[1])
    } catch {
      return match[1]
    }
  } catch {
    return null
  }
}

function requestFontLoads(bodyFont: string, titleFont: string) {
  try {
    const fontSet = document.fonts
    if (!fontSet?.load) return
    const bodyFamily = FONT_MAP[bodyFont] || FONT_MAP['source-sans-3']
    const titleFamily = FONT_MAP[titleFont] || FONT_MAP['outfit']
    for (const w of [400, 500, 600]) {
      void fontSet.load(`${w} 1em "${bodyFamily}"`)
      void fontSet.load(`${w} 1em "${titleFamily}"`)
    }
  } catch { /* ignore */ }
}

export default defineNuxtPlugin(() => {
  // Apply font-related prefs as early as possible, including on landing (/),
  // to avoid getting stuck on fallback until a user toggles fonts.
  if (import.meta.client) {
    const cookieHeader = document.cookie ?? ''
    const bodyKey = getCookieValue(cookieHeader, 'tracker-font-body') || 'source-sans-3'
    const titleKey = getCookieValue(cookieHeader, 'tracker-font-title') || 'outfit'
    const bodyFamily = FONT_MAP[bodyKey] || FONT_MAP['source-sans-3']
    const titleFamily = FONT_MAP[titleKey] || FONT_MAP['outfit']

    const html = document.documentElement
    html.style.setProperty('--font-sans', `'${bodyFamily}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`)
    html.style.setProperty('--font-display', `'${titleFamily}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`)
    html.style.setProperty('--font-title', `'${titleFamily}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`)

    const neutral = getCookieValue(cookieHeader, 'tracker-neutral')
    if (neutral) {
      html.setAttribute('data-neutral', neutral)
    }

    const radius = getCookieValue(cookieHeader, 'tracker-ui-radius')
    if (radius) {
      html.style.setProperty('--ui-radius', radius)
    }

    requestFontLoads(bodyKey, titleKey)
  }

  // Initialize and apply the rest of user preferences (theme, cache hydration, etc).
  try {
    useUserPreferences()
  } catch (e) {
    // Silent fallback; preferences will be applied when composable is next used.
    console.warn('[plugins/user-preferences] Failed to apply preferences early', e)
  }
})
