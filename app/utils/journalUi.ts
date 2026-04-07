import type { JournalSwatch } from '~~/lib/domain/journal';

export const journalSwatchCssVar = (swatch: JournalSwatch) => `--ui-color-${swatch}-500`;

export const journalDotStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `var(${journalSwatchCssVar(swatch)})`
});

export const journalSelectedStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 18%, var(--ui-bg))`,
  borderColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 42%, transparent)`,
  color: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 82%, var(--ui-text))`
});

export const journalOutlineStyle = (swatch: JournalSwatch) => ({
  backgroundColor: 'transparent',
  borderColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 32%, transparent)`,
  color: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 72%, var(--ui-text))`
});
