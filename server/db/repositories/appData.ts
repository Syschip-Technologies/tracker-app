import { executeD1Batch, getDb } from '../client';
import { dayHabits, dayMedia, days, habits, media } from '../schema';
import { unwrapRows } from '../utils';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import type { InferSelectModel } from 'drizzle-orm';
import { appDataUpsertSchema, dayEntrySchema, appDataHabitSchema } from '~~/lib/domain/appData';
import type { AppData } from '~~/lib/domain/appData';
import { assertQuotaAvailable, mapQuotaError } from '~~/server/utils/entitlements';
import type { MediaKind } from '~~/lib/domain/media';
import {
  dayColorSchema,
  deriveLegacyColorFromStatusSelections,
  mergeJournalDayMetadata,
  normalizeJournalDayMetadata,
  normalizeJournalStatusSelections,
  normalizeJournalTagIds
} from '~~/lib/domain/journal';
import { readMediaBlob } from '~~/server/utils/blobMedia';
import { getInternalCache, invalidateInternalCachePrefix, setInternalCache } from '~~/server/utils/internalCache';
import { semanticPlainText } from '~~/lib/domain/weeklyReview';

const nowIso = () => new Date().toISOString();
const isDateKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export type AppDataRange = { from: string; to: string };

const APP_DATA_CACHE_PREFIX = 'app-data:v1:';
const appDataUserCachePrefix = (userId: string) => `${APP_DATA_CACHE_PREFIX}${userId}:`;

export function invalidateAppDataCache(userId: string) {
  invalidateInternalCachePrefix(appDataUserCachePrefix(userId));
}

export function invalidateJournalMetaCache(userId: string) {
  invalidateInternalCachePrefix(`journal-meta:v1:${userId}`);
}

function parseAppData(payload: unknown) {
  const parsed = appDataUpsertSchema.parse(payload);
  return parsed;
}

type HabitRow = InferSelectModel<typeof habits>;
type DayRow = InferSelectModel<typeof days>;
type DayHabitRow = InferSelectModel<typeof dayHabits>;

const parseJsonColumn = (value: string | null | undefined): unknown => {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};

const serializeStatusSelections = (value: unknown): string | null => {
  const normalized = normalizeJournalStatusSelections(value);
  return Object.keys(normalized).length > 0 ? JSON.stringify(normalized) : null;
};

const serializeTagIds = (value: unknown): string | null => {
  const normalized = normalizeJournalTagIds(value);
  return normalized.length > 0 ? JSON.stringify(normalized) : null;
};

const normalizeStoredDayColor = (value: unknown) => {
  const parsed = dayColorSchema.safeParse(value);
  return parsed.success ? parsed.data : 'neutral';
};

function defaultRange(): AppDataRange {
  const now = new Date();
  const year = now.getUTCFullYear();
  const from = `${year}-01-01`;
  const to = now.toISOString().slice(0, 10);
  return { from, to };
}

function normalizeRange(range?: Partial<AppDataRange> | null): AppDataRange {
  const fallback = defaultRange();
  if (!range) return fallback;
  const from = isDateKey(range.from) ? range.from : fallback.from;
  const to = isDateKey(range.to) ? range.to : fallback.to;
  return from <= to ? { from, to } : { from: to, to: from };
}

function cacheKeyForRange(userId: string, range: AppDataRange) {
  return `${appDataUserCachePrefix(userId)}${range.from}:${range.to}`;
}

const APP_DATA_CACHE_TTL_MS = 20_000;
const APP_DATA_THUMB_PREVIEW_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function previewDimensions(row: {
  thumbWidth: number | null;
  thumbHeight: number | null;
  originalWidth: number | null;
  originalHeight: number | null;
}) {
  const valid = (value: number | null): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;
  if (valid(row.thumbWidth) && valid(row.thumbHeight)) return { width: row.thumbWidth, height: row.thumbHeight };
  if (valid(row.originalWidth) && valid(row.originalHeight)) return { width: row.originalWidth, height: row.originalHeight };
  return { width: null, height: null };
}

function appDataThumbPreviewCacheKey(pathname: string, contentType: string, byteSize: number | null) {
  return `app-data-thumb-preview:v1:${pathname}:${contentType}:${byteSize ?? 'unknown'}`;
}

