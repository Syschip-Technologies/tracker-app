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
  | { kind: 'memory'; event: StoryEvent }
  | { kind: 'phase-start' | 'phase-end'; phase: StoryPhase }
  | { kind: 'gap'; newestYear: number; oldestYear: number; years: number[] }
);

const endForPhase = (phase: StoryPhase, todayDate: string) => phase.endDate ?? todayDate;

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
  if (row.kind === 'phase-end') return 0;
  if (row.kind === 'memory') return 1;
  if (row.kind === 'phase-start') return 2;
  return 3;
}

export function buildMobileStoryTimeline(args: {
  phases: StoryPhase[];
  events: StoryEvent[];
  birthDate: string;
  todayDate: string;
  expandedGapKeys?: ReadonlySet<string>;
}) {
  const { phases, events, birthDate, todayDate } = args;
  const expandedGapKeys = args.expandedGapKeys ?? new Set<string>();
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
    if (phase.endDate) {
      const endYear = Number(phase.endDate.slice(0, 4));
      addRow(endYear, {
        key: `phase-end:${phase.id}`,
        kind: 'phase-end',
        dateKey: phase.endDate,
        lanes: activeLanesAt(phases, laneByPhaseId, phase.endDate, todayDate),
        phase
      });
    }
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

  for (let year = newestYear; year >= oldestYear;) {
    const yearItems = rowsByYear.get(year) ?? [];
    if (yearItems.length > 0) {
      const yearDate = `${year}-12-31`;
      rows.push({ key: `year:${year}`, kind: 'year', year, dateKey: yearDate, lanes: activeLanesAt(phases, laneByPhaseId, yearDate, todayDate) });
      rows.push(...yearItems.sort((left, right) => (
        right.dateKey.localeCompare(left.dateKey)
        || rowTypeOrder(left) - rowTypeOrder(right)
        || left.key.localeCompare(right.key)
      )));
      year -= 1;
      continue;
    }

    const emptyYears: number[] = [];
    while (year >= oldestYear && !(rowsByYear.get(year)?.length)) {
      emptyYears.push(year);
      year -= 1;
    }

    if (emptyYears.length < 2) {
      for (const emptyYear of emptyYears) {
        const dateKey = `${emptyYear}-07-01`;
        rows.push({ key: `year:${emptyYear}`, kind: 'year', year: emptyYear, dateKey, lanes: activeLanesAt(phases, laneByPhaseId, dateKey, todayDate) });
      }
      continue;
    }

    const key = `gap:${emptyYears[0]}:${emptyYears.at(-1)}`;
    if (expandedGapKeys.has(key)) {
      for (const emptyYear of emptyYears) {
        const dateKey = `${emptyYear}-07-01`;
        rows.push({ key: `year:${emptyYear}`, kind: 'year', year: emptyYear, dateKey, lanes: activeLanesAt(phases, laneByPhaseId, dateKey, todayDate) });
      }
      continue;
    }

    const midpointYear = emptyYears[Math.floor(emptyYears.length / 2)]!;
    const midpointDate = `${midpointYear}-07-01`;
    rows.push({
      key,
      kind: 'gap',
      newestYear: emptyYears[0]!,
      oldestYear: emptyYears.at(-1)!,
      years: emptyYears,
      dateKey: midpointDate,
      lanes: activeLanesAt(phases, laneByPhaseId, midpointDate, todayDate)
    });
  }

  return { rows, laneByPhaseId, laneCount: Math.max(0, ...laneByPhaseId.values()) + 1 };
}
