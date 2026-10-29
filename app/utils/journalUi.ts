import { isJournalPresetSwatch, type JournalPresetSwatch, type JournalSwatch } from '~~/lib/domain/journal';

const JOURNAL_SWATCH_VARS: Record<JournalPresetSwatch, string> = {
  emerald: '--color-emerald-500',
  green: '--color-green-500',
  amber: '--color-amber-500',
  yellow: '--color-yellow-500',
  rose: '--color-rose-500',
  blue: '--color-blue-500',
  violet: '--color-violet-500',
  cyan: '--color-cyan-500',
  lime: '--color-lime-500',
  orange: '--color-orange-500',
  pink: '--color-pink-500',
  red: '--color-red-500',
  teal: '--color-teal-500',
  indigo: '--color-indigo-500',
  purple: '--color-purple-500'
};

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const JOURNAL_FALLBACK_COLOR_VAR = '--ui-primary';

export const journalSwatchCssVar = (swatch: JournalSwatch) =>
  isJournalPresetSwatch(swatch) ? JOURNAL_SWATCH_VARS[swatch] : JOURNAL_FALLBACK_COLOR_VAR;

export const journalSwatchColorValue = (swatch: JournalSwatch) => {
  if (isJournalPresetSwatch(swatch)) {
    return `var(${JOURNAL_SWATCH_VARS[swatch]})`;
  }
  if (HEX_COLOR_PATTERN.test(swatch)) {
    return swatch;
  }
  return `var(${JOURNAL_FALLBACK_COLOR_VAR})`;
};

export const journalDotStyle = (swatch: JournalSwatch) => ({
  backgroundColor: journalSwatchColorValue(swatch)
});

export const journalSelectedStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 18%, var(--habit-modal-flat-bg))`,
  borderColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 58%, var(--ui-border))`,
  color: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 78%, var(--ui-text))`
});

export const journalModalSelectedStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} var(--journal-modal-fill-base-strength), var(--habit-modal-flat-bg))`,
  backgroundImage: `radial-gradient(var(--journal-modal-fill-size-x) var(--journal-modal-fill-size-y) at 50% var(--journal-modal-fill-focus-y), color-mix(in srgb, ${journalSwatchColorValue(swatch)} var(--journal-modal-fill-core-strength), transparent) 0%, color-mix(in srgb, ${journalSwatchColorValue(swatch)} var(--journal-modal-fill-mid-strength), transparent) 44%, transparent 100%)`,
  borderColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} var(--journal-modal-fill-border-strength), var(--ui-border))`,
  color: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} var(--journal-modal-fill-text-strength), var(--ui-text))`
});

export const journalOutlineStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 8%, transparent)`,
  borderColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 40%, transparent)`,
  color: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 78%, var(--ui-text))`
});

export const journalCalendarDayTintStyle = (swatch: JournalSwatch, isToday: boolean) => {
  const color = journalSwatchColorValue(swatch);
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, var(--mobile-ledger-card))`,
    borderColor: isToday
      ? 'var(--ui-primary)'
      : `color-mix(in srgb, ${color} 48%, var(--mobile-ledger-border))`,
    color: `color-mix(in srgb, ${color} 68%, var(--mobile-ledger-heading))`
  };
};