async function buildInlineThumbPreview(
  pathname: string,
  contentType: string,
  byteSize: number | null
): Promise<string | null> {
  const cacheKey = appDataThumbPreviewCacheKey(pathname, contentType, byteSize);
  const cached = getInternalCache<string>(cacheKey);
  if (cached) {
    return cached;
  }

  const file = await readMediaBlob(pathname, contentType);
  if (!file) {
    return null;
  }

  const resolvedType = contentType || file.contentType || 'image/jpeg';
  const buffer = Buffer.from(file.body);
  const dataUrl = `data:${resolvedType};base64,${buffer.toString('base64')}`;
  setInternalCache(cacheKey, dataUrl, APP_DATA_THUMB_PREVIEW_CACHE_TTL_MS);
  return dataUrl;
}

async function resolveDayMediaSummary(
  userId: string,
  dayDate: string
): Promise<{
  mediaCount: number;
  mediaThumbUrl: string | null;
  mediaThumbPreviewUrl: string | null;
  mediaThumbKind: MediaKind | null;
  mediaThumbWidth: number | null;
  mediaThumbHeight: number | null;
  mediaThumbDurationMs: number | null;
}> {
  const db = getDb();

  const [countRow, firstMediaRow] = await Promise.all([
    db
      .select({
        count: sql<number>`count(*)`
      })
      .from(dayMedia)
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)))
      .get(),
    db
      .select({
        mediaId: dayMedia.mediaId,
        mediaKind: media.mediaKind,
        thumbPathname: media.thumbPathname,
        thumbContentType: media.thumbContentType,
        thumbBytes: media.thumbBytes,
        thumbWidth: media.thumbWidth,
        thumbHeight: media.thumbHeight,
        originalWidth: media.originalWidth,
        originalHeight: media.originalHeight,
        durationMs: media.durationMs
      })
      .from(dayMedia)
      .innerJoin(media, and(eq(dayMedia.userId, media.userId), eq(dayMedia.mediaId, media.id)))
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, dayDate)))
      .orderBy(asc(dayMedia.sortOrder), asc(dayMedia.createdAt))
      .limit(1)
      .get()
  ]);

  const mediaCount = Math.max(0, Math.trunc(Number(countRow?.count ?? 0) || 0));
  if (!firstMediaRow?.mediaId) {
    return {
      mediaCount,
      mediaThumbUrl: null,
      mediaThumbPreviewUrl: null,
      mediaThumbKind: null,
      mediaThumbWidth: null,
      mediaThumbHeight: null,
      mediaThumbDurationMs: null
    };
  }

  const mediaThumbUrl = `/api/media/${firstMediaRow.mediaId}/thumb`;
  const dimensions = previewDimensions(firstMediaRow);
  const mediaThumbPreviewUrl = await buildInlineThumbPreview(
    firstMediaRow.thumbPathname,
    firstMediaRow.thumbContentType,
    typeof firstMediaRow.thumbBytes === 'number' ? firstMediaRow.thumbBytes : null
  ).catch(() => {
    console.warn('[appData] inline_preview_failed', { code: 'preview_failed' });
    return null;
  });

  return {
    mediaCount,
    mediaThumbUrl,
    mediaThumbPreviewUrl,
    mediaThumbKind: (firstMediaRow.mediaKind as MediaKind | null) ?? null,
    mediaThumbWidth: dimensions.width,
    mediaThumbHeight: dimensions.height,
    mediaThumbDurationMs: typeof firstMediaRow.durationMs === 'number' && Number.isFinite(firstMediaRow.durationMs)
      ? Math.max(0, Math.round(firstMediaRow.durationMs))
      : null
  };
}

