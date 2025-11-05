const FONT_MAP: Record<string, string> = {
  'ibm-plex-sans': 'IBM Plex Sans',
  'outfit': 'Outfit',
  'source-sans-3': 'Source Sans 3',
  'figtree': 'Figtree',
  'inter': 'Inter',
  'geist': 'Geist'
};

export default defineNuxtPlugin(() => {
  if (!process.server) {
    return;
  }

  const headers = useRequestHeaders(['cookie']);
  const cookieHeader = headers.cookie ?? '';

  const readCookie = (name: string): string | null => {
    if (!cookieHeader) return null;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = cookieHeader.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  };

  const neutral = readCookie('tracker-neutral');
  const bodyToken = readCookie('tracker-font-body');
  const titleToken = readCookie('tracker-font-title');

  const htmlAttrs: Record<string, string> = {};
  if (neutral) {
    htmlAttrs['data-neutral'] = neutral;
  }

  const rootDeclarations: string[] = [];

  if (bodyToken && FONT_MAP[bodyToken]) {
    const family = `'${FONT_MAP[bodyToken]}', 'Segoe UI','Helvetica Neue',Arial,sans-serif`;
    rootDeclarations.push(`--font-sans:${family};`);
  }

  if (titleToken && FONT_MAP[titleToken]) {
    const family = `'${FONT_MAP[titleToken]}','Segoe UI','Helvetica Neue',Arial,sans-serif`;
    rootDeclarations.push(`--font-display:${family};--font-title:${family};`);
  }

  rootDeclarations.push(`--ui-radius:0.5rem;`);

  if (!rootDeclarations.length && !neutral) {
    return;
  }

  useHead({
    htmlAttrs,
    style: rootDeclarations.length
      ? [
          {
            key: 'prepaint-preferences-ssr',
            children: `:root{${rootDeclarations.join('')}}`
          }
        ]
      : []
  });
});
