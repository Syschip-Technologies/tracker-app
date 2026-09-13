import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import type { DayColor } from '~~/lib/domain/appData';
import { FIRST_LOAD_EXAMPLES, FIRST_LOAD_EXAMPLE_MEDIA, buildJournalExample } from '~~/lib/domain/firstLoadExamples';
import { normalizeJournalDayMetadata } from '~~/lib/domain/journal';
import { classifyMeasuredMilestoneSemantics, type Habit, type HabitEntry } from '~~/lib/domain/habits';
import { getHabitPeriodBounds, getHabitPeriodStatus } from '~~/lib/domain/habitProgress';
import { getHomeHabitStatusSummary, toHomeHabitSummaryItem } from '~~/lib/domain/homeHabits';
import {
  homePayloadSchema,
  homeHabitsSummarySchema,
  homeJournalCardSchema,
  homeActivePhaseSchema,
  getResurfacingExclusionIdentity,
  resurfacingCardPayloadSchema,
  type HomeActivePhase,
  type HomeHabitSummaryItem,
  type HomeHabitsSummary,
  type HomeJournalCard,
  type HomePayload,
  type ResurfacingCardPayload,
  type ResurfacingCandidate,
  type ResurfacingExclusionIdentity,
  type ResurfacingMedia,
  type ResurfacingLookbackKind
} from '~~/lib/domain/home';
import type { StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story';
import { formatStoryDate, isExactStoryAnniversary, isStoryPhaseDefinitelyActiveOn, type StoryDatePrecision } from '~~/lib/domain/storyDates';
import { truncateTextAtWordBoundary } from '~~/lib/utils/textExcerpt';
import { listHabitEntriesBulk, listHabits } from '~~/server/db/repositories/habits';
import { listEvents, listPhases } from '~~/server/db/repositories/story';
import { fetchUserPreferences, upsertUserPreferences } from '~~/server/db/repositories/userPreferences';
import { parseImageDimensions } from '~~/server/utils/imageDimensions';
import { readMediaBlob } from '~~/server/utils/blobMedia';
import { listRecentRetentionSourceIdentities } from './retentionActivity';
import { getDb } from '../client';
import {
  dayMedia,
  days,
  homeResurfacingDailyCache,
  homeResurfacingSuppressions,
  homeResurfacingHistory,
  homeResurfacingSeen,
  media
} from '../schema';

const dayFormatter = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fullDateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const compactNumberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const HOME_RESURFACING_CACHE_VERSION = '2026-07-17-story-source-copy-v2';
const HOME_RESURFACING_STORY_PRESENTATION_VERSION = 3;

const parseJsonColumn = (value: string | null | undefined): unknown => {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};

const HOME_RESURFACING = {
  scoreThreshold: 78,
  historyPenaltyDays: 90,
  sameCandidatePenalty: 32,
  sameSourcePenalty: 18,
  score: {
    recentDay: 128,
    recentTwoDays: 122,
    recentThreeDays: 116,
    carryForwardDay: 86,
    carryForwardTwoDays: 80,
    exactYear: 110,
    exactHalfYear: 98,
    exactWeekTest: 92,
    exactMonthTest: 94,
    exactQuarterTest: 96,
    elapsedAnniversary: 94,
    weekYear: 70,
    journalSummaryBonus: 16,
    journalBodyBonus: 8,
    mediaBonus: 18,
    eventDescriptionBonus: 8,
    phaseStartBonus: 6,
    habitMilestoneBonus: 10,
    habitStreakPreference: 16,
    habitUnitPreference: 12
  }
} as const;

const HOME_RESURFACING_ENABLE_TEMPORARY_TEST_LOOKBACKS = true;
const HOME_RESURFACING_MAX_SOURCE_MEDIA = 4;
const NARROW_RESURFACING_MAX_HABIT_REPORTS = 5000;

type DailyCacheRow = InferSelectModel<typeof homeResurfacingDailyCache>;
type HistoryRow = InferSelectModel<typeof homeResurfacingHistory>;
type DayMemorySource = {
  sourceId: string;
  sourceKind: 'journal-day' | 'media-day';
  date: string;
  summary: string;
  journalEntry: string | null;
  color: DayColor;
  media: ResurfacingCardPayload['media'];
  sourceHash: string;
};

type EventSource = {
  sourceId: string;
  date: string;
  datePrecision: StoryDatePrecision;
  dateApproximate: boolean;
  title: string;
  description: string | null;
  colorKey: string;
  media: ResurfacingCardPayload['media'];
  sourceHash: string;
};

type PhaseStartSource = {
  sourceId: string;
  date: string;
  datePrecision: StoryDatePrecision;
  dateApproximate: boolean;
  startDate: string;
  startDatePrecision: StoryDatePrecision;
  startDateApproximate: boolean;
  endDate: string | null;
  endDatePrecision: StoryDatePrecision | null;
  endDateApproximate: boolean;
  title: string;
  description: string | null;
  kind: 'phase-start';
  colorKey: string;
  media: ResurfacingCardPayload['media'];
  sourceHash: string;
};

type HabitMilestoneSource = {
  sourceId: string;
  date: string;
  headline: string;
  habitTitle: string;
  milestoneKind: 'completions' | 'streak' | 'total' | 'success-count' | 'success-streak';
  threshold: number;
  metricLabel: string;
  supportingText: string | null;
  sourceHash: string;
};

type HabitMilestonePolicy = {
  allowStreak: boolean;
  allowLogCount: boolean;
  allowCumulativeTotal: boolean;
  logCountLabelSingular: string;
  logCountLabelPlural: string;
};

type HabitMessageCategory = 'consistency' | 'magnitude' | 'initiation' | 'restraint';

const HABIT_ACHIEVEMENT_MESSAGES: Record<HabitMessageCategory, string[]> = {
  consistency: [
    'Consistency compounds, and you\'re scaling it!',
    'Quiet discipline in action!',
    'The momentum is building. You kept it alive!',
    'An unbroken chain of progress. You\'re doing great!',
    'You\'re executing consistently. Change does not go unnoticed!'
  ],
  magnitude: [
    'You\'re building leverage. The numbers reflect your focus!',
    'Pat yourself on the back. You went above and beyond!',
    'Peak output. You set a formidable standard here!'
  ],
  initiation: [
    'The baseline was established here, and that matters!',
    'You shifted the trajectory on this day. Love that!',
    'A decision turned into action. That is how it starts!',
    'The groundwork was laid right here, and you can feel it!',
    'Proof of concept. You proved it could be done!'
  ],
  restraint: [
    'You kept it in bounds, and that took real control!',
    'You held the line here. That counts!',
    'Steady and in range. Well done!',
    'You kept the limit where it needed to be!',
    'That was real restraint in action!'
  ]
};

type ResurfacingMediaItem = ResurfacingCardPayload['media'][number];
type ResurfacingMediaRow = {
  mediaId: string;
  mediaKind: ResurfacingMediaItem['mediaKind'];
  originalContentType: string | null;
  originalWidth: number | null;
  originalHeight: number | null;
  durationMs: number | null;
};

function normalizeMediaDimension(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function classifyMediaAspect(width: number | null, height: number | null): ResurfacingMediaItem['aspect'] {
  if (!width || !height) return 'landscape';
  const ratio = width / height;
  if (ratio > 1.12) return 'landscape';
  if (ratio < 0.88) return 'portrait';
  return 'square';
}

type InternalCandidate = ResurfacingCandidate & {
  exactness: 'exact' | 'non-exact';
  historyPenaltyExempt?: boolean;
};

type SeenMarker = {
  resurfacingKey: string;
  sourceKind: ResurfacingCardPayload['sourceKind'];
  sourceId: string;
};

function todayKey(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-');
}

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map((value) => Number.parseInt(value, 10));
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

function formatDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

function dayDistance(fromDate: string, toDate: string): number {
  const from = parseDateKey(fromDate).getTime();
  const to = parseDateKey(toDate).getTime();
  return Math.round((to - from) / 86_400_000);
}

function normalizeHabitDirection(direction: unknown): 'at-least' | 'at-most' {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
}

function isMissingResurfacingSeenTableError(error: unknown): boolean {
  const message = String((error as { message?: string } | null)?.message ?? '');
  return message.includes('no such table: home_resurfacing_seen');
}

function resurfacingExclusionKey(identity: ResurfacingExclusionIdentity) {
  return `${identity.sourceKind}:${identity.sourceId}`;
}

function isExcludedResurfacingSource(
  exclusions: Set<string>,
  sourceKind: ResurfacingCardPayload['sourceKind'],
  sourceId: string
) {
  const identity = getResurfacingExclusionIdentity(sourceKind, sourceId);
  return identity ? exclusions.has(resurfacingExclusionKey(identity)) : false;
}

function periodOutcomeForResurfacing(habit: Habit, status: ReturnType<typeof getHabitPeriodStatus>, forDate: string): 'success' | 'fail' | 'unresolved' {
  if (status.required == null) return 'unresolved';
  const windowClosed = status.end < forDate;
  const direction = normalizeHabitDirection(habit.currentConfig?.direction);

  if (direction === 'at-most') {
    if (status.actual > status.required) return 'fail';
    if (windowClosed && (habit.missedEntryMode !== 'neutral' || status.hasReports)) return 'success';
    return 'unresolved';
  }

  if (status.actual >= status.required) return 'success';
  if (windowClosed && (habit.missedEntryMode !== 'neutral' || status.hasReports)) return 'fail';
  return 'unresolved';
}

function addDays(dateKeyValue: string, daysToAdd: number): string {
  const date = parseDateKey(dateKeyValue);
  date.setDate(date.getDate() + daysToAdd);
  return formatDateKey(date);
}

function addMonths(dateKeyValue: string, monthsToAdd: number): string {
  const date = parseDateKey(dateKeyValue);
  const originalDay = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + monthsToAdd);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(originalDay, lastDay));
  return formatDateKey(date);
}

function anniversaryInYear(dateKeyValue: string, year: number): string {
  const [sourceYear, sourceMonth, sourceDay] = dateKeyValue.split('-').map((value) => Number.parseInt(value, 10));
  if (!sourceYear || !sourceMonth || !sourceDay) return `${year}-01-01`;
  const date = new Date(year, sourceMonth - 1, 1);
  const lastDay = new Date(year, sourceMonth, 0).getDate();
  date.setDate(Math.min(sourceDay, lastDay));
  return formatDateKey(date);
}

function yearsAgoBetween(sourceDate: string, forDate: string): number {
  return parseDateKey(forDate).getFullYear() - parseDateKey(sourceDate).getFullYear();
}

function startOfWeek(dateKeyValue: string): string {
  const date = parseDateKey(dateKeyValue);
  const weekday = date.getDay();
  const isoOffset = weekday === 0 ? 6 : weekday - 1;
  date.setDate(date.getDate() - isoOffset);
  return formatDateKey(date);
}

function endOfWeek(dateKeyValue: string): string {
  return addDays(startOfWeek(dateKeyValue), 6);
}

function hashValue(payload: unknown): string {
  const text = JSON.stringify(payload);
  let hashA = 0x811c9dc5;
  let hashB = 0x9e3779b1;

  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    hashA = Math.imul(hashA ^ code, 0x01000193);
    hashB = Math.imul(hashB ^ code, 0x85ebca6b);
  }

  const partA = (hashA >>> 0).toString(16).padStart(8, '0');
  const partB = (hashB >>> 0).toString(16).padStart(8, '0');
  return `${partA}${partB}`;
}

