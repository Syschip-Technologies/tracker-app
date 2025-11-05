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

    const baseCss = `
:root{
  --font-sans:'${bodyFamily}', 'Segoe UI','Helvetica Neue',Arial,sans-serif;
  --font-display:'${titleFamily}','Segoe UI','Helvetica Neue',Arial,sans-serif;
  --ui-radius:0.5rem;
}
body{
  font-family:var(--font-sans,'Source Sans 3','Segoe UI','Helvetica Neue',Arial,sans-serif);
  font-feature-settings:"liga","kern";
}
:is(h1,h2,h3,h4,h5,h6){
  font-family:var(--font-display,var(--font-sans,'Source Sans 3','Segoe UI','Helvetica Neue',Arial,sans-serif));
}
`;

    useHead({
      htmlAttrs,
      style: [
        {
          key: 'tracker-early-fonts',
          children: baseCss
        }
      ]
    })
  } catch {
    // noop
  }
})
