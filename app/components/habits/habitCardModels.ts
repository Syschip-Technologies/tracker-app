import type { Habit } from '~~/lib/domain/habits';

export type HabitCardTone = 'success' | 'warning' | 'error' | 'neutral';

export type HabitStatusKey =
  | 'on-track'
  | 'at-risk'
  | 'behind-goal'
  | 'not-logged-today';

export type HabitHistoryGlyph = 'check' | 'progress' | 'cross' | 'empty' | 'inactive';

export type HabitHistoryItem = {
  key: string;
  label: string;
  tooltip: string;
  tone: HabitCardTone;
  glyph: HabitHistoryGlyph;
  fill: number;
  isAnchor: boolean;
  isCurrent: boolean;
  isInactive?: boolean;
};

export type HabitPeriodDayPill = {
  key: string;
  label: string;
  dateLabel: string;
  tooltip: string;
  tone: HabitCardTone;
  fill: number;
  isToday: boolean;
  isInactive?: boolean;
};

export type HabitProgressDisplay = {
  rangeLabel: string;
  summaryLabel: string;
  ratio: number;
  overRatio: number;
  tone: HabitCardTone;
  isOverLimit: boolean;
  showDayPills: boolean;
  dayPills: HabitPeriodDayPill[];
};

export type HabitCardSummary = {
  habit: Habit;
  title: string;
  description: string | null;
  cadenceLabel: string;
  streak: number;
  streakTone: HabitCardTone;
  statusKey: HabitStatusKey;
  statusLabel: string;
  statusTone: HabitCardTone;
  sortRank: number;
  needsAttention: boolean;
  progress: HabitProgressDisplay;
  historyLabel: string;
  historyItems: HabitHistoryItem[];
  primaryActionLabel: string;
};
