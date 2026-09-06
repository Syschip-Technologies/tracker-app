import type { DayEntry } from '~~/lib/domain/appData';
import type { JournalSwatch } from '~~/lib/domain/journal';

export type MobileJournalEntryPresentation = 'drawer' | 'page';
export type MobileJournalEntryTab = 'summary' | 'journal' | 'media';

export type MobileJournalTagCount = {
  id: string;
  label: string;
  swatch: JournalSwatch;
  count: number;
};

export type MobileJournalStatusCount = {
  id: string;
  label: string;
  swatch: JournalSwatch;
  count: number;
};

export type MobileJournalStatusSummary = {
  id: string;
  label: string;
  total: number;
  options: MobileJournalStatusCount[];
};

export type MobileJournalMonthOverview = {
  entries: number;
  journaled: number;
  captures: number;
  topTags: MobileJournalTagCount[];
  statusSeries: MobileJournalStatusSummary[];
};

export type MobileJournalMonth = {
  key: string;
  month: number;
  year: number;
  label: string;
  days: string[];
  overview: MobileJournalMonthOverview;
  isCurrent: boolean;
  isEmpty: boolean;
};

export type MobileJournalDay = {
  dateKey: string;
  entry: DayEntry | null;
  isToday: boolean;
};