function trimText(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function stripMarkdownToText(value: string | null | undefined): string {
  return trimText(value)
    .replace(/!\[[^\]]*]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanSnippet(value: string, maxLength = 160): string {
  const text = trimText(value).replace(/\s+/g, ' ');
  return truncateTextAtWordBoundary(text, maxLength);
}

function excerptFromJournalEntry(journalEntry: string | null, maxLength = 280): string {
  const text = stripMarkdownToText(journalEntry);
  if (!text) return '';
  if (text.length <= maxLength) return text;

  const preferredCutoffStart = Math.max(72, Math.floor(maxLength * 0.55));
  const sentenceBoundary = text.lastIndexOf('. ', maxLength);
  if (sentenceBoundary >= preferredCutoffStart) {
    return text.slice(0, sentenceBoundary + 1).trimEnd();
  }

  const clauseBoundary = Math.max(
    text.lastIndexOf('; ', maxLength),
    text.lastIndexOf(', ', maxLength)
  );
  if (clauseBoundary >= preferredCutoffStart) {
    return `${text.slice(0, clauseBoundary).trimEnd()}…`;
  }

  return cleanSnippet(text, maxLength);
}

function hasStrongSummary(summary: string): boolean {
  const text = trimText(summary);
  if (text.length >= 20) return true;
  return text.split(/\s+/).filter(Boolean).length >= 4;
}

function hasSubstantiveJournalExcerpt(journalEntry: string | null): boolean {
  const excerpt = excerptFromJournalEntry(journalEntry, 280);
  if (excerpt.length >= 96) return true;
  return excerpt.split(/\s+/).filter(Boolean).length >= 16;
}

function dayPhotoCaptionText(summary: string, journalEntry: string | null): string {
  const safeSummary = trimText(summary);
  if (safeSummary) return cleanSnippet(safeSummary, 140);
  return excerptFromJournalEntry(journalEntry, 140);
}

function dayJournalExcerptText(journalEntry: string | null): string {
  if (!hasSubstantiveJournalExcerpt(journalEntry)) return '';
  return excerptFromJournalEntry(journalEntry, 280);
}

function formatHomeDateLabel(dateKeyValue: string): string {
  return dayFormatter.format(parseDateKey(dateKeyValue));
}

function formatFullDate(dateKeyValue: string): string {
  return fullDateFormatter.format(parseDateKey(dateKeyValue));
}

function lookbackBadge(lookbackKind: ResurfacingLookbackKind, sourceDate: string, forDate: string): string {
  if (lookbackKind === 'recent-day') return 'Yesterday';
  if (lookbackKind === 'recent-two-days') return '2 days ago';
  if (lookbackKind === 'recent-three-days') return '3 days ago';
  if (lookbackKind === 'exact-week-test') return '1 week ago';
  if (lookbackKind === 'exact-month-test') return '1 month ago';
  if (lookbackKind === 'exact-quarter-test') return '3 months ago';
  if (lookbackKind === 'exact-half-year') return '6 months ago';
  if (lookbackKind === 'week-year') {
    const yearsAgo = yearsAgoBetween(sourceDate, forDate);
    return `This week, ${yearsAgo} year${yearsAgo === 1 ? '' : 's'} ago`;
  }

  const yearsAgo = Math.max(0, yearsAgoBetween(sourceDate, forDate));
  if (lookbackKind === 'elapsed-anniversary') {
    return `${yearsAgo} year${yearsAgo === 1 ? '' : 's'} since`;
  }
  return `${yearsAgo} year${yearsAgo === 1 ? '' : 's'} ago`;
}

function buildResurfacingKey(sourceId: string, lookbackKind: ResurfacingLookbackKind, sourceDate: string, forDate: string): string {
  if (lookbackKind === 'recent-day' || lookbackKind === 'recent-two-days' || lookbackKind === 'recent-three-days') {
    return `${sourceId}:recent:${sourceDate}`;
  }

  if (lookbackKind === 'week-year') {
    return `${sourceId}:week-year:${startOfWeek(forDate)}`;
  }

  if (lookbackKind === 'exact-half-year') {
    return `${sourceId}:exact-half-year:${addMonths(sourceDate, 6)}`;
  }

  if (lookbackKind === 'exact-year' || lookbackKind === 'elapsed-anniversary') {
    const yearDate = anniversaryInYear(sourceDate, parseDateKey(forDate).getFullYear());
    return `${sourceId}:exact-year:${yearDate}`;
  }

  return `${sourceId}:${lookbackKind}:${forDate}`;
}

function isWithinInclusiveRange(dateKeyValue: string, start: string, end: string): boolean {
  return dateKeyValue >= start && dateKeyValue <= end;
}

function isFutureExactReservation(sourceDate: string, forDate: string): boolean {
  const nextWindowEnd = addDays(forDate, 7);
  const year = parseDateKey(forDate).getFullYear();
  const exactYearDate = anniversaryInYear(sourceDate, year);
  if (exactYearDate > forDate && isWithinInclusiveRange(exactYearDate, forDate, nextWindowEnd)) return true;
  const exactHalfYearDate = addMonths(sourceDate, 6);
  return exactHalfYearDate > forDate && isWithinInclusiveRange(exactHalfYearDate, forDate, nextWindowEnd);
}

function chooseDayLayout(source: DayMemorySource): ResurfacingCardPayload['layout'] {
  if (source.media.length >= 2) return 'photo-duo';
  if (source.media.length === 1) return 'photo-full-caption';
  return 'text-feature';
}

function chooseMilestoneLayout(mediaItems: ResurfacingCardPayload['media']): ResurfacingCardPayload['layout'] {
  if (mediaItems.length >= 2) return 'photo-duo';
  if (mediaItems.length === 1) return 'photo-full-caption';
  return 'story-feature';
}

function buildResurfacingMediaItem(row: ResurfacingMediaRow): ResurfacingMediaItem {
  const width = normalizeMediaDimension(row.originalWidth);
  const height = normalizeMediaDimension(row.originalHeight);
  const aspectRatio = width && height ? width / height : null;
  return {
    mediaId: row.mediaId,
    mediaKind: row.mediaKind,
    contentType: row.originalContentType,
    originalUrl: `/api/media/${row.mediaId}/display`,
    thumbUrl: `/api/media/${row.mediaId}/thumb`,
    aspect: classifyMediaAspect(width, height),
    width,
    height,
    aspectRatio,
    durationMs: typeof row.durationMs === 'number' && Number.isFinite(row.durationMs)
      ? Math.max(0, Math.round(row.durationMs))
      : null
  };
}

function buildResurfacingStoryMediaItem(item: StoryEventMediaItem): ResurfacingMediaItem {
  const width = normalizeMediaDimension(item.width);
  const height = normalizeMediaDimension(item.height);
  return {
    mediaId: item.id,
    mediaKind: item.mediaKind,
    contentType: item.originalContentType,
    originalUrl: item.originalUrl,
    thumbUrl: item.thumbUrl,
    aspect: classifyMediaAspect(width, height),
    width,
    height,
    aspectRatio: width && height ? width / height : item.aspectRatio,
    durationMs: typeof item.durationMs === 'number' && Number.isFinite(item.durationMs)
      ? Math.max(0, Math.round(item.durationMs))
      : null
  };
}

function mapStoryMediaItems(items: StoryEventMediaItem[]): ResurfacingCardPayload['media'] {
  return items.slice(0, HOME_RESURFACING_MAX_SOURCE_MEDIA).map(buildResurfacingStoryMediaItem);
}

function appendMediaItem(
  bucket: Map<string, ResurfacingCardPayload['media']>,
  key: string,
  item: ResurfacingMediaItem
) {
  const items = bucket.get(key) ?? [];
  if (items.some((existing) => existing.mediaId === item.mediaId)) return;
  if (items.length >= HOME_RESURFACING_MAX_SOURCE_MEDIA) return;
  items.push(item);
  bucket.set(key, items);
}

function scoreBaseForLookbackKind(lookbackKind: ResurfacingLookbackKind): number {
  if (lookbackKind === 'recent-day') return HOME_RESURFACING.score.recentDay;
  if (lookbackKind === 'recent-two-days') return HOME_RESURFACING.score.recentTwoDays;
  if (lookbackKind === 'recent-three-days') return HOME_RESURFACING.score.recentThreeDays;
  if (lookbackKind === 'week-year') return HOME_RESURFACING.score.weekYear;
  if (lookbackKind === 'exact-half-year') return HOME_RESURFACING.score.exactHalfYear;
  if (lookbackKind === 'exact-week-test') return HOME_RESURFACING.score.exactWeekTest;
  if (lookbackKind === 'exact-month-test') return HOME_RESURFACING.score.exactMonthTest;
  if (lookbackKind === 'exact-quarter-test') return HOME_RESURFACING.score.exactQuarterTest;
  if (lookbackKind === 'elapsed-anniversary') return HOME_RESURFACING.score.elapsedAnniversary;
  return HOME_RESURFACING.score.exactYear;
}

function scoreDaySource(source: DayMemorySource, lookbackKind: ResurfacingLookbackKind): number {
  const text = source.media.length > 0
    ? dayPhotoCaptionText(source.summary, source.journalEntry)
    : dayJournalExcerptText(source.journalEntry);
  let score = scoreBaseForLookbackKind(lookbackKind);

  if (hasStrongSummary(source.summary)) score += HOME_RESURFACING.score.journalSummaryBonus;
  else if (trimText(source.journalEntry).length > 0) score += HOME_RESURFACING.score.journalBodyBonus;
  if (source.media.length > 0) score += HOME_RESURFACING.score.mediaBonus;
  if (!text) score -= 24;
  return score;
}

function formatCadenceUnit(unit: string, interval: number): string {
  const base = unit === 'week' ? 'week' : unit === 'month' ? 'month' : 'day';
  return interval === 1 ? base : `${interval} ${base}s`;
}

function formatCadenceLabel(habit: Habit): string {
  const config = habit.currentConfig;
  if (!config) return 'Flexible';

  const cadence = (() => {
    if (config.trackingMode === 'boolean' && config.boolean) {
      return {
        unit: config.boolean.unit || 'day',
        interval: config.boolean.interval || 1
      };
    }

    if (config.trackingMode === 'measured' && config.measured) {
      return {
        unit: config.measured.cadenceUnit || 'day',
        interval: config.measured.cadenceInterval || 1
      };
    }

    return null;
  })();

  if (!cadence) return 'Flexible';
  if (cadence.interval <= 1 && cadence.unit === 'day') return 'Daily';
  if (cadence.interval <= 1 && cadence.unit === 'week') return 'Weekly';
  if (cadence.interval <= 1 && cadence.unit === 'month') return 'Monthly';
  return `Every ${formatCadenceUnit(cadence.unit, cadence.interval)}`;
}

function isPositiveHabitEntry(entry: HabitEntry): boolean {
  if (entry.valueCount != null) return entry.valueCount > 0;
  if (entry.valueNumber != null) return entry.valueNumber > 0;
  if (entry.valueParts) return Object.values(entry.valueParts).some((value) => (value ?? 0) > 0);
  return false;
}

function milestoneThresholds(): number[] {
  return [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
}

function safeMeasuredUnit(habit: Habit): string | null {
  const measured = habit.currentConfig?.measured;
  if (!measured) return null;
  return trimText(measured.goalUnit || measured.unit || measured.timeFormat || '') || null;
}

function habitCadenceDescriptor(habit: Habit): { singular: string; plural: string; isDaily: boolean } {
  const config = habit.currentConfig;
  if (!config) return { singular: 'period', plural: 'periods', isDaily: false };

  let unit: 'day' | 'week' | 'month' = 'day';
  let interval = 1;

  if (config.trackingMode === 'boolean' && config.boolean) {
    unit = config.boolean.unit || 'day';
    interval = config.boolean.interval || 1;
  } else if (config.trackingMode === 'measured' && config.measured) {
    unit = config.measured.cadenceUnit || 'day';
    interval = config.measured.cadenceInterval || 1;
  }

  if (interval === 1 && unit === 'day') return { singular: 'day', plural: 'days', isDaily: true };
  if (interval === 1 && unit === 'week') return { singular: 'week', plural: 'weeks', isDaily: false };
  if (interval === 1 && unit === 'month') return { singular: 'month', plural: 'months', isDaily: false };
  return { singular: 'period', plural: 'periods', isDaily: false };
}

function isSingleCheckAvoidHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  return Boolean(
    config?.trackingMode === 'boolean'
      && config.boolean
      && config.boolean.oncePerDay
      && (config.boolean.count || 1) === 1
      && (config.boolean.interval || 1) === 1
      && (config.boolean.unit || 'day') === 'day'
      && normalizeHabitDirection(config.direction) === 'at-most'
  );
}

function atMostSuccessCountLabel(habit: Habit): string {
  const cadence = habitCadenceDescriptor(habit);
  if (isSingleCheckAvoidHabit(habit)) return 'clear days';
  return `${cadence.plural} within limit`;
}

function atMostSuccessStreakLabel(habit: Habit): string {
  if (isSingleCheckAvoidHabit(habit)) return 'clear days in a row';
  return `${habitCadenceDescriptor(habit).plural} on target in a row`;
}

function scalarValueForEntry(habit: Habit, entry: HabitEntry): number {
  const measured = habit.currentConfig?.measured;
  if (!measured) return entry.valueCount ?? entry.valueNumber ?? 0;
  if (measured.category === 'time') {
    if (entry.valueNumber != null) return entry.valueNumber;
    if (entry.valueParts) {
      return (entry.valueParts.hh ?? 0) * 3600 + (entry.valueParts.mm ?? 0) * 60 + (entry.valueParts.ss ?? 0);
    }
    return 0;
  }
  if (measured.category === 'count') return entry.valueCount ?? 0;
  return entry.valueNumber ?? 0;
}

function habitMilestonePolicyFor(habit: Habit): HabitMilestonePolicy {
  const config = habit.currentConfig;
  if (!config) {
    return {
      allowStreak: false,
      allowLogCount: true,
      allowCumulativeTotal: false,
      logCountLabelSingular: 'check-in',
      logCountLabelPlural: 'check-ins'
    };
  }

  if (config.trackingMode === 'boolean') {
    const isOncePerDay = Boolean(config.boolean?.oncePerDay);
    return {
      allowStreak: isOncePerDay,
      allowLogCount: !isOncePerDay,
      allowCumulativeTotal: false,
      logCountLabelSingular: 'check-in',
      logCountLabelPlural: 'check-ins'
    };
  }

  const measuredSemantics = classifyMeasuredMilestoneSemantics(config.measured);
  return {
    allowStreak: false,
    allowLogCount: measuredSemantics !== 'cumulative-total',
    allowCumulativeTotal: measuredSemantics === 'cumulative-total',
    logCountLabelSingular: 'check-in',
    logCountLabelPlural: 'check-ins'
  };
}

function buildAtLeastHabitMilestoneSources(
  habit: Habit,
  entries: HabitEntry[]
): HabitMilestoneSource[] {
  const thresholds = milestoneThresholds();
  const results: HabitMilestoneSource[] = [];
  if (!entries.length) return results;

  let completionCount = 0;
  let totalScalar = 0;
  let streak = 0;
  let streakThresholdIndex = 0;
  let completionThresholdIndex = 0;
  let totalThresholdIndex = 0;
  let previousDate: string | null = null;
  const milestonePolicy = habitMilestonePolicyFor(habit);
  const measuredUnit = safeMeasuredUnit(habit);

  for (const entry of entries) {
    if (!isPositiveHabitEntry(entry)) {
      streak = 0;
      previousDate = entry.entryDate;
      continue;
    }

    completionCount += 1;
    totalScalar += scalarValueForEntry(habit, entry);

    if (milestonePolicy.allowStreak) {
      if (previousDate && addDays(previousDate, 1) === entry.entryDate) streak += 1;
      else streak = 1;
    }

    while (milestonePolicy.allowLogCount && completionThresholdIndex < thresholds.length && completionCount >= thresholds[completionThresholdIndex]) {
      const threshold = thresholds[completionThresholdIndex];
      results.push({
        sourceId: `habit:${habit.id}:completions:${threshold}:${entry.entryDate}`,
        date: entry.entryDate,
        headline: compactNumberFormatter.format(threshold),
        habitTitle: habit.title,
        milestoneKind: 'completions',
        threshold,
        metricLabel: threshold === 1 ? milestonePolicy.logCountLabelSingular : milestonePolicy.logCountLabelPlural,
        supportingText: habit.title,
        sourceHash: hashValue([habit.id, 'completions', threshold, entry.entryDate, completionCount])
      });
      completionThresholdIndex += 1;
    }

    while (milestonePolicy.allowStreak && streakThresholdIndex < thresholds.length && streak >= thresholds[streakThresholdIndex]) {
      const threshold = thresholds[streakThresholdIndex];
      results.push({
        sourceId: `habit:${habit.id}:streak:${threshold}:${entry.entryDate}`,
        date: entry.entryDate,
        headline: compactNumberFormatter.format(threshold),
        habitTitle: habit.title,
        milestoneKind: 'streak',
        threshold,
        metricLabel: 'day streak',
        supportingText: habit.title,
        sourceHash: hashValue([habit.id, 'streak', threshold, entry.entryDate, streak])
      });
      streakThresholdIndex += 1;
    }

    while (milestonePolicy.allowCumulativeTotal && measuredUnit && totalThresholdIndex < thresholds.length && totalScalar >= thresholds[totalThresholdIndex]) {
      const threshold = thresholds[totalThresholdIndex];
      results.push({
        sourceId: `habit:${habit.id}:total:${threshold}:${entry.entryDate}`,
        date: entry.entryDate,
        headline: compactNumberFormatter.format(threshold),
        habitTitle: habit.title,
        milestoneKind: 'total',
        threshold,
        metricLabel: measuredUnit,
        supportingText: habit.title,
        sourceHash: hashValue([habit.id, 'total', threshold, entry.entryDate, totalScalar])
      });
      totalThresholdIndex += 1;
    }

    previousDate = entry.entryDate;
  }

  return results;
}

function buildAtMostHabitMilestoneSources(
  habit: Habit,
  entries: HabitEntry[],
  forDate: string
): HabitMilestoneSource[] {
  const thresholds = milestoneThresholds();
  const results: HabitMilestoneSource[] = [];
  const lastEligibleDate = addDays(forDate, -1);
  if (habit.startDate > lastEligibleDate) return results;

  let cursor = habit.startDate;
  let successCount = 0;
  let successStreak = 0;
  let successCountThresholdIndex = 0;
  let successStreakThresholdIndex = 0;

  for (let guard = 0; guard < 4000; guard += 1) {
    if (cursor > lastEligibleDate) break;

    const bounds = getHabitPeriodBounds(habit, cursor);
    const effectiveEnd = bounds.end > lastEligibleDate ? lastEligibleDate : bounds.end;
    const status = getHabitPeriodStatus(habit, entries, effectiveEnd);
    const outcome = periodOutcomeForResurfacing(habit, status, forDate);

    if (outcome === 'success') {
      successCount += 1;
      successStreak += 1;

      while (successCountThresholdIndex < thresholds.length && successCount >= thresholds[successCountThresholdIndex]) {
        const threshold = thresholds[successCountThresholdIndex];
        results.push({
          sourceId: `habit:${habit.id}:success-count:${threshold}:${effectiveEnd}`,
          date: effectiveEnd,
          headline: compactNumberFormatter.format(threshold),
          habitTitle: habit.title,
          milestoneKind: 'success-count',
          threshold,
          metricLabel: atMostSuccessCountLabel(habit),
          supportingText: habit.title,
          sourceHash: hashValue([habit.id, 'success-count', threshold, effectiveEnd, successCount])
        });
        successCountThresholdIndex += 1;
      }

      while (successStreakThresholdIndex < thresholds.length && successStreak >= thresholds[successStreakThresholdIndex]) {
        const threshold = thresholds[successStreakThresholdIndex];
        results.push({
          sourceId: `habit:${habit.id}:success-streak:${threshold}:${effectiveEnd}`,
          date: effectiveEnd,
          headline: compactNumberFormatter.format(threshold),
          habitTitle: habit.title,
          milestoneKind: 'success-streak',
          threshold,
          metricLabel: atMostSuccessStreakLabel(habit),
          supportingText: habit.title,
          sourceHash: hashValue([habit.id, 'success-streak', threshold, effectiveEnd, successStreak])
        });
        successStreakThresholdIndex += 1;
      }
    } else {
      successStreak = 0;
    }

    cursor = addDays(bounds.end, 1);
  }

  return results;
}

function buildHabitMilestoneSources(habits: Habit[], entriesByHabitId: Record<string, HabitEntry[]>, forDate: string): HabitMilestoneSource[] {
  const results: HabitMilestoneSource[] = [];

  for (const habit of habits) {
    const entries = (entriesByHabitId[habit.id] || []).slice().sort((left, right) => left.entryDate.localeCompare(right.entryDate));
    if (!entries.length && habit.missedEntryMode !== 'not-done') continue;

    const direction = normalizeHabitDirection(habit.currentConfig?.direction);
    const items = direction === 'at-most'
      ? buildAtMostHabitMilestoneSources(habit, entries, forDate)
      : buildAtLeastHabitMilestoneSources(habit, entries);
    results.push(...items);
  }

  return results;
}

function isMajorHabitMilestone(source: HabitMilestoneSource): boolean {
  if (source.milestoneKind === 'streak' || source.milestoneKind === 'success-streak') return source.threshold >= 50;
  return source.threshold >= 100;
}

export function habitAchievementsForWindow(
  habits: Habit[],
  entriesByHabitId: Record<string, HabitEntry[]>,
  start: string,
  endExclusive: string
) {
  return buildHabitMilestoneSources(habits, entriesByHabitId, endExclusive)
    .filter(source => source.date >= start && source.date < endExclusive)
    .map(source => ({
      sourceId: source.sourceId,
      date: source.date,
      headline: source.headline,
      habitTitle: source.habitTitle,
      metricLabel: habitAchievementLabel(source)
    }));
}

function recentHabitLookbacksForSource(sourceDate: string, forDate: string, hasBeenSeen: boolean): ResurfacingLookbackKind[] {
  if (sourceDate === addDays(forDate, -1)) return ['recent-day'];
  if (sourceDate === addDays(forDate, -2) && !hasBeenSeen) return ['recent-two-days'];
  return [];
}

function habitAchievementLabel(source: HabitMilestoneSource): string {
  if (source.milestoneKind === 'streak') return 'completed days in a row';
  if (source.milestoneKind === 'success-streak' || source.milestoneKind === 'success-count') return source.metricLabel;
  if (source.milestoneKind === 'total') return `${source.metricLabel} logged`;
  return source.metricLabel;
}

function habitAchievementMessage(source: HabitMilestoneSource, lookbackKind: ResurfacingLookbackKind): string {
  const category: HabitMessageCategory = source.milestoneKind === 'success-streak' || source.milestoneKind === 'success-count'
    ? 'restraint'
    : source.milestoneKind === 'streak'
    ? 'consistency'
    : source.threshold <= 20
      ? 'initiation'
      : source.milestoneKind === 'total'
        ? 'magnitude'
        : 'consistency';

  const pool = HABIT_ACHIEVEMENT_MESSAGES[category];
  const hash = hashValue([source.sourceId, source.date, source.threshold, lookbackKind, category]);
  const index = Number.parseInt(hash.slice(0, 8), 16) % pool.length;
  return pool[index] ?? pool[0] ?? 'Nice work.';
}

function habitMilestonePreferenceBonus(source: HabitMilestoneSource): number {
  if (source.milestoneKind === 'streak' || source.milestoneKind === 'success-streak') return HOME_RESURFACING.score.habitStreakPreference;
  if (source.milestoneKind === 'total') return HOME_RESURFACING.score.habitUnitPreference;
  return 0;
}

function buildJournalCandidate(source: DayMemorySource, forDate: string, lookbackKind: ResurfacingLookbackKind, exactness: 'exact' | 'non-exact'): InternalCandidate | null {
  const layout = chooseDayLayout(source);
  const photoCaption = dayPhotoCaptionText(source.summary, source.journalEntry);
  const journalExcerpt = dayJournalExcerptText(source.journalEntry);

  if ((layout === 'photo-full-caption' || layout === 'photo-duo') && !photoCaption) return null;
  if (layout === 'text-feature' && !journalExcerpt) return null;

  const card = resurfacingCardPayloadSchema.parse({
    candidateKey: `${source.sourceId}:${lookbackKind}:${forDate}`,
    resurfacingKey: buildResurfacingKey(source.sourceId, lookbackKind, source.date, forDate),
    sourceKind: source.sourceKind,
    sourceId: source.sourceId,
    sourceDate: source.date,
    lookbackKind,
    dateLabel: formatFullDate(source.date),
    badge: lookbackBadge(lookbackKind, source.date, forDate),
    headline: formatFullDate(source.date),
    snippet: layout === 'text-feature' ? null : photoCaption,
    longText: layout === 'text-feature' ? journalExcerpt : null,
    supportingText: null,
    layout,
    media: source.media
  });

  return {
    candidateKey: card.candidateKey,
    sourceKind: source.sourceKind,
    sourceId: source.sourceId,
    sourceDate: source.date,
    exactDate: lookbackKind === 'week-year' ? anniversaryInYear(source.date, parseDateKey(forDate).getFullYear()) : forDate,
    lookbackKind,
    score: scoreDaySource(source, lookbackKind),
    sourceHash: source.sourceHash,
    card,
    exactness
  };
}

function buildEventCandidate(source: EventSource, forDate: string, lookbackKind: ResurfacingLookbackKind, exactness: 'exact' | 'non-exact'): InternalCandidate {
  const narrative = trimText(source.description);
  const scoreBase = scoreBaseForLookbackKind(lookbackKind);
  const layout = chooseMilestoneLayout(source.media);

  const card = resurfacingCardPayloadSchema.parse({
    candidateKey: `${source.sourceId}:${lookbackKind}:${forDate}`,
    resurfacingKey: buildResurfacingKey(source.sourceId, lookbackKind, source.date, forDate),
    sourceKind: 'story-event',
    sourceId: source.sourceId,
    sourceDate: source.date,
    lookbackKind,
    dateLabel: formatFullDate(source.date),
    badge: lookbackBadge(lookbackKind, source.date, forDate),
    headline: source.title,
    snippet: null,
    longText: null,
    supportingText: narrative || null,
    layout,
    media: source.media,
    accentColorKey: source.colorKey,
    storyDetails: {
      kind: 'event',
      eventDate: source.date,
      eventDatePrecision: source.datePrecision,
      eventDateApproximate: source.dateApproximate
    },
    presentationVersion: HOME_RESURFACING_STORY_PRESENTATION_VERSION
  });

  return {
    candidateKey: card.candidateKey,
    sourceKind: 'story-event',
    sourceId: source.sourceId,
    sourceDate: source.date,
    exactDate: lookbackKind === 'week-year' ? anniversaryInYear(source.date, parseDateKey(forDate).getFullYear()) : forDate,
    lookbackKind,
    score: scoreBase + (trimText(source.description) ? HOME_RESURFACING.score.eventDescriptionBonus : 0),
    sourceHash: source.sourceHash,
    card,
    exactness
  };
}

function buildPhaseStartCandidate(source: PhaseStartSource, forDate: string, lookbackKind: ResurfacingLookbackKind, exactness: 'exact' | 'non-exact'): InternalCandidate {
  const narrative = trimText(source.description);
  const card = resurfacingCardPayloadSchema.parse({
    candidateKey: `${source.sourceId}:${lookbackKind}:${forDate}`,
    resurfacingKey: buildResurfacingKey(source.sourceId, lookbackKind, source.date, forDate),
    sourceKind: 'phase-start',
    sourceId: source.sourceId,
    sourceDate: source.date,
    lookbackKind,
    dateLabel: formatStoryDate({ date: source.date, precision: source.datePrecision, approximate: source.dateApproximate }),
    badge: lookbackBadge(lookbackKind, source.date, forDate),
    headline: source.title,
    snippet: null,
    longText: null,
    supportingText: narrative ? cleanSnippet(narrative, 120) : null,
    layout: chooseMilestoneLayout(source.media),
    media: source.media,
    accentColorKey: source.colorKey,
    storyDetails: {
      kind: 'phase',
      startDate: source.startDate,
      startDatePrecision: source.startDatePrecision,
      startDateApproximate: source.startDateApproximate,
      endDate: source.endDate,
      endDatePrecision: source.endDatePrecision,
      endDateApproximate: source.endDateApproximate
    },
    presentationVersion: HOME_RESURFACING_STORY_PRESENTATION_VERSION
  });

  return {
    candidateKey: card.candidateKey,
    sourceKind: 'phase-start',
    sourceId: source.sourceId,
    sourceDate: source.date,
    exactDate: lookbackKind === 'week-year' ? anniversaryInYear(source.date, parseDateKey(forDate).getFullYear()) : forDate,
    lookbackKind,
    score: scoreBaseForLookbackKind(lookbackKind) + HOME_RESURFACING.score.phaseStartBonus,
    sourceHash: source.sourceHash,
    card,
    exactness
  };
}

function buildHabitCandidate(source: HabitMilestoneSource, forDate: string, lookbackKind: ResurfacingLookbackKind, exactness: 'exact' | 'non-exact'): InternalCandidate {
  const card = resurfacingCardPayloadSchema.parse({
    candidateKey: `${source.sourceId}:${lookbackKind}:${forDate}`,
    resurfacingKey: buildResurfacingKey(source.sourceId, lookbackKind, source.date, forDate),
    sourceKind: 'habit-milestone',
    sourceId: source.sourceId,
    sourceDate: source.date,
    lookbackKind,
    dateLabel: formatFullDate(source.date),
    badge: lookbackBadge(lookbackKind, source.date, forDate),
    headline: source.headline,
    snippet: habitAchievementLabel(source),
    longText: habitAchievementMessage(source, lookbackKind),
    supportingText: source.habitTitle,
    layout: 'habit-metric',
    media: []
  });

  return {
    candidateKey: card.candidateKey,
    sourceKind: 'habit-milestone',
    sourceId: source.sourceId,
    sourceDate: source.date,
    exactDate: lookbackKind === 'week-year' ? anniversaryInYear(source.date, parseDateKey(forDate).getFullYear()) : forDate,
    lookbackKind,
    score: scoreBaseForLookbackKind(lookbackKind) + HOME_RESURFACING.score.habitMilestoneBonus + habitMilestonePreferenceBonus(source),
    sourceHash: source.sourceHash,
    card,
    exactness
  };
}

async function loadPastDaySources(
  userId: string,
  forDate: string,
  options: { sourceMonthDays?: readonly string[]; limit?: number } = {}
): Promise<DayMemorySource[]> {
  const db = getDb();
  const sourceDateFilter = options.sourceMonthDays?.length
    ? sql`substr(${days.date}, 6, 5) IN (${sql.join(options.sourceMonthDays.map(value => sql`${value}`), sql`,`)})`
    : undefined;
  const dayRows = await db
    .select({
      date: days.date,
      text: days.text,
      journalEntry: days.journalEntry,
      color: days.color,
      updatedAt: days.updatedAt,
      mediaCount: sql<number>`count(${dayMedia.mediaId})`
    })
    .from(days)
    .leftJoin(dayMedia, and(eq(dayMedia.userId, days.userId), eq(dayMedia.dayDate, days.date)))
    .where(and(eq(days.userId, userId), lt(days.date, forDate), sourceDateFilter))
    .groupBy(days.date, days.text, days.journalEntry, days.color, days.updatedAt)
    .orderBy(desc(days.date))
    .limit(options.limit ?? -1)
    .all() as Array<{
      date: string;
      text: string;
      journalEntry: string | null;
      color: DayColor;
      updatedAt: string;
      mediaCount: number;
    }>;

  const mediaRows = await db
    .select({
      dayDate: dayMedia.dayDate,
      mediaId: media.id,
      mediaKind: media.mediaKind,
      originalContentType: media.originalContentType,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight,
      durationMs: media.durationMs
    })
    .from(dayMedia)
    .innerJoin(media, and(eq(dayMedia.userId, media.userId), eq(dayMedia.mediaId, media.id)))
    .where(and(
      eq(dayMedia.userId, userId),
      lt(dayMedia.dayDate, forDate),
      sql`EXISTS (SELECT 1 FROM media_storage_objects original
        WHERE original.user_id=${media.userId} AND original.media_id=${media.id}
          AND original.role='original' AND original.status='stored')`,
      sql`EXISTS (SELECT 1 FROM media_storage_objects preview
        WHERE preview.user_id=${media.userId} AND preview.media_id=${media.id}
          AND preview.role='preview' AND preview.status='stored')`,
      options.sourceMonthDays ? inArray(dayMedia.dayDate, dayRows.map(row => row.date)) : undefined
    ))
    .orderBy(asc(dayMedia.dayDate), asc(dayMedia.sortOrder), asc(dayMedia.createdAt))
    .limit(options.limit ? options.limit * HOME_RESURFACING_MAX_SOURCE_MEDIA : -1)
    .all() as Array<{
      dayDate: string;
      mediaId: string;
      mediaKind: ResurfacingMediaItem['mediaKind'];
      originalContentType: string | null;
      originalWidth: number | null;
      originalHeight: number | null;
      durationMs: number | null;
    }>;

  const mediaByDay = new Map<string, ResurfacingCardPayload['media']>();
  for (const row of mediaRows) {
    appendMediaItem(mediaByDay, row.dayDate, buildResurfacingMediaItem(row));
  }

  const sources: DayMemorySource[] = [];
  for (const row of dayRows) {
    const hasSummary = trimText(row.text).length > 0;
    const hasJournalEntry = trimText(row.journalEntry).length > 0;
    const mediaForDay = mediaByDay.get(row.date) ?? [];
    if (!hasSummary && !hasJournalEntry && mediaForDay.length === 0) continue;

    const sourceHash = hashValue([
      row.date,
      row.updatedAt,
      row.text,
      row.journalEntry,
      row.mediaCount,
      mediaForDay.map((item) => item.mediaId)
    ]);
    sources.push({
      sourceId: `day:${row.date}`,
      sourceKind: mediaForDay.length > 0 ? 'media-day' : 'journal-day',
      date: row.date,
      summary: row.text,
      journalEntry: row.journalEntry,
      color: row.color,
      media: mediaForDay,
      sourceHash
    });
  }

  return sources;
}

async function loadTodayJournalCard(userId: string, forDate: string): Promise<HomeJournalCard> {
  const db = getDb();
  const row = await db
    .select({
      date: days.date,
      text: days.text,
      journalEntry: days.journalEntry,
      color: days.color,
      statusSelectionsJson: days.statusSelectionsJson,
      tagIdsJson: days.tagIdsJson,
      mediaCount: sql<number>`count(${dayMedia.mediaId})`
    })
    .from(days)
    .leftJoin(dayMedia, and(eq(dayMedia.userId, days.userId), eq(dayMedia.dayDate, days.date)))
    .where(and(eq(days.userId, userId), eq(days.date, forDate)))
    .groupBy(days.date, days.text, days.journalEntry, days.color, days.statusSelectionsJson, days.tagIdsJson)
    .get() as {
      date: string;
      text: string;
      journalEntry: string | null;
      color: DayColor;
      statusSelectionsJson: string | null;
      tagIdsJson: string | null;
      mediaCount: number;
    } | undefined;

  const metadata = normalizeJournalDayMetadata({
    color: row?.color ?? 'neutral',
    statusSelections: parseJsonColumn(row?.statusSelectionsJson),
    tagIds: parseJsonColumn(row?.tagIdsJson)
  });

  return homeJournalCardSchema.parse({
    date: forDate,
    weekdayLabel: parseDateKey(forDate).toLocaleDateString('en-US', { weekday: 'long' }),
    dateLabel: formatHomeDateLabel(forDate),
    color: metadata.color,
    summary: row?.text ?? '',
    journalEntry: row?.journalEntry ?? null,
    statusSelections: metadata.statusSelections,
    tagIds: metadata.tagIds,
    mediaCount: row?.mediaCount ?? 0,
    hasJournalEntry: trimText(row?.journalEntry).length > 0
  });
}

function activePhasesForDate(phases: StoryPhase[], forDate: string): HomeActivePhase[] {
  return phases
    .filter((phase) => isStoryPhaseDefinitelyActiveOn(phase, forDate))
    .sort((left, right) => right.startDate.localeCompare(left.startDate) || left.title.localeCompare(right.title))
    .map((active) => homeActivePhaseSchema.parse({
      id: active.id,
      title: active.title,
      startDate: active.startDate,
      startDatePrecision: active.startDatePrecision,
      startDateApproximate: active.startDateApproximate,
      endDate: active.endDate ?? null,
      endDatePrecision: active.endDatePrecision,
      endDateApproximate: active.endDateApproximate,
      colorKey: active.colorKey,
      label: `${active.title} · ${formatStoryDate({ date: active.startDate, precision: active.startDatePrecision, approximate: active.startDateApproximate })}${active.endDate
        ? ` - ${formatStoryDate({ date: active.endDate, precision: active.endDatePrecision, approximate: active.endDateApproximate })}`
        : ' - Present'}`
    }));
}

function buildHomeHabitsSummary(habits: Habit[], entriesByHabitId: Record<string, HabitEntry[]>, forDate: string): HomeHabitsSummary {
  const activeHabits = habits.filter((habit) => !habit.archivedAt);
  const items: HomeHabitSummaryItem[] = activeHabits.map((habit) => {
    const entries = entriesByHabitId[habit.id] || [];
    const status = getHomeHabitStatusSummary(habit, entries, forDate);
    return toHomeHabitSummaryItem(habit, entries, forDate, formatCadenceLabel(habit), status);
  });

  const dueToday = items.filter((item) => item.bucket === 'due-today');
  const inProgress = items.filter((item) => item.bucket === 'in-progress');
  const completed = items.filter((item) => item.bucket === 'completed');
  const behind = items.filter((item) => item.bucket === 'behind');

  return homeHabitsSummarySchema.parse({
    totalCount: activeHabits.length,
    dueTodayCount: dueToday.length,
    inProgressCount: inProgress.length,
    completedCount: completed.length,
    behindCount: behind.length,
    dueToday,
    inProgress,
    completed,
    behind
  });
}

function hasJournalCardContent(journal: HomeJournalCard): boolean {
  return (
    trimText(journal.summary).length > 0
    || trimText(journal.journalEntry).length > 0
    || Object.keys(journal.statusSelections ?? {}).length > 0
    || (journal.tagIds?.length ?? 0) > 0
    || journal.mediaCount > 0
  );
}

async function hasAnyJournalContent(userId: string): Promise<boolean> {
  const db = getDb();
  const row = await db
    .select({
      value: sql<number>`1`
    })
    .from(days)
    .leftJoin(dayMedia, and(eq(dayMedia.userId, days.userId), eq(dayMedia.dayDate, days.date)))
    .where(and(
      eq(days.userId, userId),
      sql`(
        length(trim(coalesce(${days.text}, ''))) > 0
        OR length(trim(coalesce(${days.journalEntry}, ''))) > 0
        OR coalesce(${days.statusSelectionsJson}, '{}') <> '{}'
        OR coalesce(${days.tagIdsJson}, '[]') <> '[]'
        OR ${dayMedia.mediaId} IS NOT NULL
      )`
    ))
    .limit(1)
    .get() as { value: number } | undefined;

  return !!row;
}

function toExampleResurfacingMedia(item: typeof FIRST_LOAD_EXAMPLE_MEDIA.resurfacing1): ResurfacingMedia {
  return {
    mediaId: item.id,
    mediaKind: item.mediaKind,
    contentType: item.contentType,
    originalUrl: item.originalUrl,
    thumbUrl: item.thumbUrl,
    aspect: item.aspect,
    width: null,
    height: null,
    aspectRatio: null,
    durationMs: null
  };
}

function buildExampleResurfacingCard(firstLoadedDate: string): ResurfacingCardPayload {
  const sourceDate = addMonths(firstLoadedDate, -12);
  const sourceDateLabel = formatFullDate(sourceDate);

  return resurfacingCardPayloadSchema.parse({
    candidateKey: `example-resurfacing:${firstLoadedDate}`,
    resurfacingKey: `example-resurfacing:${firstLoadedDate}`,
    sourceKind: 'media-day',
    sourceId: 'example-resurfacing',
    sourceDate,
    lookbackKind: 'exact-year',
    dateLabel: sourceDateLabel,
    badge: '1 year ago',
    headline: sourceDateLabel,
    snippet: "First date with Tyler. It was really warm and comfortable. Before I knew it, 3 hours had passed and I still didn't want to leave.",
    longText: null,
    supportingText: null,
    layout: 'photo-full-caption',
    media: [toExampleResurfacingMedia(FIRST_LOAD_EXAMPLE_MEDIA.resurfacing1)]
  });
}

function exactLookbacksForSource(sourceDate: string, forDate: string): ResurfacingLookbackKind[] {
  const result: ResurfacingLookbackKind[] = [];
  const currentYear = parseDateKey(forDate).getFullYear();
  if (sourceDate < forDate && anniversaryInYear(sourceDate, currentYear) === forDate && currentYear > parseDateKey(sourceDate).getFullYear()) {
    result.push('exact-year');
  }
  if (sourceDate < forDate && addMonths(sourceDate, 6) === forDate) {
    result.push('exact-half-year');
  }
  return result;
}

/** Bound source reads to dates that can produce one of the supported lookbacks.
 * Month/day matching retains anniversaries across account history without
 * hydrating unrelated Story records or media. */
function resurfacingSourceMonthDays(forDate: string) {
  const weekStart = startOfWeek(forDate);
  const candidates = [
    ...Array.from({ length: 7 }, (_, offset) => addDays(weekStart, offset)),
    addDays(forDate, -1),
    addDays(forDate, -2),
    addDays(forDate, -3),
    addDays(forDate, -7),
    addMonths(forDate, -1),
    addMonths(forDate, -3),
    addMonths(forDate, -6)
  ];
  const monthDays = new Set(candidates.map(value => value.slice(5)));
  if (monthDays.has('02-28')) monthDays.add('02-29');
  return [...monthDays].sort();
}

function temporaryTestLookbacksForSource(sourceDate: string, forDate: string): ResurfacingLookbackKind[] {
  if (!HOME_RESURFACING_ENABLE_TEMPORARY_TEST_LOOKBACKS) return [];
  const result: ResurfacingLookbackKind[] = [];
  if (sourceDate === addDays(forDate, -7)) result.push('exact-week-test');
  if (sourceDate === addMonths(forDate, -1)) result.push('exact-month-test');
  if (sourceDate === addMonths(forDate, -3)) result.push('exact-quarter-test');
  return result;
}

function shouldBuildWeekYearCandidate(sourceDate: string, forDate: string): boolean {
  if (yearsAgoBetween(sourceDate, forDate) < 1) return false;
  const exactDate = anniversaryInYear(sourceDate, parseDateKey(forDate).getFullYear());
  if (exactDate === forDate) return false;
  return isWithinInclusiveRange(exactDate, startOfWeek(forDate), endOfWeek(forDate));
}

function applyHistoryPenalties(candidates: InternalCandidate[], history: HistoryRow[], forDate: string): InternalCandidate[] {
  const historyCutoff = addDays(forDate, -HOME_RESURFACING.historyPenaltyDays);
  const recentHistory = history.filter((row) => row.shownDate >= historyCutoff);

  return candidates.map((candidate) => {
    if (candidate.historyPenaltyExempt) return candidate;
    if (candidate.exactness === 'exact') return candidate;

    let penalty = 0;
    for (const row of recentHistory) {
      if (row.candidateKey === candidate.candidateKey) penalty += HOME_RESURFACING.sameCandidatePenalty;
      else if (row.sourceId === candidate.sourceId) penalty += HOME_RESURFACING.sameSourcePenalty;
    }

    return {
      ...candidate,
      score: candidate.score - penalty
    };
  });
}

function parseCachedResurfacingPayload(payloadJson: string | null): ResurfacingCardPayload | null {
  if (!payloadJson) return null;
  try {
    const parsed = resurfacingCardPayloadSchema.safeParse(JSON.parse(payloadJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function isStoryResurfacingPayload(payload: ResurfacingCardPayload): boolean {
  return payload.sourceKind === 'story-event'
    || payload.sourceKind === 'phase-start';
}

function isLegacyStoryPresentation(payload: ResurfacingCardPayload): boolean {
  return isStoryResurfacingPayload(payload)
    && payload.presentationVersion < HOME_RESURFACING_STORY_PRESENTATION_VERSION;
}

function buildCarryForwardCandidate(
  payload: ResurfacingCardPayload,
  shownDate: string,
  forDate: string
): InternalCandidate | null {
  if (payload.sourceKind === 'habit-milestone') return null;
  if (isLegacyStoryPresentation(payload)) return null;

  const daysSinceShown = dayDistance(shownDate, forDate);
  if (daysSinceShown < 1 || daysSinceShown > 2) return null;

  const score = daysSinceShown === 1
    ? HOME_RESURFACING.score.carryForwardDay
    : HOME_RESURFACING.score.carryForwardTwoDays;

  const candidateKey = `${payload.resurfacingKey}:carry:${forDate}`;
  const carriedCard = resurfacingCardPayloadSchema.parse({
    ...payload,
    candidateKey
  });

  return {
    candidateKey,
    sourceKind: carriedCard.sourceKind,
    sourceId: carriedCard.sourceId,
    sourceDate: carriedCard.sourceDate,
    exactDate: null,
    lookbackKind: carriedCard.lookbackKind,
    score,
    sourceHash: hashValue([payload.resurfacingKey, shownDate, forDate, 'carry-forward']),
    card: carriedCard,
    exactness: 'non-exact',
    historyPenaltyExempt: true
  };
}

function buildCarryForwardCandidates(
  recentCaches: DailyCacheRow[], forDate: string, seenKeys: Set<string>,
  rehydrate: (payload: ResurfacingCardPayload, shownDate: string) => ResurfacingCardPayload | null
): InternalCandidate[] {
  const candidates: InternalCandidate[] = [];
  const seenCandidateKeys = new Set<string>();

  for (const row of recentCaches) {
    if (row.empty) continue;
    const payload = parseCachedResurfacingPayload(row.payloadJson);
    if (!payload || payload.sourceKind === 'habit-milestone') continue;
    // Carry-forward is a short missed-card grace window, not a rolling resurfacing loop.
    // Only carry the original selected card; never carry a card that was itself carried.
    if (payload.candidateKey.includes(':carry:')) continue;
    if (!payload.resurfacingKey || seenKeys.has(payload.resurfacingKey)) continue;
    if (seenCandidateKeys.has(payload.resurfacingKey)) continue;

    const current = rehydrate(payload, row.forDate);
    if (!current || current.sourceKind !== payload.sourceKind || current.sourceDate !== payload.sourceDate) continue;
    const candidate = buildCarryForwardCandidate({ ...current, resurfacingKey: payload.resurfacingKey }, row.forDate, forDate);
    if (!candidate) continue;

    seenCandidateKeys.add(payload.resurfacingKey);
    candidates.push(candidate);
  }

  return candidates;
}

function compareCandidates(left: InternalCandidate, right: InternalCandidate): number {
  if (right.score !== left.score) return right.score - left.score;
  if (left.exactness !== right.exactness) return left.exactness === 'exact' ? -1 : 1;
  return left.sourceDate.localeCompare(right.sourceDate);
}

function buildSourceHash(candidates: InternalCandidate[]): string {
  return hashValue(
    [
      HOME_RESURFACING_CACHE_VERSION,
      ...candidates
        .map((candidate) => [
          candidate.sourceId,
          candidate.lookbackKind,
          candidate.sourceHash,
          candidate.card.resurfacingKey,
          candidate.card.layout,
          candidate.card.headline,
          candidate.card.snippet,
          candidate.card.longText,
          candidate.card.supportingText,
          candidate.card.storyDetails,
          candidate.card.presentationVersion
        ])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0])))
    ]
  );
}

async function readDailyCache(userId: string, forDate: string): Promise<DailyCacheRow | null> {
  const db = getDb();
  const row = await db
    .select()
    .from(homeResurfacingDailyCache)
    .where(and(eq(homeResurfacingDailyCache.userId, userId), eq(homeResurfacingDailyCache.forDate, forDate)))
    .get() as DailyCacheRow | undefined;
  return row ?? null;
}

async function isResurfacingDismissedForDate(userId: string, forDate: string) {
  const db = getDb();
  const row = await db
    .select({ forDate: homeResurfacingSuppressions.forDate })
    .from(homeResurfacingSuppressions)
    .where(and(
      eq(homeResurfacingSuppressions.userId, userId),
      eq(homeResurfacingSuppressions.forDate, forDate)
    ))
    .get();
  return Boolean(row);
}

async function readResurfacingExclusionKeys(userId: string) {
  const db = getDb();
  const rows = await db
    .select({
      sourceKind: homeResurfacingSuppressions.sourceKind,
      sourceId: homeResurfacingSuppressions.sourceId
    })
    .from(homeResurfacingSuppressions)
    .where(and(
      eq(homeResurfacingSuppressions.userId, userId),
      eq(homeResurfacingSuppressions.scope, 'source')
    ))
    .all();
  return new Set(rows.flatMap(row => (
    row.sourceKind && row.sourceId ? [`${row.sourceKind}:${row.sourceId}`] : []
  )));
}

export function invalidateHomeResurfacingCache(userId: string) {
  const db = getDb();
  return db
    .delete(homeResurfacingDailyCache)
    .where(eq(homeResurfacingDailyCache.userId, userId))
    .run();
}

function readFrozenDailyResurfacingSnapshot(cached: DailyCacheRow | null): ResurfacingCardPayload | null | undefined {
  if (!cached) return undefined;
  if (cached.empty) return undefined;

  // Once a real card has been selected for the day, keep returning that snapshot
  // instead of reselecting from mutable history for the rest of the day.
  const cachedPayload = parseCachedResurfacingPayload(cached.payloadJson);
  if (!cachedPayload) return undefined;
  if (
    (cachedPayload.sourceKind === 'story-event' || cachedPayload.sourceKind === 'phase-start')
    && !cachedPayload.accentColorKey
  ) return undefined;
  if (
    cachedPayload.sourceKind === 'phase-start'
    && cachedPayload.storyDetails?.kind !== 'phase'
  ) return undefined;
  if (isLegacyStoryPresentation(cachedPayload)) return undefined;
  if (cachedPayload.media.some((item) => !item.width || !item.height)) return undefined;

  return cachedPayload;
}

async function hydrateCandidateMediaDimensions(userId: string, candidate: InternalCandidate | null): Promise<InternalCandidate | null> {
  if (!candidate?.card.media.length) return candidate;

  const ids = Array.from(new Set(candidate.card.media.map((item) => item.mediaId)));
  if (!ids.length) return candidate;

  const db = getDb();
  const rows = await db
    .select({
      id: media.id,
      originalPathname: media.originalPathname,
      originalContentType: media.originalContentType,
      originalWidth: media.originalWidth,
      originalHeight: media.originalHeight
    })
    .from(media)
    .where(and(eq(media.userId, userId), inArray(media.id, ids)))
    .all() as Array<{
      id: string;
      originalPathname: string;
      originalContentType: string;
      originalWidth: number | null;
      originalHeight: number | null;
    }>;

  const dimensionsById = new Map<string, { width: number | null; height: number | null }>();
  for (const row of rows) {
    let width = normalizeMediaDimension(row.originalWidth);
    let height = normalizeMediaDimension(row.originalHeight);

    if (!width || !height) {
      const blobBody = await readMediaBlob(row.originalPathname, row.originalContentType).catch(() => null);
      const parsed = blobBody ? parseImageDimensions(blobBody.body, blobBody.contentType) : null;
      width = normalizeMediaDimension(parsed?.width);
      height = normalizeMediaDimension(parsed?.height);

      if (width && height) {
        await db.update(media)
          .set({
            originalWidth: width,
            originalHeight: height,
            updatedAt: new Date().toISOString()
          })
          .where(and(eq(media.userId, userId), eq(media.id, row.id)))
          .run();
      }
    }

    dimensionsById.set(row.id, { width, height });
  }

  const card = resurfacingCardPayloadSchema.parse({
    ...candidate.card,
    media: candidate.card.media.map((item) => {
      const dimensions = dimensionsById.get(item.mediaId);
      const width = normalizeMediaDimension(dimensions?.width ?? item.width);
      const height = normalizeMediaDimension(dimensions?.height ?? item.height);
      return {
        ...item,
        width,
        height,
        aspect: classifyMediaAspect(width, height),
        aspectRatio: width && height ? width / height : item.aspectRatio
      };
    })
  });

  return {
    ...candidate,
    card
  };
}

async function readRecentDailyCaches(userId: string, fromDate: string, toDateExclusive: string): Promise<DailyCacheRow[]> {
  const db = getDb();
  return await db
    .select()
    .from(homeResurfacingDailyCache)
    .where(
      and(
        eq(homeResurfacingDailyCache.userId, userId),
        gte(homeResurfacingDailyCache.forDate, fromDate),
        lt(homeResurfacingDailyCache.forDate, toDateExclusive)
      )
    )
    .orderBy(desc(homeResurfacingDailyCache.forDate))
    .all() as DailyCacheRow[];
}

async function readResurfacingHistory(userId: string, sinceDate: string): Promise<HistoryRow[]> {
  const db = getDb();
  return await db
    .select()
    .from(homeResurfacingHistory)
    .where(and(eq(homeResurfacingHistory.userId, userId), gte(homeResurfacingHistory.shownDate, sinceDate)))
    .orderBy(desc(homeResurfacingHistory.shownDate))
    .all() as HistoryRow[];
}

async function readPreviouslySeenResurfacingKeys(
  userId: string,
  resurfacingKeys: string[],
  forDate: string
): Promise<Set<string>> {
  if (!resurfacingKeys.length) return new Set();

  try {
    const db = getDb();
    const rows = await db
      .select({ resurfacingKey: homeResurfacingSeen.resurfacingKey })
      .from(homeResurfacingSeen)
      .where(
        and(
          eq(homeResurfacingSeen.userId, userId),
          inArray(homeResurfacingSeen.resurfacingKey, resurfacingKeys),
          lt(homeResurfacingSeen.firstSeenDate, forDate)
        )
      )
      .all() as Array<{ resurfacingKey: string }>;

    return new Set(rows.map((row) => row.resurfacingKey));
  } catch (error) {
    if (isMissingResurfacingSeenTableError(error)) return new Set();
    throw error;
  }
}

export async function markResurfacingSeen(userId: string, marker: SeenMarker, forDate: string) {
  if (marker.resurfacingKey.startsWith('example-resurfacing:') || marker.sourceId === 'example-resurfacing') return;

  try {
    const db = getDb();
    const nowIso = new Date().toISOString();
    await db.insert(homeResurfacingSeen)
      .values({
        userId,
        resurfacingKey: marker.resurfacingKey,
        sourceKind: marker.sourceKind,
        sourceId: marker.sourceId,
        firstSeenDate: forDate,
        firstSeenAt: nowIso,
        lastSeenDate: forDate,
        lastSeenAt: nowIso
      })
      .onConflictDoUpdate({
        target: [homeResurfacingSeen.userId, homeResurfacingSeen.resurfacingKey],
        set: {
          sourceKind: marker.sourceKind,
          sourceId: marker.sourceId,
          lastSeenDate: forDate,
          lastSeenAt: nowIso
        }
      })
      .run();
  } catch (error) {
    if (isMissingResurfacingSeenTableError(error)) return;
    throw error;
  }
}

export async function suppressResurfacingCard(
  userId: string,
  input: {
    action: 'dismiss' | 'never';
    resurfacingKey: string;
    sourceKind: ResurfacingCardPayload['sourceKind'];
    sourceId: string;
    forDate: string;
  }
) {
  if (input.resurfacingKey.startsWith('example-resurfacing:') || input.sourceId === 'example-resurfacing') {
    throw createError({ statusCode: 400, statusMessage: 'Example cards use the example visibility setting.' });
  }

  const cached = await readDailyCache(userId, input.forDate);
  const cachedCard = readFrozenDailyResurfacingSnapshot(cached);
  if (
    !cachedCard
    || cachedCard.resurfacingKey !== input.resurfacingKey
    || cachedCard.sourceKind !== input.sourceKind
    || cachedCard.sourceId !== input.sourceId
  ) {
    throw createError({ statusCode: 409, statusMessage: 'This resurfacing card is no longer active.' });
  }

  const exclusion = input.action === 'never'
    ? getResurfacingExclusionIdentity(cachedCard.sourceKind, cachedCard.sourceId)
    : null;
  if (input.action === 'never' && !exclusion) {
    throw createError({ statusCode: 400, statusMessage: 'This card type cannot be permanently excluded.' });
  }

  const db = getDb();
  const now = new Date().toISOString();
  const scope = exclusion ? 'source' : 'day';
  const suppressionKey = exclusion
    ? resurfacingExclusionKey(exclusion)
    : input.forDate;
  await db.insert(homeResurfacingSuppressions)
    .values({
      userId,
      scope,
      suppressionKey,
      sourceKind: exclusion?.sourceKind ?? null,
      sourceId: exclusion?.sourceId ?? null,
      forDate: input.forDate,
      createdAt: now
    })
    .onConflictDoNothing({
      target: [
        homeResurfacingSuppressions.userId,
        homeResurfacingSuppressions.scope,
        homeResurfacingSuppressions.suppressionKey
      ]
    })
    .run();

  // Suppression is authoritative. Seen history is ancillary and may safely be
  // retried independently without making a hidden card visible again.
  await markResurfacingSeen(userId, cachedCard, input.forDate).catch((error) => {
    console.warn('[home] resurfacing suppression saved but seen history could not be updated', error);
  });
}

async function writeDailyCache(userId: string, forDate: string, sourceHash: string, candidate: InternalCandidate | null) {
  const db = getDb();
  const nowIso = new Date().toISOString();
  await db.insert(homeResurfacingDailyCache)
    .values({
      userId,
      forDate,
      sourceKind: candidate?.sourceKind ?? null,
      sourceId: candidate?.sourceId ?? null,
      candidateKey: candidate?.candidateKey ?? null,
      lookbackKind: candidate?.lookbackKind ?? null,
      score: candidate?.score ?? null,
      payloadJson: candidate ? JSON.stringify(candidate.card) : null,
      sourceHash,
      empty: candidate ? 0 : 1,
      createdAt: nowIso,
      updatedAt: nowIso
    })
    .onConflictDoUpdate({
      target: [homeResurfacingDailyCache.userId, homeResurfacingDailyCache.forDate],
      set: {
        sourceKind: candidate?.sourceKind ?? null,
        sourceId: candidate?.sourceId ?? null,
        candidateKey: candidate?.candidateKey ?? null,
        lookbackKind: candidate?.lookbackKind ?? null,
        score: candidate?.score ?? null,
        payloadJson: candidate ? JSON.stringify(candidate.card) : null,
        sourceHash,
        empty: candidate ? 0 : 1,
        updatedAt: nowIso
      }
    })
    .run();

  if (!candidate) return;

  await db.insert(homeResurfacingHistory)
    .values({
      userId,
      shownDate: forDate,
      sourceKind: candidate.sourceKind,
      sourceId: candidate.sourceId,
      candidateKey: candidate.candidateKey,
      lookbackKind: candidate.lookbackKind,
      score: candidate.score,
      createdAt: nowIso
    })
    .onConflictDoNothing({ target: [homeResurfacingHistory.userId, homeResurfacingHistory.shownDate] })
    .run();
}

async function selectResurfacingCard(
  userId: string,
  forDate: string,
  daySources: DayMemorySource[],
  events: StoryEvent[],
  phases: StoryPhase[],
  habits: Habit[],
  entriesByHabitId: Record<string, HabitEntry[]>,
  exclusions: Set<string>,
  options: {
    persistDailySelection?: boolean
    excludedSourceIdentities?: ReadonlySet<string>
    allowedLookbackKinds?: ReadonlySet<ResurfacingLookbackKind>
    preserveFrozenSelection?: boolean
  } = {}
): Promise<ResurfacingCardPayload | null> {
  const persistDailySelection = options.persistDailySelection !== false;
  const cached = await readDailyCache(userId, forDate);
  const frozenSnapshot = readFrozenDailyResurfacingSnapshot(cached);
  const frozenAllowed = Boolean(frozenSnapshot
    && (!options.allowedLookbackKinds || options.allowedLookbackKinds.has(frozenSnapshot.lookbackKind))
    && (options.preserveFrozenSelection !== false || !options.excludedSourceIdentities?.has(frozenSnapshot.sourceId))
    && !isExcludedResurfacingSource(exclusions, frozenSnapshot.sourceKind, frozenSnapshot.sourceId));

  const recentDailyCaches = await readRecentDailyCaches(userId, addDays(forDate, -2), forDate);
  const eventSources: EventSource[] = events
    .filter((event) => event.eventDate < forDate)
    .map((event) => {
      const eventMedia = mapStoryMediaItems(event.media);
      return {
        sourceId: `event:${event.id}`,
        date: event.eventDate,
        datePrecision: event.eventDatePrecision,
        dateApproximate: event.eventDateApproximate,
        title: event.title,
        description: event.description ?? null,
        colorKey: event.colorKey,
        media: eventMedia,
        sourceHash: hashValue([
          event.id,
          event.eventDate,
          event.eventDatePrecision,
          event.eventDateApproximate,
          event.title,
          event.description,
          event.colorKey,
          event.updatedAt,
          eventMedia.map((item) => item.mediaId)
        ])
      };
    })
    .filter(source => !isExcludedResurfacingSource(exclusions, 'story-event', source.sourceId));

  const phaseStartSources: PhaseStartSource[] = phases
    .filter((phase) => phase.startDate < forDate)
    .map((phase) => {
      const phaseMedia = mapStoryMediaItems(phase.media);
      return {
        sourceId: `phase:${phase.id}:start`,
        date: phase.startDate,
        datePrecision: phase.startDatePrecision,
        dateApproximate: phase.startDateApproximate,
        title: phase.title,
        startDate: phase.startDate,
        startDatePrecision: phase.startDatePrecision,
        startDateApproximate: phase.startDateApproximate,
        endDate: phase.endDate,
        endDatePrecision: phase.endDatePrecision,
        endDateApproximate: phase.endDateApproximate,
        description: phase.description ?? null,
        kind: 'phase-start' as const,
        colorKey: phase.colorKey,
        media: phaseMedia,
        sourceHash: hashValue([
          phase.id,
          'start',
          phase.startDate,
          phase.startDatePrecision,
          phase.startDateApproximate,
          phase.endDate,
          phase.endDatePrecision,
          phase.endDateApproximate,
          phase.title,
          phase.description,
          phase.colorKey,
          phase.updatedAt,
          phaseMedia.map((item) => item.mediaId)
        ])
      };
    })
    .filter(source => !isExcludedResurfacingSource(exclusions, 'phase-start', source.sourceId));

  const habitMilestoneSources = buildHabitMilestoneSources(habits, entriesByHabitId, forDate).filter((item) => item.date < forDate);
  const recentHabitSeenKeys = habitMilestoneSources
    .filter((source) => source.date === addDays(forDate, -2))
    .map((source) => buildResurfacingKey(source.sourceId, 'recent-day', source.date, addDays(source.date, 1)));
  const carryForwardSeenKeys = recentDailyCaches
    .map((row) => parseCachedResurfacingPayload(row.payloadJson))
    .filter((payload): payload is ResurfacingCardPayload => Boolean(payload?.resurfacingKey))
    .map((payload) => payload.resurfacingKey);
  const seenResurfacingKeys = await readPreviouslySeenResurfacingKeys(
    userId,
    Array.from(new Set([...recentHabitSeenKeys, ...carryForwardSeenKeys])),
    forDate
  );

  const reservationSourceIds = new Set<string>();
  for (const source of [...daySources, ...eventSources, ...phaseStartSources, ...habitMilestoneSources]) {
    const exactEligible = !('datePrecision' in source)
      || isExactStoryAnniversary({ precision: source.datePrecision, approximate: source.dateApproximate });
    if (exactEligible && isFutureExactReservation(source.date, forDate)) reservationSourceIds.add(source.sourceId);
  }

  const candidates: InternalCandidate[] = [];

  for (const source of daySources.filter(source => (
    !isExcludedResurfacingSource(exclusions, source.sourceKind, source.sourceId)
  ))) {
    for (const lookbackKind of exactLookbacksForSource(source.date, forDate)) {
      const candidate = buildJournalCandidate(source, forDate, lookbackKind, 'exact');
      if (candidate) candidates.push(candidate);
    }
    for (const lookbackKind of temporaryTestLookbacksForSource(source.date, forDate)) {
      const candidate = buildJournalCandidate(source, forDate, lookbackKind, 'exact');
      if (candidate) candidates.push(candidate);
    }
    if (!reservationSourceIds.has(source.sourceId) && shouldBuildWeekYearCandidate(source.date, forDate)) {
      const candidate = buildJournalCandidate(source, forDate, 'week-year', 'non-exact');
      if (candidate) candidates.push(candidate);
    }
  }

  for (const source of eventSources) {
    if (isExactStoryAnniversary({ precision: source.datePrecision, approximate: source.dateApproximate })) {
      for (const lookbackKind of exactLookbacksForSource(source.date, forDate)) {
        candidates.push(buildEventCandidate(source, forDate, lookbackKind === 'exact-year' ? 'elapsed-anniversary' : lookbackKind, 'exact'));
      }
      for (const lookbackKind of temporaryTestLookbacksForSource(source.date, forDate)) {
        candidates.push(buildEventCandidate(source, forDate, lookbackKind, 'exact'));
      }
    }
    if (!reservationSourceIds.has(source.sourceId) && shouldBuildWeekYearCandidate(source.date, forDate)) {
      candidates.push(buildEventCandidate(source, forDate, 'week-year', 'non-exact'));
    }
  }

  for (const source of phaseStartSources) {
    if (isExactStoryAnniversary({ precision: source.datePrecision, approximate: source.dateApproximate })) {
      for (const lookbackKind of exactLookbacksForSource(source.date, forDate)) {
        candidates.push(buildPhaseStartCandidate(source, forDate, lookbackKind === 'exact-year' ? 'elapsed-anniversary' : lookbackKind, 'exact'));
      }
      for (const lookbackKind of temporaryTestLookbacksForSource(source.date, forDate)) {
        candidates.push(buildPhaseStartCandidate(source, forDate, lookbackKind, 'exact'));
      }
    }
    if (!reservationSourceIds.has(source.sourceId) && shouldBuildWeekYearCandidate(source.date, forDate)) {
      candidates.push(buildPhaseStartCandidate(source, forDate, 'week-year', 'non-exact'));
    }
  }

  for (const source of habitMilestoneSources) {
    const recentHabitKey = buildResurfacingKey(source.sourceId, 'recent-day', source.date, addDays(source.date, 1));
    for (const lookbackKind of recentHabitLookbacksForSource(source.date, forDate, seenResurfacingKeys.has(recentHabitKey))) {
      candidates.push(buildHabitCandidate(source, forDate, lookbackKind, 'exact'));
    }
    for (const lookbackKind of exactLookbacksForSource(source.date, forDate)) {
      if (lookbackKind === 'exact-year' && isMajorHabitMilestone(source)) {
        candidates.push(buildHabitCandidate(source, forDate, 'elapsed-anniversary', 'exact'));
      }
    }
  }

  candidates.push(...buildCarryForwardCandidates(recentDailyCaches, forDate, seenResurfacingKeys, (payload, shownDate) => {
    if (payload.sourceKind === 'journal-day' || payload.sourceKind === 'media-day') {
      const source = daySources.find(item => item.sourceId === payload.sourceId);
      return source ? buildJournalCandidate(source, shownDate, payload.lookbackKind, 'non-exact')?.card ?? null : null;
    }
    if (payload.sourceKind === 'story-event') {
      const source = eventSources.find(item => item.sourceId === payload.sourceId);
      return source ? buildEventCandidate(source, shownDate, payload.lookbackKind, 'non-exact').card : null;
    }
    const source = phaseStartSources.find(item => item.sourceId === payload.sourceId);
    return source ? buildPhaseStartCandidate(source, shownDate, payload.lookbackKind, 'non-exact').card : null;
  })
    .filter(candidate => !isExcludedResurfacingSource(exclusions, candidate.sourceKind, candidate.sourceId)));

  if (frozenAllowed && frozenSnapshot) {
    const current = candidates.find(candidate => (
      candidate.sourceId === frozenSnapshot.sourceId
      && candidate.sourceKind === frozenSnapshot.sourceKind
      && candidate.lookbackKind === frozenSnapshot.lookbackKind
    ));
    if (!current) return null;
    return (await hydrateCandidateMediaDimensions(userId, current))?.card ?? null;
  }

  const sourceHash = buildSourceHash(candidates);
  if (cached?.empty && cached.sourceHash === sourceHash) {
    return null;
  }

  const history = await readResurfacingHistory(userId, addDays(forDate, -HOME_RESURFACING.historyPenaltyDays));
  const lookbackCandidates = options.allowedLookbackKinds
    ? candidates.filter(candidate => options.allowedLookbackKinds!.has(candidate.lookbackKind))
    : candidates;
  const availableCandidates = options.excludedSourceIdentities?.size
    ? lookbackCandidates.filter(candidate => !options.excludedSourceIdentities!.has(candidate.sourceId))
    : lookbackCandidates;
  const scoredCandidates = applyHistoryPenalties(availableCandidates, history, forDate).sort(compareCandidates);
  const selected = await hydrateCandidateMediaDimensions(
    userId,
    scoredCandidates[0] && scoredCandidates[0].score >= HOME_RESURFACING.scoreThreshold ? scoredCandidates[0] : null
  );

  if (persistDailySelection) await writeDailyCache(userId, forDate, sourceHash, selected);
  return selected?.card ?? null;
}

/** Narrow resurfacing boundary for notification/review policy. It shares Home's
 * frozen selection and exclusions without loading dashboard cards or initializing
 * first-load preferences. Callers must never treat fetching as a view. */
export async function fetchResurfacingCard(userId: string, forDate: string) {
  const sourceMonthDays = [...new Set([0, -1, -2].flatMap(offset => resurfacingSourceMonthDays(addDays(forDate, offset))))];
  const [dismissed, exclusions, daySources, events, phases, habitRows, recentSources] = await Promise.all([
    isResurfacingDismissedForDate(userId, forDate),
    readResurfacingExclusionKeys(userId),
    loadPastDaySources(userId, forDate, { sourceMonthDays, limit: 500 }),
    listEvents(userId, { sourceMonthDays, limit: 500 }),
    listPhases(userId, { sourceMonthDays, limit: 500 }),
    listHabits(userId),
    listRecentRetentionSourceIdentities(userId, addDays(forDate, -6))
  ]);
  if (dismissed) return null;
  const entries = await listHabitEntriesBulk(userId, habitRows.map(habit => habit.id), {
    to: forDate,
    limit: NARROW_RESURFACING_MAX_HABIT_REPORTS + 1
  });
  const boundedEntries = entries.length > NARROW_RESURFACING_MAX_HABIT_REPORTS ? [] : entries;
  const byHabit = boundedEntries.reduce<Record<string, HabitEntry[]>>((result, entry) => {
    (result[entry.habitId] ||= []).push(entry);
    return result;
  }, {});
  return await selectResurfacingCard(
    userId, forDate, daySources, events, phases,
    entries.length > NARROW_RESURFACING_MAX_HABIT_REPORTS ? [] : habitRows, byHabit, exclusions,
    { excludedSourceIdentities: recentSources, preserveFrozenSelection: true }
  );
}

/** Review-only selection across a completed week. It reuses Home candidate
 * semantics without creating/fixing any Home daily selection. */
export async function fetchWeeklyReviewHistoryCard(
  userId: string,
  reviewDates: string[],
  excludedSourceIdentities: ReadonlySet<string>
) {
  const forDate = reviewDates.at(-1);
  if (!forDate || reviewDates.length > 7) return null;
  const sourceMonthDays = [...new Set(reviewDates.flatMap(resurfacingSourceMonthDays))];
  const [exclusions, daySources, events, phases, habitRows] = await Promise.all([
    readResurfacingExclusionKeys(userId),
    loadPastDaySources(userId, forDate, { sourceMonthDays, limit: 500 }),
    listEvents(userId, { sourceMonthDays, limit: 500 }),
    listPhases(userId, { sourceMonthDays, limit: 500 }),
    listHabits(userId)
  ]);
  const entries = await listHabitEntriesBulk(userId, habitRows.map(habit => habit.id), {
    to: forDate,
    limit: NARROW_RESURFACING_MAX_HABIT_REPORTS + 1
  });
  const boundedEntries = entries.length > NARROW_RESURFACING_MAX_HABIT_REPORTS ? [] : entries;
  const byHabit = boundedEntries.reduce<Record<string, HabitEntry[]>>((result, entry) => {
    (result[entry.habitId] ||= []).push(entry);
    return result;
  }, {});
  const cards: ResurfacingCardPayload[] = [];
  const allowedLookbackKinds = new Set<ResurfacingLookbackKind>(['exact-year', 'elapsed-anniversary', 'week-year']);
  for (const date of reviewDates) {
    const card = await selectResurfacingCard(
      userId, date, daySources, events, phases,
      entries.length > NARROW_RESURFACING_MAX_HABIT_REPORTS ? [] : habitRows, byHabit, exclusions,
      { persistDailySelection: false, excludedSourceIdentities, allowedLookbackKinds, preserveFrozenSelection: false }
    );
    if (card && !cards.some(item => item.sourceId === card.sourceId)) cards.push(card);
  }
  return cards.find(card => card.lookbackKind === 'exact-year' || card.lookbackKind === 'elapsed-anniversary')
    ?? cards.find(card => card.lookbackKind === 'week-year')
    ?? null;
}

export async function fetchHomePayload(userId: string, requestedDate?: string | null): Promise<HomePayload> {
  const loadDate = todayKey();
  const forDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
    ? requestedDate
    : loadDate;
  const [journal, phases, events, habits, daySources, preferences, resurfacingDismissed, resurfacingExclusions, recentSources] = await Promise.all([
    loadTodayJournalCard(userId, forDate),
    listPhases(userId),
    listEvents(userId),
    listHabits(userId),
    loadPastDaySources(userId, forDate),
    fetchUserPreferences(userId),
    isResurfacingDismissedForDate(userId, forDate),
    readResurfacingExclusionKeys(userId),
    listRecentRetentionSourceIdentities(userId, addDays(forDate, -6))
  ]);

  const habitIds = habits.map((habit) => habit.id);
  const habitEntries = await listHabitEntriesBulk(userId, habitIds);
  const entriesByHabitId = habitEntries.reduce<Record<string, HabitEntry[]>>((acc, entry) => {
    acc[entry.habitId] ||= [];
    acc[entry.habitId].push(entry);
    return acc;
  }, {});

  const [activePhases, habitsSummary, resurfacing] = await Promise.all([
    Promise.resolve(activePhasesForDate(phases, forDate)),
    Promise.resolve(buildHomeHabitsSummary(habits, entriesByHabitId, forDate)),
    resurfacingDismissed
      ? Promise.resolve(null)
      : selectResurfacingCard(userId, forDate, daySources, events, phases, habits, entriesByHabitId, resurfacingExclusions,
          { excludedSourceIdentities: recentSources, preserveFrozenSelection: true })
  ]);
  const resolvedPreferences = preferences.prefs.examplesFirstLoadedDate
    ? preferences
    : await upsertUserPreferences(userId, { examplesFirstLoadedDate: loadDate });
  const firstLoadedDate = resolvedPreferences.prefs.examplesFirstLoadedDate ?? loadDate;
  const dismissed = resolvedPreferences.prefs.examplesDismissed;
  const hasJournalContent = hasJournalCardContent(journal) || await hasAnyJournalContent(userId);
  const hasStoryContent = phases.length > 0 || events.length > 0;
  const hasHabitContent = habits.length > 0;

  return homePayloadSchema.parse({
    forDate,
    greetingName: resolvedPreferences.prefs.displayName,
    journal,
    journalDisplay: {
      statusSeries: resolvedPreferences.prefs.journalStatusSeries,
      tintStatusSeriesId: resolvedPreferences.prefs.journalCardTintStatusSeriesId,
      updatedAt: resolvedPreferences.updatedAt
    },
    activePhases,
    habits: habitsSummary,
    resurfacing,
    resurfacingSuppressed: resurfacingDismissed,
    examples: {
      journal: !hasJournalContent && !dismissed.journal ? buildJournalExample(firstLoadedDate) : null,
      story: !hasStoryContent && !dismissed.story ? FIRST_LOAD_EXAMPLES.story : null,
      habits: !hasHabitContent && !dismissed.habits ? FIRST_LOAD_EXAMPLES.habits : null,
      resurfacing: !resurfacing && !resurfacingDismissed && !dismissed.resurfacing
        ? buildExampleResurfacingCard(firstLoadedDate)
        : null
    }
  });
}
