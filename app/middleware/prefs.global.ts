const FONT_MAP: Record<string, string> = {
  'ibm-plex-sans': 'IBM Plex Sans',
  'outfit': 'Outfit',
  'source-sans-3': 'Source Sans 3',
  'figtree': 'Figtree',
  'inter': 'Inter',
  'geist': 'Geist'
};

function getCookieValue(source: string, name: string): string | null {
  if (!source) return null;
  try {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = source.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  } catch {
    return null;
  }
}

export default defineNuxtRouteMiddleware(() => {
  if (!import.meta.server) {
    return;
  }

  const cookieHeader = useRequestHeaders(['cookie']).cookie ?? '';

  const bodyKey = getCookieValue(cookieHeader, 'tracker-font-body');
  const titleKey = getCookieValue(cookieHeader, 'tracker-font-title');
  const neutral = getCookieValue(cookieHeader, 'tracker-neutral');
  const radius = getCookieValue(cookieHeader, 'tracker-ui-radius');
  const colorMode = getCookieValue(cookieHeader, 'nuxt-color-mode');

  const htmlAttrs: Record<string, string> = {};

  if (neutral) {
    htmlAttrs['data-neutral'] = neutral;
  }

  if (colorMode === 'dark') {
    htmlAttrs.class = 'dark';
  } else if (colorMode === 'light') {
    htmlAttrs.class = '';
  }

  const inlineStyles: string[] = [];

  if (bodyKey && FONT_MAP[bodyKey]) {
    inlineStyles.push(`--font-sans:'${FONT_MAP[bodyKey]}', 'Segoe UI','Helvetica Neue',Arial,sans-serif`);
  }

  if (titleKey && FONT_MAP[titleKey]) {
    const titleFamily = `'${FONT_MAP[titleKey]}','Segoe UI','Helvetica Neue',Arial,sans-serif`;
    inlineStyles.push(`--font-display:${titleFamily}`);
    inlineStyles.push(`--font-title:${titleFamily}`);
  }

  inlineStyles.push(`--ui-radius:${radius ?? '0.5rem'}`);

  if (inlineStyles.length) {
    htmlAttrs.style = inlineStyles.join(';');
  }

  useHead({
    htmlAttrs
  });
});
