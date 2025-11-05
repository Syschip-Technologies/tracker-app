export default defineNuxtPlugin(() => {
  try {
    const neutral = useCookie<string | null>('tracker-neutral', { sameSite: 'lax' }).value
    const bodyToken = useCookie<string | null>('tracker-font-body', { sameSite: 'lax' }).value
    const titleToken = useCookie<string | null>('tracker-font-title', { sameSite: 'lax' }).value

    const decodeVal = (v?: string | null) => (v ? decodeURIComponent(v) : null)
    const body = decodeVal(bodyToken)
    const title = decodeVal(titleToken)

    const fontMap: Record<string, string> = {
      'ibm-plex-sans': 'IBM Plex Sans',
      'outfit': 'Outfit',
      'source-sans-3': 'Source Sans 3',
      'figtree': 'Figtree',
      'inter': 'Inter',
      'geist': 'Geist'
    }

    const bodyFamily = body && fontMap[body] ? fontMap[body] : 'Source Sans 3'
    const titleFamily = title && fontMap[title] ? fontMap[title] : 'Outfit'

    const htmlAttrs: Record<string, string> = {}
    if (neutral) htmlAttrs['data-neutral'] = neutral

    useHead({
      htmlAttrs,
      style: [
        {
          key: 'tracker-early-fonts',
          children: `:root{--font-sans:'${bodyFamily}', 'Segoe UI','Helvetica Neue',Arial,sans-serif;--font-display:'${titleFamily}','Segoe UI','Helvetica Neue',Arial,sans-serif;}`
        }
      ]
    })
  } catch {
    // noop
  }
})

