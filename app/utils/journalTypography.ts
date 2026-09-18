import type { JournalFont } from '~~/lib/domain/userPreferences';

type JournalFontSelectItem =
  | { type: 'label'; label: string }
  | { label: string; value: JournalFont };

export const JOURNAL_FONT_OPTIONS: JournalFontSelectItem[][] = [
  [
    { type: 'label', label: 'Body fonts' },
    { label: 'Source Sans 3', value: 'source-sans-3' },
    { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
    { label: 'Inter', value: 'inter' }
  ],
  [
    { type: 'label', label: 'Title fonts' },
    { label: 'Outfit', value: 'outfit' },
    { label: 'Figtree', value: 'figtree' },
    { label: 'Geist', value: 'geist' }
  ],
  [
    { type: 'label', label: 'Other fonts' },
    { label: 'Calibri', value: 'calibri' },
    { label: 'Arial', value: 'arial' },
    { label: 'Georgia', value: 'georgia' },
    { label: 'Times New Roman', value: 'times-new-roman' }
  ]
];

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
