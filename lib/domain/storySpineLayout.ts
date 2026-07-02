import type { StoryEvent, StoryPhase } from './story';
import { addDaysUTC, parseDateKeyToUTC, utcDateToDateKey } from './storyLayout';

export type StorySectionMode = 'calendar' | 'age';

export type StoryTimelineSection = {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  startYear: number;
  endYear: number;
};

export type StoryTimelineRow = {
  dateKey: string;
  events: StoryEvent[];
  phaseStarts: StoryPhase[];
};

export type StoryPhaseLaneSnapshot = {
  dateKey: string;
  laneByPhaseId: Map<string, number>;
  activePhaseIds: string[];
};

const clampDateToRange = (dateKey: string, min: string, max: string) => {
  if (dateKey < min) return min;
  if (dateKey > max) return max;
  return dateKey;
};

const addYearsDateKey = (dateKey: string, years: number) => {
  const base = parseDateKeyToUTC(dateKey);
  const next = new Date(base.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return utcDateToDateKey(next);
};

const compareDateDesc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

const compareDateAsc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function buildStoryTimelineSections(params: {
  birthDate: string;
  todayDate: string;
  mode: StorySectionMode;
}): StoryTimelineSection[] {
  const { birthDate, todayDate, mode } = params;
  if (todayDate < birthDate) return [];

  const birth = parseDateKeyToUTC(birthDate);
  const today = parseDateKeyToUTC(todayDate);
  const birthYear = birth.getUTCFullYear();
  const currentYear = today.getUTCFullYear();
  const sections: StoryTimelineSection[] = [];

  if (mode === 'calendar') {
    let decade = Math.floor(currentYear / 10) * 10;
    const minDecade = Math.floor(birthYear / 10) * 10;

    while (decade >= minDecade) {
      const startYear = decade;
      const endYear = decade + 9;
      const clampedStartYear = Math.max(startYear, birthYear);
      const clampedEndYear = Math.min(endYear, currentYear);
      let startDate = `${clampedStartYear}-01-01`;
      const endDate = clampedEndYear === currentYear ? todayDate : `${clampedEndYear}-12-31`;
      if (clampedStartYear === birthYear) startDate = birthDate;

      if (endDate >= startDate) {
        sections.push({
          key: `calendar-${decade}`,
          label: `${decade}s`,
          startDate,
          endDate,
          startYear: clampedStartYear,
          endYear: clampedEndYear
        });
      }

      decade -= 10;
    }

    return sections;
  }

  const ageInYears = Math.max(0, today.getUTCFullYear() - birth.getUTCFullYear() - (
    today.getUTCMonth() < birth.getUTCMonth()
    || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())
      ? 1
      : 0
  ));
  let bracket = Math.floor(ageInYears / 10) * 10;

  while (bracket >= 0) {
    const rawStart = addYearsDateKey(birthDate, bracket);
    const rawEndExclusive = addYearsDateKey(birthDate, bracket + 10);
    const rawEnd = utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(rawEndExclusive), -1));
    const startDate = clampDateToRange(rawStart, birthDate, todayDate);
    const endDate = clampDateToRange(rawEnd, birthDate, todayDate);
    if (endDate >= startDate) {
      const start = parseDateKeyToUTC(startDate);
      const end = parseDateKeyToUTC(endDate);
      sections.push({
        key: `age-${bracket}`,
        label: `${bracket}s`,
        startDate,
        endDate,
        startYear: start.getUTCFullYear(),
        endYear: end.getUTCFullYear()
      });
    }
    bracket -= 10;
  }

  return sections;
}

export function buildStoryTimelineRows(params: {
  events: StoryEvent[];
  phases: StoryPhase[];
  birthDate: string;
  todayDate: string;
}): StoryTimelineRow[] {
  const { events, phases, birthDate, todayDate } = params;
  const byDate = new Map<string, StoryTimelineRow>();

  const getOrCreate = (dateKey: string) => {
    const clamped = clampDateToRange(dateKey, birthDate, todayDate);
    const existing = byDate.get(clamped);
    if (existing) return existing;
    const created: StoryTimelineRow = { dateKey: clamped, events: [], phaseStarts: [] };
    byDate.set(clamped, created);
    return created;
  };

  for (const event of events) {
    getOrCreate(event.eventDate).events.push(event);
  }

  for (const phase of phases) {
    getOrCreate(phase.startDate).phaseStarts.push(phase);
  }

  const rows = Array.from(byDate.values()).sort((a, b) => compareDateDesc(a.dateKey, b.dateKey));
  for (const row of rows) {
    row.events.sort((a, b) => compareDateDesc(a.eventDate, b.eventDate) || a.title.localeCompare(b.title));
    row.phaseStarts.sort((a, b) => compareDateAsc(a.startDate, b.startDate) || a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
  }
  return rows;
}

export function buildStoryPhaseLaneSnapshots(params: {
  phases: StoryPhase[];
  rowDatesDesc: string[];
  todayDate: string;
}): StoryPhaseLaneSnapshot[] {
  const { phases, rowDatesDesc, todayDate } = params;
  const snapshots: StoryPhaseLaneSnapshot[] = [];

  for (const dateKey of rowDatesDesc) {
    const active = phases
      .filter((phase) => {
        const endDate = phase.endDate ?? todayDate;
        return phase.startDate <= dateKey && endDate >= dateKey;
      })
      .sort((a, b) => compareDateAsc(a.startDate, b.startDate) || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

    const laneByPhaseId = new Map<string, number>();
    active.forEach((phase, idx) => laneByPhaseId.set(phase.id, idx));

    snapshots.push({
      dateKey,
      laneByPhaseId,
      activePhaseIds: active.map((phase) => phase.id)
    });
  }

  return snapshots;
}

export function monthKeyForDate(dateKey: string) {
  return dateKey.slice(0, 7);
}
