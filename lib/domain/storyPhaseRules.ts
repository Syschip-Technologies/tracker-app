import type { StoryPhase } from './story';
import { addDaysUTC, parseDateKeyToUTC, utcDateToDateKey } from './storyLayout';

export const STORY_PHASE_MAX_SIMULTANEOUS = 3;
export const STORY_PHASE_MIN_DURATION_DAYS = 30;
export const STORY_PHASE_DENSE_BOUNDARY_WINDOW_DAYS = 45;
export const STORY_PHASE_MAX_BOUNDARIES_PER_WINDOW = 4;

export type StoryPhaseDraft = {
  id?: string | null;
  startDate: string;
  endDate: string | null;
};

export type StoryPhaseRuleEvaluation = {
  blockingMessage: string | null;
  advisoryMessage: string | null;
  durationDays: number | null;
};

type PhaseInterval = {
  startDate: string;
  endExclusive: string;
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

function phaseInterval(phase: { startDate: string; endDate: string | null }, todayDate: string): PhaseInterval {
  return {
    startDate: phase.startDate,
    endExclusive: phase.endDate
      ? utcDateToDateKey(addDaysUTC(dateKeyToUtc(phase.endDate), 1))
      : utcDateToDateKey(addDaysUTC(dateKeyToUtc(todayDate), 1))
  };
}

function intervalOverlaps(left: PhaseInterval, right: PhaseInterval) {
  return left.startDate < right.endExclusive && right.startDate < left.endExclusive;
}

function maxActivePhaseCount(intervals: PhaseInterval[]) {
  const boundaries = [...new Set(intervals.flatMap((interval) => [interval.startDate, interval.endExclusive]))].sort();
  let max = 0;

  for (const boundary of boundaries) {
    const activeCount = intervals.filter((interval) => interval.startDate <= boundary && interval.endExclusive > boundary).length;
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

export function evaluateStoryPhaseRules(args: {
  phases: StoryPhase[];
  draft: StoryPhaseDraft;
  todayDate: string;
  phaseId?: string | null;
}): StoryPhaseRuleEvaluation {
  const { phases, draft, todayDate, phaseId = null } = args;
  if (draft.startDate > todayDate) {
    return { blockingMessage: 'A phase cannot begin in the future.', advisoryMessage: null, durationDays: null };
  }
  if (draft.endDate && draft.endDate < draft.startDate) {
    return { blockingMessage: 'A phase must end on or after it begins.', advisoryMessage: null, durationDays: null };
  }
  if (draft.endDate && draft.endDate > todayDate) {
    return { blockingMessage: 'A completed phase cannot end in the future.', advisoryMessage: null, durationDays: null };
  }
  const otherPhases = phases.filter((phase) => phase.id !== phaseId);
  const candidateInterval = phaseInterval(draft, todayDate);
  const allIntervals = [
    ...otherPhases
      .map((phase) => phaseInterval(phase, todayDate))
      .filter((interval) => intervalOverlaps(interval, candidateInterval)),
    candidateInterval
  ];

  if (maxActivePhaseCount(allIntervals) > STORY_PHASE_MAX_SIMULTANEOUS) {
    return {
      blockingMessage: overlapMessage(),
      advisoryMessage: null,
      durationDays: draft.endDate ? diffDaysInclusive(draft.startDate, draft.endDate) : diffDaysInclusive(draft.startDate, todayDate)
    };
  }

  const otherBoundaries = otherPhases.flatMap((phase) => {
    const interval = phaseInterval(phase, todayDate);
    return [interval.startDate, interval.endExclusive];
  });
  const candidateBoundaries = [candidateInterval.startDate, candidateInterval.endExclusive];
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
