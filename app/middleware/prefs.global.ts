import { resolveNeutralPalette, resolveThemeMode } from '~~/lib/utils/themePreferences';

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
      const value = match[1] ?? '';
      return decodeURIComponent(value);
    } catch {
      return match[1] ?? '';
    }
  } catch {
    return null;
  }
}

function routeViewFromPath(path: string | undefined): 'home' | 'journal' | 'habits' | 'story' {
  const resolved = path || '';
  if (resolved === '/app' || resolved === '/app/') return 'home';
  if (resolved.startsWith('/app/journal')) return 'journal';
  if (resolved.startsWith('/app/habits')) return 'habits';
  if (resolved.startsWith('/app/story')) return 'story';
  return 'home';
}

export default defineNuxtRouteMiddleware(() => {
  if (!import.meta.server) {
    return;
  }

  const cookieHeader = useRequestHeaders(['cookie']).cookie ?? '';

  const bodyKey = getCookieValue(cookieHeader, 'tracker-font-body');
  const titleKey = getCookieValue(cookieHeader, 'tracker-font-title');
  const neutral = getCookieValue(cookieHeader, 'tracker-neutral');
  const modeCookie = getCookieValue(cookieHeader, 'nuxt-color-mode');
  const resolvedThemeCookie = getCookieValue(cookieHeader, 'tracker-theme-resolved');
  const radius = getCookieValue(cookieHeader, 'tracker-ui-radius');

  const htmlAttrs: Record<string, any> = {};

  const resolvedTheme = resolveThemeMode(modeCookie, resolvedThemeCookie);
  const normalizedNeutral = resolveNeutralPalette(neutral, resolvedTheme);

  htmlAttrs.class = resolvedTheme === 'dark' ? 'dark' : undefined;
  htmlAttrs['data-neutral'] = normalizedNeutral;
  htmlAttrs['data-app-view'] = routeViewFromPath(useRequestURL().pathname);

  const style: Record<string, string> = {};

  if (bodyKey && FONT_MAP[bodyKey]) {
    style['--font-sans'] = `'${FONT_MAP[bodyKey]}', 'Segoe UI','Helvetica Neue',Arial,sans-serif`;
  }

  if (titleKey && FONT_MAP[titleKey]) {
    const titleFamily = `'${FONT_MAP[titleKey]}','Segoe UI','Helvetica Neue',Arial,sans-serif`;
    style['--font-display'] = titleFamily;
    style['--font-title'] = titleFamily;
  }

  style['--ui-radius'] = radius ?? '0.5rem';

  if (Object.keys(style).length > 0) {
    htmlAttrs.style = style;
  }

  useHead({
    htmlAttrs
  });
});