export async function fetchAppData(userId: string, range?: Partial<AppDataRange> | null): Promise<AppData> {
  const resolvedRange = normalizeRange(range);
  const cacheKey = cacheKeyForRange(userId, resolvedRange);
  const cached = getInternalCache<AppData>(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const db = getDb();
    const [dayRows, habitRows, dayHabitRows, dayMediaCountRows, dayMediaPreviewRows] = await Promise.all([
      db.select()
        .from(days)
        .where(and(eq(days.userId, userId), gte(days.date, resolvedRange.from), lte(days.date, resolvedRange.to)))
        .orderBy(asc(days.date)),
      db.select().from(habits).where(eq(habits.userId, userId)).orderBy(asc(habits.createdAt)),
      db.select()
        .from(dayHabits)
        .where(and(eq(dayHabits.userId, userId), gte(dayHabits.dayDate, resolvedRange.from), lte(dayHabits.dayDate, resolvedRange.to)))
      ,
      db
        .select({
          dayDate: dayMedia.dayDate,
          count: sql<number>`count(*)`
        })
        .from(dayMedia)
        .where(and(eq(dayMedia.userId, userId), gte(dayMedia.dayDate, resolvedRange.from), lte(dayMedia.dayDate, resolvedRange.to)))
        .groupBy(dayMedia.dayDate),
      db
        .select({
          dayDate: dayMedia.dayDate,
          mediaId: dayMedia.mediaId,
          mediaKind: media.mediaKind,
          thumbPathname: media.thumbPathname,
          thumbContentType: media.thumbContentType,
          thumbBytes: media.thumbBytes,
          thumbWidth: media.thumbWidth,
          thumbHeight: media.thumbHeight,
          originalWidth: media.originalWidth,
          originalHeight: media.originalHeight,
          durationMs: media.durationMs
        })
        .from(dayMedia)
        .innerJoin(media, and(eq(dayMedia.userId, media.userId), eq(dayMedia.mediaId, media.id)))
        .where(and(eq(dayMedia.userId, userId), gte(dayMedia.dayDate, resolvedRange.from), lte(dayMedia.dayDate, resolvedRange.to)))
        .orderBy(asc(dayMedia.dayDate), asc(dayMedia.sortOrder), asc(dayMedia.createdAt))
    ]) as [
      DayRow[],
      HabitRow[],
      DayHabitRow[],
      Array<{ dayDate: string; count: number }>,
      Array<{
        dayDate: string;
        mediaId: string;
        mediaKind: MediaKind;
        thumbPathname: string;
        thumbContentType: string;
        thumbBytes: number | null;
        thumbWidth: number | null;
        thumbHeight: number | null;
        originalWidth: number | null;
        originalHeight: number | null;
        durationMs: number | null;
      }>
    ];

    const completedMap = new Map<string, string[]>();
    for (const row of dayHabitRows) {
      if (!completedMap.has(row.dayDate)) {
        completedMap.set(row.dayDate, []);
      }
      completedMap.get(row.dayDate)!.push(row.habitId);
    }

    const mediaCountByDate = new Map<string, number>();
    for (const row of dayMediaCountRows ?? []) {
      const count = typeof row.count === 'number' && Number.isFinite(row.count) ? row.count : 0;
      mediaCountByDate.set(row.dayDate, Math.max(0, Math.trunc(count)));
    }

    const firstMediaByDate = new Map<string, {
      thumbUrl: string;
      mediaKind: MediaKind;
      thumbPathname: string;
      thumbContentType: string;
      thumbBytes: number | null;
      width: number | null;
      height: number | null;
      durationMs: number | null;
    }>();
    for (const row of dayMediaPreviewRows ?? []) {
      if (firstMediaByDate.has(row.dayDate)) continue;
      const dimensions = previewDimensions(row);
      firstMediaByDate.set(row.dayDate, {
        thumbUrl: `/api/media/${row.mediaId}/thumb`,
        mediaKind: row.mediaKind,
        thumbPathname: row.thumbPathname,
        thumbContentType: row.thumbContentType,
        thumbBytes: typeof row.thumbBytes === 'number' ? row.thumbBytes : null,
        width: dimensions.width,
        height: dimensions.height,
        durationMs: typeof row.durationMs === 'number' && Number.isFinite(row.durationMs)
          ? Math.max(0, Math.round(row.durationMs))
          : null
      });
    }

    const mediaPreviewByDate = new Map<string, {
      thumbUrl: string;
      thumbPreviewUrl: string | null;
      mediaKind: MediaKind;
      width: number | null;
      height: number | null;
      durationMs: number | null;
    }>();
    await Promise.all(
      Array.from(firstMediaByDate.entries()).map(async ([dayDate, row]) => {
        const thumbPreviewUrl = await buildInlineThumbPreview(
          row.thumbPathname,
          row.thumbContentType,
          row.thumbBytes
        ).catch(() => {
          console.warn('[appData] inline_preview_failed', { code: 'preview_failed' });
          return null;
        });

        mediaPreviewByDate.set(dayDate, {
          thumbUrl: row.thumbUrl,
          thumbPreviewUrl,
          mediaKind: row.mediaKind,
          width: row.width,
          height: row.height,
          durationMs: row.durationMs
        });
      })
    );

    const dayEntries: AppData['days'] = [];
    for (const row of dayRows) {
      const metadata = normalizeJournalDayMetadata({
        color: normalizeStoredDayColor(row.color),
        statusSelections: parseJsonColumn(row.statusSelectionsJson),
        tagIds: parseJsonColumn(row.tagIdsJson)
      });
      const mediaPreview = mediaPreviewByDate.get(row.date);
      const result = dayEntrySchema.safeParse({
        date: row.date,
        text: row.text,
        journalEntry: row.journalEntry,
        color: metadata.color,
        statusSelections: metadata.statusSelections,
        tagIds: metadata.tagIds,
        completedHabits: completedMap.get(row.date) ?? [],
        mediaCount: mediaCountByDate.get(row.date) ?? 0,
        mediaThumbUrl: mediaPreview?.thumbUrl ?? null,
        mediaThumbPreviewUrl: mediaPreview?.thumbPreviewUrl ?? null,
        mediaThumbKind: mediaPreview?.mediaKind ?? null,
        mediaThumbWidth: mediaPreview?.width ?? null,
        mediaThumbHeight: mediaPreview?.height ?? null,
        mediaThumbDurationMs: mediaPreview?.durationMs ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      });
      if (result.success) {
        dayEntries.push(result.data);
      } else {
        console.warn('[appData] invalid_day_row', { code: 'schema_invalid' });
      }
    }

    const habitEntries: AppData['habits'] = [];
    for (const row of habitRows) {
      const result = appDataHabitSchema.safeParse({
        id: row.id,
        title: row.title,
        startDate: row.startDate,
        completedAt: row.completedAt,
        description: row.description,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      });
      if (result.success) {
        habitEntries.push(result.data);
      } else {
        console.warn('[appData] invalid_habit_row', { code: 'schema_invalid' });
      }
    }

    const payload: AppData = { version: 1, days: dayEntries, habits: habitEntries };
    setInternalCache(cacheKey, payload, APP_DATA_CACHE_TTL_MS);
    return payload;
  }
  catch (error) {
    console.error('[appData] fetch_failed', { code: 'query_failed' });
    throw error;
  }
}

