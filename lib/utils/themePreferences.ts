export const ALLOWED_NEUTRAL_PALETTES = ['neutral', 'slate', 'gray', 'zinc', 'stone'] as const;

export type ResolvedThemeMode = 'light' | 'dark';

export const resolveThemeMode = (
  mode: string | null | undefined,
  resolved: string | null | undefined
): ResolvedThemeMode => {
  if (mode === 'dark' || mode === 'light') return mode;
  // No saved mode yet means a first load, which is dark; System without a resolved value is too.
  return resolved === 'light' ? 'light' : 'dark';
};

export const resolveNeutralPalette = (
  requested: string | null | undefined,
  themeMode: ResolvedThemeMode
) => {
  const normalized = (requested || '').trim().toLowerCase();
  const palette = ALLOWED_NEUTRAL_PALETTES.includes(normalized as (typeof ALLOWED_NEUTRAL_PALETTES)[number])
    ? normalized
    : 'neutral';

  if (themeMode === 'light' && palette === 'neutral') {
    return 'slate';
  }

  return palette;
};
