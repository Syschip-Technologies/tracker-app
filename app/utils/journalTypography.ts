import {
  JOURNAL_FONT_SIZE_MAX,
  JOURNAL_FONT_SIZE_MIN,
  type JournalFont,
  type JournalFontSize
} from '~~/lib/domain/userPreferences';

type JournalFontSelectItem = { label: string; value: JournalFont };

export const JOURNAL_FONT_OPTIONS: JournalFontSelectItem[] = [
  { label: 'Source Sans 3', value: 'source-sans-3' },
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Inter', value: 'inter' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Figtree', value: 'figtree' },
  { label: 'Geist', value: 'geist' },
  { label: 'Calibri', value: 'calibri' },
  { label: 'Arial', value: 'arial' },
  { label: 'Georgia', value: 'georgia' },
  { label: 'Times New Roman', value: 'times-new-roman' }
];

export const JOURNAL_FONT_SIZE_OPTIONS: Array<{ label: string; value: JournalFontSize }> = Array.from(
  { length: JOURNAL_FONT_SIZE_MAX - JOURNAL_FONT_SIZE_MIN + 1 },
  (_, index) => {
    const value = JOURNAL_FONT_SIZE_MIN + index;
    return { label: `${value} px`, value };
  }
);

const JOURNAL_FONT_FAMILIES: Record<JournalFont, string> = {
  'source-sans-3': "'Source Sans 3', 'Segoe UI', Arial, sans-serif",
  'ibm-plex-sans': "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif",
  inter: "Inter, 'Segoe UI', Arial, sans-serif",
  outfit: "Outfit, 'Segoe UI', Arial, sans-serif",
  figtree: "Figtree, 'Segoe UI', Arial, sans-serif",
  geist: "Geist, 'Segoe UI', Arial, sans-serif",
  calibri: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif",
  arial: "Arial, 'Helvetica Neue', sans-serif",
  georgia: "Georgia, 'Times New Roman', serif",
  'times-new-roman': "'Times New Roman', Times, serif"
};

export function journalFontFamily(font: JournalFont): string {
  return JOURNAL_FONT_FAMILIES[font];
}