export type JournalMeta = {
  earliestDate: string | null;
  yearsWithEntries: number[];
};

const JOURNAL_META_CACHE_TTL_MS = 60_000;

export async function fetchJournalMeta(userId: string): Promise<JournalMeta> {
  const cacheKey = `journal-meta:v1:${userId}`;
  const cached = getInternalCache<JournalMeta>(cacheKey);
  if (cached) return cached;

  const db = getDb();
  const yearExpr = sql<string>`substr(${days.date}, 1, 4)`;

  const [earliestRow] = await db
    .select({ earliestDate: sql<string | null>`min(${days.date})` })
    .from(days)
    .where(eq(days.userId, userId));

  const yearRows = await db
    .select({ year: yearExpr })
    .from(days)
    .where(eq(days.userId, userId))
    .groupBy(yearExpr)
    .orderBy(asc(yearExpr));

  const yearsWithEntries = Array.from(
    new Set(
      (yearRows ?? [])
        .map((row) => Number.parseInt(row.year, 10))
        .filter((n) => Number.isFinite(n))
    )
  ).sort((a, b) => a - b);

  const payload: JournalMeta = {
    earliestDate: earliestRow?.earliestDate ?? null,
    yearsWithEntries
  };

  setInternalCache(cacheKey, payload, JOURNAL_META_CACHE_TTL_MS);
  return payload;
}

