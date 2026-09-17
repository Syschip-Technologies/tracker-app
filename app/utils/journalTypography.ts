import type { JournalFont } from '~~/lib/domain/userPreferences';

export const JOURNAL_FONT_OPTIONS: Array<{ label: string; value: JournalFont }> = [
  { label: 'Source Sans 3', value: 'source-sans-3' },
  { label: 'Calibri', value: 'calibri' },
  { label: 'Arial', value: 'arial' },
  { label: 'Georgia', value: 'georgia' },
  { label: 'Times New Roman', value: 'times-new-roman' },
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' }
];

const JOURNAL_FONT_FAMILIES: Record<JournalFont, string> = {
  'source-sans-3': "'Source Sans 3', 'Segoe UI', Arial, sans-serif",
  calibri: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif",
  arial: "Arial, 'Helvetica Neue', sans-serif",
  georgia: "Georgia, 'Times New Roman', serif",
  'times-new-roman': "'Times New Roman', Times, serif",
  'ibm-plex-sans': "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif"
};

export function journalFontFamily(font: JournalFont): string {
  return JOURNAL_FONT_FAMILIES[font];
}
