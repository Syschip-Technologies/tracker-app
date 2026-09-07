import { eq } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import {
  days,
  habits,
  habitConfigVersions,
  habitEntries,
  storyPhases,
  storyEvents,
  storyBucketItems,
  storyPlans,
  media
} from '~~/server/db/schema';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const db = getDb();
  const exportedAt = new Date().toISOString();

  // Bounded reads for user data
  const [
    userDays,
    userHabits,
    userHabitConfigs,
    userHabitEntries,
    userPhases,
    userEvents,
    userBucketItems,
    userPrefs,
    userPlans,
    userMedia
  ] = await Promise.all([
    db.select().from(days).where(eq(days.userId, userId)).all(),
    db.select().from(habits).where(eq(habits.userId, userId)).all(),
    db.select().from(habitConfigVersions).where(eq(habitConfigVersions.userId, userId)).all(),
    db.select().from(habitEntries).where(eq(habitEntries.userId, userId)).all(),
    db.select().from(storyPhases).where(eq(storyPhases.userId, userId)).all(),
    db.select().from(storyEvents).where(eq(storyEvents.userId, userId)).all(),
    db.select().from(storyBucketItems).where(eq(storyBucketItems.userId, userId)).all(),
    fetchUserPreferences(userId),
    db.select().from(storyPlans).where(eq(storyPlans.userId, userId)).all(),
    db.select().from(media).where(eq(media.userId, userId)).all()
  ]);

  const sanitizedHabitConfigsByHabitId = new Map<string, typeof userHabitConfigs>();
  for (const config of userHabitConfigs) {
    const list = sanitizedHabitConfigsByHabitId.get(config.habitId) ?? [];
    list.push(config);
    sanitizedHabitConfigsByHabitId.set(config.habitId, list);
  }

  const exportPayload = {
    version: 1,
    exportedAt,
    days: userDays.map((d) => ({
      date: d.date,
      summary: d.text,
      journalEntry: d.journalEntry,
      color: d.color,
      statusSelections: d.statusSelectionsJson ? JSON.parse(d.statusSelectionsJson) : null,
      tagIds: d.tagIdsJson ? JSON.parse(d.tagIdsJson) : [],
      createdAt: d.createdAt,
      updatedAt: d.updatedAt
    })),
    habits: userHabits.map((h) => ({
      id: h.id,
      title: h.title,
      description: h.description,
      startDate: h.startDate,
      endDate: h.endDate,
      completedAt: h.completedAt,
      archivedAt: h.archivedAt,
      missedEntryMode: h.missedEntryMode,
      sortOrder: h.sortOrder,
      configs: sanitizedHabitConfigsByHabitId.get(h.id) ?? [],
      createdAt: h.createdAt,
      updatedAt: h.updatedAt
    })),
    habitEntries: userHabitEntries.map((e) => ({
      id: e.id,
      habitId: e.habitId,
      entryDate: e.entryDate,
      valueNumber: e.valueNumber,
      valueCount: e.valueCount,
      valueParts: e.valueParts,
      note: e.note,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt
    })),
    story: {
      phases: userPhases.map((p) => ({
        id: p.id,
        title: p.title,
        startDate: p.startDate,
        endDate: p.endDate,
        categoryId: p.categoryId,
        colorKey: p.colorKey,
        description: p.description,
        sortOrder: p.sortOrder,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt
      })),
      events: userEvents.map((ev) => ({
        id: ev.id,
        title: ev.title,
        eventDate: ev.eventDate,
        eventDatePrecision: ev.eventDatePrecision,
        eventDateApproximate: Boolean(ev.eventDateApproximate),
        categoryId: ev.categoryId,
        colorKey: ev.colorKey,
        description: ev.description,
        createdAt: ev.createdAt,
        updatedAt: ev.updatedAt
      })),
      bucketItems: userBucketItems.map((b) => ({
        id: b.id,
        title: b.title,
        targetDate: b.targetDate,
        status: b.status,
        colorKey: b.colorKey,
        description: b.description,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt
      })),
      categories: (userPrefs?.prefs?.storyCategories || []).map((c) => ({
        id: c.id,
        label: c.label,
        swatch: c.swatch,
        enabled: c.enabled,
        sortOrder: c.sortOrder
      })),
      plans: userPlans.map((pl) => ({
        id: pl.id,
        title: pl.title,
        targetDate: pl.targetDate,
        status: pl.status,
        colorKey: pl.colorKey,
        description: pl.description
      }))
    },
    mediaManifest: userMedia.map((m) => ({
      id: m.id,
      mediaKind: m.mediaKind,
      originalFilename: m.originalFilename,
      originalContentType: m.originalContentType,
      thumbContentType: m.thumbContentType,
      originalBytes: m.originalBytes,
      thumbBytes: m.thumbBytes,
      originalWidth: m.originalWidth,
      originalHeight: m.originalHeight,
      durationMs: m.durationMs,
      posterTimeMs: m.posterTimeMs,
      source: m.source,
      downloadPath: `/api/media/blob/${m.originalPathname}`,
      previewPath: `/api/media/blob/${m.thumbPathname}`,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt
    }))
  };

  disableCache(event);
  const dateStr = exportedAt.slice(0, 10);
  setResponseHeader(event, 'Content-Type', 'application/json; charset=utf-8');
  setResponseHeader(event, 'Content-Disposition', `attachment; filename="tracker-export-${dateStr}.json"`);

  return exportPayload;
});
