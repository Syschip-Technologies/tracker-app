import { and, asc, eq, getTableColumns, sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteTable, SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { getDb } from '../client';
import { days, dayHabits, dayMedia, habits, habitConfigVersions, habitEntries,
  storyPhases, storyEvents, storyPlans, storyEventMedia, storyPhaseMedia, media,
  reminderAccountSettings, reminderSchedules, weeklyReviews } from '../schema';
import { fetchUserPreferences } from './userPreferences';

const PAGE_SIZE = 100;

type ExportSection = { name: string; table: AnySQLiteTable; keys: SQLiteColumn[] };
// Only personal content owners belong here. Billing, tokens and extraction sources
// must never be added to this allowlist.
const SECTIONS: ExportSection[] = [
  { name: 'days', table: days, keys: [days.date] },
  { name: 'dayHabits', table: dayHabits, keys: [dayHabits.dayDate, dayHabits.habitId] },
  { name: 'habits', table: habits, keys: [habits.id] },
  { name: 'habitConfigs', table: habitConfigVersions, keys: [habitConfigVersions.id] },
  { name: 'habitEntries', table: habitEntries, keys: [habitEntries.id] },
  { name: 'phases', table: storyPhases, keys: [storyPhases.id] },
  { name: 'events', table: storyEvents, keys: [storyEvents.id] },
  { name: 'plans', table: storyPlans, keys: [storyPlans.id] },
  { name: 'dayMedia', table: dayMedia, keys: [dayMedia.dayDate, dayMedia.mediaId] },
  { name: 'eventMedia', table: storyEventMedia, keys: [storyEventMedia.eventId, storyEventMedia.mediaId] },
  { name: 'phaseMedia', table: storyPhaseMedia, keys: [storyPhaseMedia.phaseId, storyPhaseMedia.mediaId] },
  { name: 'mediaManifest', table: media, keys: [media.id] },
  { name: 'reminderAccountSettings', table: reminderAccountSettings, keys: [reminderAccountSettings.userId] },
  { name: 'reminderSchedules', table: reminderSchedules, keys: [reminderSchedules.id] },
  { name: 'weeklyReflections', table: weeklyReviews, keys: [weeklyReviews.weekStart] }
];

async function* exportRows(userId: string, section: ExportSection) {
  const columns = getTableColumns(section.table);
  const keyNames = section.keys.map((key) => Object.keys(columns).find((name) => columns[name] === key)!);
  let cursor: unknown[] | null = null;
  while (true) {
    const after: SQL | undefined = cursor
      ? section.keys.length === 1
        ? sql`${section.keys[0]} > ${cursor[0]}`
        : sql`(${sql.join(section.keys, sql`, `)}) > (${sql.join(cursor.map((value) => sql`${value}`), sql`, `)})`
      : undefined;
    const rows = await getDb().select().from(section.table)
      .where(and(
        eq(columns.userId!, userId),
        after,
        section.name === 'weeklyReflections'
          ? sql`(${weeklyReviews.note} != '' OR ${weeklyReviews.selectedSourceId} IS NOT NULL)`
          : undefined
      ))
      .orderBy(...section.keys.map((key) => asc(key))).limit(PAGE_SIZE).all();
    for (const row of rows) {
      const { userId: _owner, ...content } = row;
      if (section.name === 'mediaManifest') {
        delete content.originalPathname;
        delete content.displayPathname;
        delete content.thumbPathname;
        content.downloadPath = `/api/media/${encodeURIComponent(String(row.id))}`;
        content.previewPath = `/api/media/${encodeURIComponent(String(row.id))}/thumb`;
      }
      if (section.name === 'weeklyReflections') {
        delete content.viewedAt;
        content.selectedSource = content.selectedSourceKind && content.selectedSourceId
          ? { kind: content.selectedSourceKind, id: content.selectedSourceId }
          : null;
        delete content.selectedSourceKind;
        delete content.selectedSourceId;
        content.revision = content.reflectionRevision;
        delete content.reflectionRevision;
      }
      yield content;
    }
    if (rows.length < PAGE_SIZE) return;
    cursor = keyNames.map((name) => rows.at(-1)![name]);
  }
}

/** Bounded keyset reads, emitted under stream backpressure. This is a live export,
 * not a transactionally frozen backup: concurrent edits may be observed per page.
 */
export async function* accountExportChunks(userId: string, exportedAt = new Date().toISOString()) {
  const preferences = await fetchUserPreferences(userId);
  yield JSON.stringify({ version: 2, exportedAt, consistency: 'live-paginated',
    mediaDownload: 'Authenticated GET downloadPath on the app API origin; cookie or Bearer session required. Originals are not embedded.',
    preferences: preferences?.prefs ?? {} }).slice(0, -1);
  for (const section of SECTIONS) {
    yield `,${JSON.stringify(section.name)}:[`;
    let first = true;
    for await (const row of exportRows(userId, section)) {
      yield `${first ? '' : ','}${JSON.stringify(row)}`;
      first = false;
    }
    yield ']';
  }
  yield '}';
}

export function accountExportStream(userId: string, exportedAt?: string) {
  const iterator = accountExportChunks(userId, exportedAt);
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(next.value));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() { await iterator.return(); }
  });
}