export async function saveAppData(userId: string, payload: unknown) {
  const parsed = parseAppData(payload);
  const validHabitIds = new Set(parsed.habits.map((habit) => habit.id));
  const now = nowIso();
  const db = getDb();
  const existingHabits = parsed.habits.length
    ? await db.select({ id: habits.id }).from(habits).where(eq(habits.userId, userId)).all()
    : [];
  const existingIds = new Set(existingHabits.map((habit) => habit.id));
  const requestedDelta = parsed.habits.filter((habit) => !existingIds.has(habit.id)).length;
  await assertQuotaAvailable(userId, 'active_habits', requestedDelta);

  const statements: Array<{ sql: string; params?: unknown[] }> = [];
  for (const habit of parsed.habits) {
    statements.push({
      sql: `INSERT INTO habits
        (id, title, start_date, completed_at, description, created_at, updated_at, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, id) DO UPDATE SET title=excluded.title, start_date=excluded.start_date,
          completed_at=excluded.completed_at, description=excluded.description, updated_at=excluded.updated_at`,
      params: [
        habit.id,
        habit.title,
        habit.startDate,
        habit.completedAt ?? null,
        habit.description ?? null,
        habit.createdAt ?? now,
        habit.updatedAt ?? now,
        userId
      ]
    });
  }

  for (const day of parsed.days) {
    const metadata = normalizeJournalDayMetadata({
      color: day.color,
      statusSelections: day.statusSelections,
      tagIds: day.tagIds
    });
    statements.push({
      sql: `INSERT INTO days
        (date, summary, journal_entry, color, status_selections_json, tag_ids_json, created_at, updated_at, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, date) DO UPDATE SET summary=excluded.summary, journal_entry=excluded.journal_entry,
          color=excluded.color, status_selections_json=excluded.status_selections_json,
          tag_ids_json=excluded.tag_ids_json, updated_at=excluded.updated_at`,
      params: [day.date, day.text ?? '', day.journalEntry ?? null, metadata.color,
        serializeStatusSelections(metadata.statusSelections), serializeTagIds(metadata.tagIds),
        day.createdAt ?? now, day.updatedAt ?? now, userId]
    });
    statements.push({ sql: 'DELETE FROM day_habits WHERE day_date=? AND user_id=?', params: [day.date, userId] });

    const uniqueHabitIds = Array.from(new Set(day.completedHabits ?? []))
      .filter((habitId) => validHabitIds.has(habitId));
    for (const habitId of uniqueHabitIds) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO day_habits (day_date, habit_id, user_id) VALUES (?, ?, ?)',
        params: [day.date, habitId, userId]
      });
    }
  }

  try {
    await executeD1Batch(statements);
  } catch (error) {
    await mapQuotaError(error, userId, 'active_habits', requestedDelta);
  }

  invalidateAppDataCache(userId);
  if (parsed.days.length) invalidateJournalMetaCache(userId);
}

export async function upsertDayEntry(userId: string, dateKey: string, patch: Partial<any>) {
  return (await upsertDayEntryWithOutcome(userId, dateKey, patch)).value;
}

