import type { JournalSwatch } from '~~/lib/domain/journal';

const JOURNAL_SWATCH_VARS: Record<JournalSwatch, string> = {
  emerald: '--color-emerald-500',
  amber: '--color-amber-500',
  rose: '--color-rose-500',
  blue: '--color-blue-500',
  violet: '--color-violet-500',
  cyan: '--color-cyan-500',
  lime: '--color-lime-500',
  orange: '--color-orange-500',
  pink: '--color-pink-500'
};

export const journalSwatchCssVar = (swatch: JournalSwatch) => JOURNAL_SWATCH_VARS[swatch];

export const journalDotStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `var(${journalSwatchCssVar(swatch)})`
});

export const journalSelectedStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 18%, var(--habit-modal-flat-bg))`,
  borderColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 58%, var(--ui-border))`,
  color: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 78%, var(--ui-text))`
});

export const journalOutlineStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 8%, transparent)`,
  borderColor: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 40%, transparent)`,
  color: `color-mix(in srgb, var(${journalSwatchCssVar(swatch)}) 78%, var(--ui-text))`
});
