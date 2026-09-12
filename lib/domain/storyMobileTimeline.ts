import type { StoryEvent, StoryPhase } from './story';

export type StoryTimelineDensity = 'compact' | 'expanded';

export type StoryTimelineLane = {
  phaseId: string;
  lane: number;
};

type StoryTimelineBaseRow = {
  key: string;
  dateKey: string;
  lanes: StoryTimelineLane[];
};

export type StoryTimelineRow = StoryTimelineBaseRow & (
  | { kind: 'year'; year: number }
  | { kind: 'chronology-marker'; marker: 'decade' | 'birth'; year: number }
  | { kind: 'memory'; event: StoryEvent }
  | { kind: 'phase-start'; phase: StoryPhase }
  | { kind: 'gap'; newestYear: number; oldestYear: number; years: number[]; disjointedYears: number[] }
);

const endForPhase = (phase: StoryPhase, todayDate: string) => phase.endDate ?? todayDate;
const phaseCoversYear = (phase: StoryPhase, year: number, todayDate: string) => (
  phase.startDate <= `${year}-12-31` && endForPhase(phase, todayDate) >= `${year}-01-01`
);

export function assignStoryPhaseLanes(phases: StoryPhase[], todayDate: string) {
  const laneEnds: string[] = [];
  const laneByPhaseId = new Map<string, number>();

  for (const phase of [...phases].sort((left, right) => (
    left.startDate.localeCompare(right.startDate)
    || endForPhase(left, todayDate).localeCompare(endForPhase(right, todayDate))
    || left.id.localeCompare(right.id)
  ))) {
    const endDate = endForPhase(phase, todayDate);
    let lane = laneEnds.findIndex((laneEnd) => laneEnd < phase.startDate);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = endDate;
    laneByPhaseId.set(phase.id, lane);
  }

  return laneByPhaseId;
}

function activeLanesAt(phases: StoryPhase[], laneByPhaseId: Map<string, number>, dateKey: string, todayDate: string) {
  return phases
    .filter((phase) => phase.startDate <= dateKey && endForPhase(phase, todayDate) >= dateKey)
    .map((phase) => ({ phaseId: phase.id, lane: laneByPhaseId.get(phase.id) ?? 0 }))
    .sort((left, right) => left.lane - right.lane || left.phaseId.localeCompare(right.phaseId));
}

function rowTypeOrder(row: StoryTimelineRow) {
  if (row.kind === 'memory') return 1;
  if (row.kind === 'phase-start') return 2;
  return 3;
}

export function buildMobileStoryTimeline(args: {
  phases: StoryPhase[];
  events: StoryEvent[];
  birthDate: string;
  todayDate: string;
}) {
  const { phases, events, birthDate, todayDate } = args;
  const laneByPhaseId = assignStoryPhaseLanes(phases, todayDate);
  const rowsByYear = new Map<number, StoryTimelineRow[]>();
  const addRow = (year: number, row: StoryTimelineRow) => {
    const current = rowsByYear.get(year) ?? [];
    current.push(row);
    rowsByYear.set(year, current);
  };

  for (const event of events) {
    const year = Number(event.eventDate.slice(0, 4));
    addRow(year, {
      key: `memory:${event.id}`,
      kind: 'memory',
      dateKey: event.eventDate,
      lanes: activeLanesAt(phases, laneByPhaseId, event.eventDate, todayDate),
      event
    });
  }

  for (const phase of phases) {
    const startYear = Number(phase.startDate.slice(0, 4));
    addRow(startYear, {
      key: `phase-start:${phase.id}`,
      kind: 'phase-start',
      dateKey: phase.startDate,
      lanes: activeLanesAt(phases, laneByPhaseId, phase.startDate, todayDate),
      phase
    });
  }

  const dataYears = [
    ...events.map((event) => Number(event.eventDate.slice(0, 4))),
    ...phases.flatMap((phase) => [Number(phase.startDate.slice(0, 4)), phase.endDate ? Number(phase.endDate.slice(0, 4)) : Number(todayDate.slice(0, 4))])
  ].filter(Number.isFinite);
  const currentYear = Number(todayDate.slice(0, 4));
  const birthYear = Number(birthDate.slice(0, 4));
  const newestYear = Math.max(currentYear, ...dataYears);
  const oldestYear = Math.min(birthYear, ...dataYears);
  const rows: StoryTimelineRow[] = [];
  let emptyYears: number[] = [];

  const flushEmptyYears = () => {
    if (!emptyYears.length) return;
    const years = emptyYears;
    emptyYears = [];
    const midpointYear = years[Math.floor(years.length / 2)]!;
    const midpointDate = `${midpointYear}-07-01`;
    rows.push({
      key: `gap:${years[0]}:${years.at(-1)}`,
      kind: 'gap',
      newestYear: years[0]!,
      oldestYear: years.at(-1)!,
      years,
      disjointedYears: years.filter((emptyYear) => !phases.some((phase) => phaseCoversYear(phase, emptyYear, todayDate))),
      dateKey: midpointDate,
      lanes: activeLanesAt(phases, laneByPhaseId, midpointDate, todayDate)
    });
  };

  for (let year = newestYear; year >= oldestYear; year -= 1) {
    const yearItems = rowsByYear.get(year) ?? [];
    const marker = year === birthYear ? 'birth' : year % 10 === 0 ? 'decade' : null;
    if (yearItems.length > 0) {
      flushEmptyYears();
      const yearDate = `${year}-12-31`;
      rows.push({ key: `year:${year}`, kind: 'year', year, dateKey: yearDate, lanes: activeLanesAt(phases, laneByPhaseId, yearDate, todayDate) });
      rows.push(...yearItems.sort((left, right) => (
        right.dateKey.localeCompare(left.dateKey)
        || rowTypeOrder(left) - rowTypeOrder(right)
        || left.key.localeCompare(right.key)
      )));
    } else if (!marker) {
      emptyYears.push(year);
    }

    if (marker) {
      flushEmptyYears();
      const markerDate = marker === 'birth' ? birthDate : `${year}-01-01`;
      rows.push({
        key: `chronology:${marker}:${year}`,
        kind: 'chronology-marker',
        marker,
        year,
        dateKey: markerDate,
        lanes: activeLanesAt(phases, laneByPhaseId, markerDate, todayDate)
      });
    }
  }
  flushEmptyYears();

  return { rows, laneByPhaseId, laneCount: Math.max(0, ...laneByPhaseId.values()) + 1 };
}