export async function upsertDayEntryWithOutcome(userId: string, dateKey: string, patch: Partial<any>) {
  const now = nowIso();
  const db = getDb();

  const existingDayResult = await db.select().from(days).where(and(eq(days.date, dateKey), eq(days.userId, userId))).all();
  const existingDay = unwrapRows<DayRow>(existingDayResult)[0];
  const habitLinkResult = await db
    .select({ habitId: dayHabits.habitId })
    .from(dayHabits)
    .where(and(eq(dayHabits.dayDate, dateKey), eq(dayHabits.userId, userId)))
    .all();
  const existingHabitLinks = unwrapRows<{ habitId: string }>(habitLinkResult);
  const existingMediaLink = await db
    .select({ mediaId: dayMedia.mediaId })
    .from(dayMedia)
    .where(and(eq(dayMedia.dayDate, dateKey), eq(dayMedia.userId, userId)))
    .limit(1)
    .get();
  const typedExistingMediaLink = existingMediaLink as { mediaId: string } | undefined;
  const hasExistingMedia = !!typedExistingMediaLink?.mediaId;

  const baseMetadata = normalizeJournalDayMetadata({
    color: normalizeStoredDayColor(existingDay?.color),
    statusSelections: parseJsonColumn(existingDay?.statusSelectionsJson),
    tagIds: parseJsonColumn(existingDay?.tagIdsJson)
  });

  const normalizedPatchText = typeof patch.text === 'string' ? patch.text.trim() : undefined;
  const normalizedPatchJournal = patch.journalEntry === undefined
    ? undefined
    : typeof patch.journalEntry === 'string'
      ? patch.journalEntry.trim()
      : '';

  const textValue = (patch.text !== undefined ? normalizedPatchText ?? '' : existingDay?.text ?? '').trim();
  const journalValue = patch.journalEntry !== undefined
    ? normalizedPatchJournal ?? ''
    : (existingDay?.journalEntry ?? '').trim();
  const meaningfulJournalChanged = (
    patch.text !== undefined
    && semanticPlainText(textValue) !== ''
    && textValue !== (existingDay?.text ?? '').trim()
  ) || (
    patch.journalEntry !== undefined
    && semanticPlainText(journalValue) !== ''
    && journalValue !== (existingDay?.journalEntry ?? '').trim()
  );
  const metadata = mergeJournalDayMetadata(baseMetadata, {
    color: patch.color,
    statusSelections: patch.statusSelections,
    tagIds: patch.tagIds
  });

  // Build completed habits list
  let completedHabitsFinal: string[];
  if (Array.isArray(patch.completedHabits)) {
    const habitResult = await db.select({ id: habits.id }).from(habits).where(eq(habits.userId, userId)).all();
    const validHabitIds = new Set(unwrapRows<{ id: string }>(habitResult).map((habit) => habit.id));
    completedHabitsFinal = Array.from(
      new Set(patch.completedHabits.filter((id): id is string => typeof id === 'string' && validHabitIds.has(id)))
    );
  } else {
    completedHabitsFinal = existingHabitLinks.map((link) => link.habitId);
  }

  const hasContent =
    textValue.length > 0 ||
    journalValue.length > 0 ||
    completedHabitsFinal.length > 0 ||
    Object.keys(metadata.statusSelections).length > 0 ||
    metadata.tagIds.length > 0 ||
    hasExistingMedia;

  if (!hasContent) {
    await db.delete(dayHabits).where(and(eq(dayHabits.dayDate, dateKey), eq(dayHabits.userId, userId))).run();
    await db.delete(days).where(and(eq(days.date, dateKey), eq(days.userId, userId))).run();
    invalidateAppDataCache(userId);
    invalidateJournalMetaCache(userId);
    return { value: null, meaningfulJournalChanged: false };
  }

  const createdAtValue = existingDay?.createdAt ?? now;
  const updatedAtValue = patch.updatedAt ?? now;

  await db.insert(days)
    .values({
      date: dateKey,
      text: textValue,
      journalEntry: journalValue || null,
      color: metadata.color,
      statusSelectionsJson: serializeStatusSelections(metadata.statusSelections),
      tagIdsJson: serializeTagIds(metadata.tagIds),
      createdAt: createdAtValue,
      updatedAt: updatedAtValue,
      userId
    })
    .onConflictDoUpdate({
      target: [days.userId, days.date],
      set: {
        text: textValue,
        journalEntry: journalValue || null,
        color: metadata.color,
        statusSelectionsJson: serializeStatusSelections(metadata.statusSelections),
        tagIdsJson: serializeTagIds(metadata.tagIds),
        updatedAt: updatedAtValue
      }
    })
    .run();

  await db.delete(dayHabits).where(and(eq(dayHabits.dayDate, dateKey), eq(dayHabits.userId, userId))).run();

  if (completedHabitsFinal.length > 0) {
    const links = completedHabitsFinal.map((habitId) => ({ dayDate: dateKey, habitId, userId }));
    await db.insert(dayHabits)
      .values(links)
      .onConflictDoNothing({ target: [dayHabits.userId, dayHabits.dayDate, dayHabits.habitId] })
      .run();
  }

  invalidateAppDataCache(userId);
  invalidateJournalMetaCache(userId);
  const mediaSummary = await resolveDayMediaSummary(userId, dateKey);
  return { value: dayEntrySchema.parse({
    date: dateKey,
    text: textValue,
    journalEntry: journalValue || null,
    color: metadata.color,
    statusSelections: metadata.statusSelections,
    tagIds: metadata.tagIds,
    completedHabits: completedHabitsFinal,
    mediaCount: mediaSummary.mediaCount,
    mediaThumbUrl: mediaSummary.mediaThumbUrl,
    mediaThumbPreviewUrl: mediaSummary.mediaThumbPreviewUrl,
    mediaThumbKind: mediaSummary.mediaThumbKind,
    mediaThumbWidth: mediaSummary.mediaThumbWidth,
    mediaThumbHeight: mediaSummary.mediaThumbHeight,
    mediaThumbDurationMs: mediaSummary.mediaThumbDurationMs,
    createdAt: createdAtValue,
    updatedAt: updatedAtValue
  }), meaningfulJournalChanged };
}

