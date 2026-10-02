import type { Habit } from '~~/lib/domain/habits';

export type HabitCardTone = 'success' | 'warning' | 'error' | 'neutral';
export type HabitProgressLayout = 'single-day' | 'day-tiles';
export type HabitSectionKey = 'due-today' | 'in-progress' | 'completed' | 'behind';

export type HabitStatusKey =
  | 'completed'
  | 'on-track'
  | 'at-risk'
  | 'behind-goal'
  | 'not-logged-today'
  | 'under-cap'
  | 'open-period';

export type HabitProgressRing = {
  centerText: string | null;
  centerHint: string | null;
  showCheck: boolean;
  textTone?: HabitCardTone;
  ratio: number;
  overRatio: number;
  tone: HabitCardTone;
  excessTone: HabitCardTone;
  isOverLimit: boolean;
};

export type HabitHistoryItem = {
  key: string;
  config?: Habit['currentConfig'];
  startDate: string;
  endDate: string;
  label: string;
  tooltipTitle: string;
  tooltipDetail: string;
  actualLabel: string;
  goalLabel: string | null;
  tone: HabitCardTone;
  actualValue: number;
  hasReports: boolean;
  progress: HabitProgressDisplay;
  isCurrent: boolean;
  isUndecided?: boolean;
  isPassed: boolean;
  isInactive?: boolean;
};

export type HabitPeriodMarker = {
  key: string;
  label: string;
  dateLabel: string;
  tooltip: string;
  actualLabel: string;
  goalLabel: string | null;
  hasReport: boolean;
  tone: HabitCardTone;
  fill: number;
  overFill: number;
  isToday: boolean;
  isFuture: boolean;
  isInactive?: boolean;
};

export type HabitProgressDisplay = {
  layout: HabitProgressLayout;
  rangeLabel: string;
  summaryLabel: string;
  ring: HabitProgressRing;
  markers: HabitPeriodMarker[];
};

export type HabitHistoryVisual = 'dots' | 'bars';

export type HabitCardSummary = {
  habit: Habit;
  title: string;
  description: string | null;
  iconName: string;
  trackingLabel: string;
  cadenceLabel: string;
  streak: number;
  streakTone: HabitCardTone;
  outlineTone: HabitCardTone;
  statusKey: HabitStatusKey;
  statusLabel: string;
  statusTone: HabitCardTone;
  sortRank: number;
  needsAttention: boolean;
  sectionKey: HabitSectionKey;
  sectionLabel: string;
  sectionTone: HabitCardTone;
  surfaceTone: HabitCardTone;
  isBinaryGoal: boolean;
  hasCurrentPeriodEntries: boolean;
  progress: HabitProgressDisplay;
  historyLabel: string;
  historyCountLabel: string;
  historyPeriodLabel: string;
  historyEmpty: boolean;
  historyVisual: HabitHistoryVisual;
  historyItems: HabitHistoryItem[];
  historyHasMore: boolean;
  primaryActionLabel: string;
};
