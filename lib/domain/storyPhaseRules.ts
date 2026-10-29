import type { StoryDatePrecision } from './storyDates';
import { storyDatePossibleBounds } from './storyDates';
import { parseDateKeyToUTC } from './storyLayout';

export const STORY_PHASE_MAX_SIMULTANEOUS = 3;
export const STORY_PHASE_MIN_DURATION_DAYS = 30;
export const STORY_PHASE_DENSE_BOUNDARY_WINDOW_DAYS = 45;
export const STORY_PHASE_MAX_BOUNDARIES_PER_WINDOW = 4;

export type StoryPhaseDraft = {
  id?: string | null;
  startDate: string;
  startDatePrecision?: StoryDatePrecision;
  endDate: string | null;
  endDatePrecision?: StoryDatePrecision | null;
};

export type StoryPhaseRuleEvaluation = {
  blockingMessage: string | null;
  advisoryMessage: string | null;
  durationDays: number | null;
};

type PhaseInterval = {
  startDate: string;
  endDate: string;
};

const MS_PER_DAY = 86_400_000;

function dateKeyToUtc(dateKey: string) {
  return parseDateKeyToUTC(dateKey);
}

function daysBetween(left: string, right: string) {
  return Math.abs(Math.round((dateKeyToUtc(left).getTime() - dateKeyToUtc(right).getTime()) / MS_PER_DAY));
}

function diffDaysInclusive(startDate: string, endDate: string) {
  return Math.floor((dateKeyToUtc(endDate).getTime() - dateKeyToUtc(startDate).getTime()) / MS_PER_DAY) + 1;
}

function phaseInterval(phase: StoryPhaseDraft): PhaseInterval {
  return {
    startDate: storyDatePossibleBounds(phase.startDate, phase.startDatePrecision ?? 'day').earliest,
    endDate: phase.endDate
      ? storyDatePossibleBounds(phase.endDate, phase.endDatePrecision ?? 'day').latest
      : '9999-12-31'
  };
}

function intervalOverlaps(left: PhaseInterval, right: PhaseInterval) {
  return left.startDate <= right.endDate && right.startDate <= left.endDate;
}

function maxActivePhaseCount(intervals: PhaseInterval[], scopeInterval: PhaseInterval) {
  const boundaries = [...new Set([
    scopeInterval.startDate,
    scopeInterval.endDate,
    ...intervals.flatMap((interval) => [interval.startDate, interval.endDate])
  ])].filter((boundary) => boundary >= scopeInterval.startDate && boundary <= scopeInterval.endDate).sort();
  let max = 0;

  for (const boundary of boundaries) {
    const activeCount = intervals.filter((interval) => interval.startDate <= boundary && interval.endDate >= boundary).length;
    max = Math.max(max, activeCount);
  }

  return max;
}

function denseBoundaryMessage() {
  return "This phase can't be saved with these dates. Change the phase length or remove another phase in this period.";
}

function overlapMessage() {
  return "This phase can't be saved with these dates. It would create more than 3 overlapping phases. Change the phase length or remove another phase in this period.";
}

export function evaluateStoryPhaseDateRules(
  draft: StoryPhaseDraft,
  todayDate: string
): StoryPhaseRuleEvaluation {
  const startBounds = storyDatePossibleBounds(draft.startDate, draft.startDatePrecision ?? 'day');
  const endBounds = draft.endDate
    ? storyDatePossibleBounds(draft.endDate, draft.endDatePrecision ?? 'day')
    : null;
  if (startBounds.earliest > todayDate) {
    return { blockingMessage: 'A phase cannot begin in the future.', advisoryMessage: null, durationDays: null };
  }
  if (endBounds && endBounds.latest < startBounds.earliest) {
    return { blockingMessage: 'A phase must end on or after it begins.', advisoryMessage: null, durationDays: null };
  }
  if (endBounds && endBounds.earliest > todayDate) {
    return { blockingMessage: 'A completed phase cannot end in the future.', advisoryMessage: null, durationDays: null };
  }
  return { blockingMessage: null, advisoryMessage: null, durationDays: null };
}

export function evaluateStoryPhaseRules(args: {
  phases: StoryPhaseDraft[];
  draft: StoryPhaseDraft;
  todayDate: string;
  phaseId?: string | null;
}): StoryPhaseRuleEvaluation {
  const { phases, draft, todayDate, phaseId = null } = args;
  const dateRules = evaluateStoryPhaseDateRules(draft, todayDate);
  if (dateRules.blockingMessage) return dateRules;
  const otherPhases = phases.filter((phase) => phase.id !== phaseId);
  const candidateInterval = phaseInterval(draft);
  const allIntervals = [
    ...otherPhases
      .map((phase) => phaseInterval(phase))
      .filter((interval) => intervalOverlaps(interval, candidateInterval)),
    candidateInterval
  ];

  if (maxActivePhaseCount(allIntervals, candidateInterval) > STORY_PHASE_MAX_SIMULTANEOUS) {
    return {
      blockingMessage: overlapMessage(),
      advisoryMessage: null,
      durationDays: draft.endDate ? diffDaysInclusive(draft.startDate, draft.endDate) : diffDaysInclusive(draft.startDate, todayDate)
    };
  }

  const exactBoundaries = (phase: StoryPhaseDraft) => [
    phase.startDatePrecision === undefined || phase.startDatePrecision === 'day'
      ? phase.startDate
      : null,
    phase.endDate && (phase.endDatePrecision === undefined || phase.endDatePrecision === 'day')
      ? phase.endDate
      : null
  ].filter((value): value is string => value !== null);
  const otherBoundaries = otherPhases.flatMap(exactBoundaries);
  const candidateBoundaries = exactBoundaries(draft);
  const allBoundaries = [...otherBoundaries, ...candidateBoundaries];

  for (const candidateBoundary of candidateBoundaries) {
    const nearbyCount = allBoundaries.filter((boundary) => daysBetween(boundary, candidateBoundary) <= STORY_PHASE_DENSE_BOUNDARY_WINDOW_DAYS).length;
    if (nearbyCount > STORY_PHASE_MAX_BOUNDARIES_PER_WINDOW) {
      return {
        blockingMessage: denseBoundaryMessage(),
        advisoryMessage: null,
        durationDays: draft.endDate ? diffDaysInclusive(draft.startDate, draft.endDate) : diffDaysInclusive(draft.startDate, todayDate)
      };
    }
  }

  const durationDays = draft.endDate
    ? diffDaysInclusive(draft.startDate, draft.endDate)
    : diffDaysInclusive(draft.startDate, todayDate);

  return {
    blockingMessage: null,
    advisoryMessage: draft.endDate && durationDays < STORY_PHASE_MIN_DURATION_DAYS
      ? 'Very short phases usually read better as events.'
      : null,
    durationDays
  };
}