export async function removeJournalMetadataReferences(
  userId: string,
  payload: {
    statusOptions?: Array<{ seriesId: string; optionId: string }>;
    tagIds?: string[];
  }
) {
  const statusOptions = (payload.statusOptions ?? [])
    .map((item) => ({
      seriesId: typeof item.seriesId === 'string' ? item.seriesId.trim() : '',
      optionId: typeof item.optionId === 'string' ? item.optionId.trim() : ''
    }))
    .filter((item) => item.seriesId && item.optionId);
  const tagIdsToRemove = new Set(normalizeJournalTagIds(payload.tagIds ?? []));

  if (statusOptions.length === 0 && tagIdsToRemove.size === 0) {
    return { updatedDays: 0 };
  }

  const db = getDb();
  const rows = await db
    .select({
      date: days.date,
      color: days.color,
      statusSelectionsJson: days.statusSelectionsJson,
      tagIdsJson: days.tagIdsJson
    })
    .from(days)
    .where(eq(days.userId, userId))
    .all() as Array<{
      date: string;
      color: string;
      statusSelectionsJson: string | null;
      tagIdsJson: string | null;
    }>;

  const now = nowIso();
  let updatedDays = 0;

  for (const row of rows) {
    let statusSelections = normalizeJournalStatusSelections(parseJsonColumn(row.statusSelectionsJson));
    const tagIds = normalizeJournalTagIds(parseJsonColumn(row.tagIdsJson));
    let changed = false;

    for (const item of statusOptions) {
      if (statusSelections[item.seriesId] === item.optionId) {
        const { [item.seriesId]: _removed, ...rest } = statusSelections;
        statusSelections = rest;
        changed = true;
      }
    }

    const nextTagIds = tagIds.filter((tagId) => !tagIdsToRemove.has(tagId));
    if (nextTagIds.length !== tagIds.length) {
      changed = true;
    }

    if (!changed) continue;

    await db
      .update(days)
      .set({
        color: deriveLegacyColorFromStatusSelections(statusSelections),
        statusSelectionsJson: serializeStatusSelections(statusSelections),
        tagIdsJson: serializeTagIds(nextTagIds),
        updatedAt: now
      })
      .where(and(eq(days.userId, userId), eq(days.date, row.date)))
      .run();

    updatedDays += 1;
  }

  if (updatedDays > 0) {
    invalidateAppDataCache(userId);
    invalidateJournalMetaCache(userId);
  }

  return { updatedDays };
}

export async function countJournalMetadataReferences(
  userId: string,
  target:
    | { kind: 'status'; seriesId: string; optionId: string }
    | { kind: 'tag'; tagId: string }
) {
  const db = getDb();
  const rows = await db
    .select({
      statusSelectionsJson: days.statusSelectionsJson,
      tagIdsJson: days.tagIdsJson
    })
    .from(days)
    .where(eq(days.userId, userId))
    .all() as Array<{
      statusSelectionsJson: string | null;
      tagIdsJson: string | null;
    }>;

  let usedDays = 0;
  for (const row of rows) {
    if (target.kind === 'status') {
      const statusSelections = normalizeJournalStatusSelections(parseJsonColumn(row.statusSelectionsJson));
      if (statusSelections[target.seriesId] === target.optionId) {
        usedDays += 1;
      }
      continue;
    }

    const tagIds = normalizeJournalTagIds(parseJsonColumn(row.tagIdsJson));
    if (tagIds.includes(target.tagId)) {
      usedDays += 1;
    }
  }

  return { usedDays };
}
