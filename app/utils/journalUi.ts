import type { JournalSwatch } from '~~/lib/domain/journal';

export const journalSwatchCssVar = (swatch: JournalSwatch) => `--ui-color-${swatch}-600`;

export const journalDotStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `var(${journalSwatchCssVar(swatch)})`
});

export const journalSelectedStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 24%, var(--ui-bg))`,
  borderColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 56%, transparent)`,
  color: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 88%, var(--ui-text))`
});

export const journalOutlineStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 8%, transparent)`,
  borderColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 40%, transparent)`,
  color: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 78%, var(--ui-text))`
});
