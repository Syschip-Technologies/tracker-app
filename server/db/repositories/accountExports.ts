import crypto from 'node:crypto';
import { and, asc, eq, gt, gte, lte, or, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { executeD1Batch, getDb } from '../client';
import {
  accountAnalyticsMeasurement, accountExportArtifacts, accountExportJobs, accountLifecycle, analyticsConsent,
  dayHabits, dayMedia, days, habitConfigVersions, habitEntries, habits, media,
  reminderAccountSettings, reminderSchedules, storyEvents, weeklyReviews,
  storyEventMedia, storyPhaseMedia, storyPhases, storyPlans, userPreferences
} from '../schema';
import { userPreferencesSchema } from '~~/lib/domain/userPreferences';
import {
  ACCOUNT_EXPORT_FORMAT, ACCOUNT_EXPORT_SCHEMA_VERSION,
  accountExportManifestSchema, exportHabitConfigSchema, exportHabitEntrySchema,
  exportHabitBaseSchema, exportJournalEntrySchema, exportMediaSchema, exportStoryEventSchema,
  exportStoryPhaseSchema, exportStoryPlanSchema, exportWeeklyReflectionSchema, markdownLabel, parseStoredJson, safeExportMediaPath,
  accountExportStatusSchema, type AccountExportManifest
} from '~~/lib/domain/accountExport';

const PAGE_SIZE = 100;
const SNAPSHOT_PAGE_ROWS = 25;
const SNAPSHOT_PAGE_BYTES = 2 * 1024 * 1024;
const textEncoder = new TextEncoder();
const nowIso = () => new Date().toISOString();

function savedMediaPredicate() {
  return sql`(EXISTS (SELECT 1 FROM day_media saved_day
      WHERE saved_day.user_id=${media.userId} AND saved_day.media_id=${media.id})
    OR EXISTS (SELECT 1 FROM story_event_media saved_event
      WHERE saved_event.user_id=${media.userId} AND saved_event.media_id=${media.id})
    OR EXISTS (SELECT 1 FROM story_phase_media saved_phase
      WHERE saved_phase.user_id=${media.userId} AND saved_phase.media_id=${media.id}))`;
}

function parsedObject(value: string | null | undefined, field: string) {
  const parsed = parseStoredJson(value, field);
  if (parsed == null) return {};
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`export_invalid_json:${field}`);
  }
  return parsed as Record<string, unknown>;
}

function parsedArray(value: string | null | undefined, field: string) {
  const parsed = parseStoredJson(value, field);
  if (parsed == null) return [];
  if (!Array.isArray(parsed)) throw new Error(`export_invalid_json:${field}`);
  return parsed;
}

async function* jsonArray(items: AsyncIterable<unknown>) {
  yield '[';
  let first = true;
  for await (const item of items) {
    yield `${first ? '' : ','}${JSON.stringify(item)}`;
    first = false;
  }
  yield ']';
}

async function rawPreferences(userId: string) {
  const row = await getDb().select({ prefs: userPreferences.prefs }).from(userPreferences)
    .where(eq(userPreferences.userId, userId)).get();
  if (!row) return userPreferencesSchema.parse({});
  let parsed: unknown;
  try { parsed = JSON.parse(row.prefs); } catch { throw new Error('export_invalid_json:preferences'); }
  return userPreferencesSchema.parse(parsed);
}

async function privacyExport(userId: string) {
  const [consent, measurement] = await Promise.all([
    getDb().select().from(analyticsConsent).where(eq(analyticsConsent.userId, userId)).get(),
    getDb().select().from(accountAnalyticsMeasurement).where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  ]);
  return {
    optionalUsageAnalytics: consent
      ? { state: consent.state, revision: consent.revision, decidedAt: consent.decidedAt, source: consent.source }
      : { state: 'unknown', revision: 0, decidedAt: null, source: null },
    activationMeasurement: measurement ? {
      version: 1, observedFromAt: measurement.observedFromAt, verifiedSignupAt: measurement.verifiedSignupAt,
      cohortEligible: Boolean(measurement.cohortEligible), signupEmittedAt: measurement.signupEmittedAt,
      storyThresholdAt: measurement.storyThresholdAt, qualifyingActionAt: measurement.qualifyingActionAt,
      storyViewedAt: measurement.storyViewedAt, activatedAt: measurement.activatedAt,
      acquisition: {
        source: measurement.acquisitionSource,
        medium: measurement.acquisitionMedium,
        campaign: measurement.acquisitionCampaign
      }
    } : null
  } as const;
}

function settingsFromPreferences(prefs: ReturnType<typeof userPreferencesSchema.parse>) {
  return {
    profile: {
      displayName: prefs.displayName,
      storyBirthDate: prefs.storyBirthDate,
      storyLifeExpectancyYears: prefs.storyLifeExpectancyYears
    },
    settings: {
      appearance: {
        theme: prefs.theme, bodyFont: prefs.bodyFont, titleFont: prefs.titleFont,
        neutralPalette: prefs.neutralPalette, sidebarPinned: prefs.sidebarPinned
      },
      journal: {
        layout: prefs.journalLayout, viewMode: prefs.mode, mobileView: prefs.journalMobileView,
        listSortOrder: prefs.journalListSortOrder, calendarSortOrder: prefs.journalCalendarSortOrder,
        currentMonthSummaryOpen: prefs.journalCurrentMonthSummaryOpen,
        showMonthFlowWeekSeparator: prefs.showMonthFlowWeekSeparator,
        weekStartsOn: prefs.weekStartsOn, expandMonthsWithData: prefs.expandMonthsWithData,
        showMonths: prefs.journalShowMonths, statusColoringMode: prefs.journalCardStatusColoringMode,
        tintStatusGroupId: prefs.journalCardTintStatusSeriesId
      },
      habits: {
        showHistoryFooter: prefs.habitsShowHistoryFooter, sectionCollapse: prefs.habitsSectionCollapse,
        mobileDivideIntoSections: prefs.mobileHabitsDivideIntoSections,
        showStreakPill: prefs.habitsShowStreakPill, usePartialFill: prefs.habitsUsePartialFill,
        homeShowStatusFilters: prefs.homeHabitsShowStatusFilters
      },
      story: {
        timezone: prefs.storyTimeZone, showStats: prefs.storyShowStats,
        descriptionDisplayMode: prefs.storyDescriptionDisplayMode
      }
    },
    metadata: {
      journalStatusGroups: prefs.journalStatusSeries.map(group => ({
        id: group.id, label: group.label, source: group.source, enabled: group.enabled,
        options: group.options.map(option => ({
          id: option.id, label: option.label, swatch: option.swatch, order: option.sortOrder
        }))
      })),
      journalTags: prefs.journalTags.map(tag => ({
        id: tag.id, label: tag.label, swatch: tag.swatch, order: tag.sortOrder, enabled: tag.enabled
      })),
      storyCategories: prefs.storyCategories.map(category => ({
        id: category.id, label: category.label, swatch: category.swatch,
        order: category.sortOrder, enabled: category.enabled
      }))
    }
  };
}

async function reminderExport(userId: string) {
  const db = getDb();
  const [account, schedules] = await Promise.all([
    db.select().from(reminderAccountSettings).where(eq(reminderAccountSettings.userId, userId)).get(),
    db.select().from(reminderSchedules).where(eq(reminderSchedules.userId, userId))
      .orderBy(asc(reminderSchedules.id)).all()
  ]);
  return {
    account: account ? {
      deliveryOptIn: Boolean(account.deliveryOptIn), timezone: account.timezone,
      reactivationEnabled: Boolean(account.reactivationEnabled), contextualOfferState: account.contextualOfferState,
      createdAt: account.createdAt, updatedAt: account.updatedAt
    } : null,
    schedules: schedules.map(row => ({
      id: row.id, kind: row.kind, habitId: row.habitId, title: row.title,
      destination: row.destination, time: row.time,
      daysOfWeek: parsedArray(row.daysOfWeek, `reminder:${row.id}:days`),
      timezone: row.timezone, enabled: Boolean(row.enabled),
      pausedDueToDowngrade: Boolean(row.pausedDueToDowngrade),
      createdAt: row.createdAt, updatedAt: row.updatedAt
    }))
  };
}

async function* weeklyReflectionRows(userId: string, cursor: string | null = null, maxRows = Number.POSITIVE_INFINITY) {
  let current = cursor
  let emitted = 0
  while (emitted < maxRows) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted)
    const rows = await getDb().select().from(weeklyReviews).where(and(
      eq(weeklyReviews.userId, userId), current ? gt(weeklyReviews.weekStart, current) : undefined,
      sql`(${weeklyReviews.note} != '' OR ${weeklyReviews.selectedSourceId} IS NOT NULL)`
    )).orderBy(asc(weeklyReviews.weekStart)).limit(limit).all()
    for (const row of rows) {
      yield exportWeeklyReflectionSchema.parse({
        weekStart: row.weekStart,
        weekEndExclusive: row.weekEndExclusive,
        timezone: row.timezone,
        note: row.note,
        selectedSource: row.selectedSourceKind && row.selectedSourceId
          ? { kind: row.selectedSourceKind, id: row.selectedSourceId }
          : null,
        revision: row.reflectionRevision,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      })
      emitted += 1
    }
    if (rows.length < limit) return
    current = rows.at(-1)!.weekStart
  }
}

function idsByParent(rows: Array<{ parent: string; id: string }>) {
  const grouped = new Map<string, string[]>();
  for (const row of rows) {
    const ids = grouped.get(row.parent) ?? [];
    ids.push(row.id);
    grouped.set(row.parent, ids);
  }
  return grouped;
}

async function* journalRows(
  userId: string,
  providedPreferences?: Awaited<ReturnType<typeof rawPreferences>>,
  initialCursor: string | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  const prefs = providedPreferences ?? await rawPreferences(userId);
  const statusGroups = new Map(prefs.journalStatusSeries.map(group => [
    group.id, new Set(group.options.map(option => option.id))
  ]));
  const tagIds = new Set(prefs.journalTags.map(tag => tag.id));
  let cursor: string | null = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(days).where(and(
      eq(days.userId, userId), cursor ? gt(days.date, cursor) : undefined
    )).orderBy(asc(days.date)).limit(limit).all();
    if (!rows.length) return;
    // Read relationships once per contiguous keyset page. Range predicates keep
    // the D1 bind count constant even for the legacy 100-row streaming reader.
    const first = rows[0]!.date;
    const last = rows.at(-1)!.date;
    const [linkedMedia, linkedHabits] = await Promise.all([
      getDb().select({ parent: dayMedia.dayDate, id: dayMedia.mediaId }).from(dayMedia)
        .where(and(eq(dayMedia.userId, userId), gte(dayMedia.dayDate, first), lte(dayMedia.dayDate, last)))
        .orderBy(asc(dayMedia.sortOrder), asc(dayMedia.createdAt), asc(dayMedia.mediaId)).all(),
      getDb().select({ parent: dayHabits.dayDate, id: dayHabits.habitId }).from(dayHabits)
        .where(and(eq(dayHabits.userId, userId), gte(dayHabits.dayDate, first), lte(dayHabits.dayDate, last)))
        .orderBy(asc(dayHabits.habitId)).all()
    ]);
    const mediaByDate = idsByParent(linkedMedia);
    const habitsByDate = idsByParent(linkedHabits);
    for (const row of rows) {
      const statusSelections = parsedObject(row.statusSelectionsJson, `day:${row.date}:statuses`);
      const selectedTagIds = parsedArray(row.tagIdsJson, `day:${row.date}:tags`);
      yield exportJournalEntrySchema.parse({
        id: `day:${row.date}`, date: row.date, summary: row.text,
        journalText: row.journalEntry ?? null, color: row.color,
        statusSelections,
        tagIds: selectedTagIds,
        unresolvedStatusReferences: Object.entries(statusSelections).flatMap(([groupId, optionId]) => (
          typeof optionId === 'string' && statusGroups.get(groupId)?.has(optionId) ? [] : [`${groupId}:${String(optionId)}`]
        )),
        unresolvedTagIds: selectedTagIds.filter((id): id is string => typeof id === 'string' && !tagIds.has(id)),
        legacyCompletedHabitIds: habitsByDate.get(row.date) ?? [],
        mediaIds: mediaByDate.get(row.date) ?? [],
        createdAt: row.createdAt, updatedAt: row.updatedAt
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    cursor = rows.at(-1)!.date;
  }
}

async function* habitConfigRows(
  userId: string,
  habitId: string,
  initialCursor: { effectiveFrom: string; id: string } | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  let cursor = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(habitConfigVersions).where(and(
      eq(habitConfigVersions.userId, userId), eq(habitConfigVersions.habitId, habitId),
      cursor ? or(
        gt(habitConfigVersions.effectiveFrom, cursor.effectiveFrom),
        and(eq(habitConfigVersions.effectiveFrom, cursor.effectiveFrom), gt(habitConfigVersions.id, cursor.id))
      ) : undefined
    )).orderBy(asc(habitConfigVersions.effectiveFrom), asc(habitConfigVersions.id)).limit(limit).all();
    for (const row of rows) {
      yield exportHabitConfigSchema.parse({
        id: row.id, effectiveFrom: row.effectiveFrom, trackingMode: row.trackingMode, direction: row.direction,
        booleanCount: row.booleanCount, booleanOncePerDay: Boolean(row.booleanOncePerDay),
        booleanInterval: row.booleanInterval, booleanUnit: row.booleanUnit,
        measurementCategory: row.measurementCategory, measurementUnit: row.measurementUnit,
        measurementTimeFormat: row.measurementTimeFormat, measurementGoalValue: row.measurementGoalValue,
        measurementGoalUnit: row.measurementGoalUnit,
        measurementGoalParts: parseStoredJson(row.measurementGoalParts, `habit-config:${row.id}:goal-parts`),
        measurementEveryInterval: row.measurementEveryInterval, measurementEveryUnit: row.measurementEveryUnit,
        measurementEveryCount: row.measurementEveryCount,
        measurementCountLabelSingular: row.measurementCountLabelSingular,
        measurementCountLabelPlural: row.measurementCountLabelPlural,
        customCountLabel: Boolean(row.customCountLabel), createdAt: row.createdAt, updatedAt: row.updatedAt
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    const last = rows.at(-1)!;
    cursor = { effectiveFrom: last.effectiveFrom, id: last.id };
  }
}

async function* habitHistoryRows(
  userId: string,
  habitId: string,
  initialCursor: { entryDate: string; id: string } | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  let cursor = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(habitEntries).where(and(
      eq(habitEntries.userId, userId), eq(habitEntries.habitId, habitId),
      cursor ? or(
        gt(habitEntries.entryDate, cursor.entryDate),
        and(eq(habitEntries.entryDate, cursor.entryDate), gt(habitEntries.id, cursor.id))
      ) : undefined
    )).orderBy(asc(habitEntries.entryDate), asc(habitEntries.id)).limit(limit).all();
    for (const row of rows) {
      yield exportHabitEntrySchema.parse({
        id: row.id, date: row.entryDate, valueNumber: row.valueNumber, valueCount: row.valueCount,
        valueParts: parseStoredJson(row.valueParts, `habit-entry:${row.id}:parts`), note: row.note,
        createdAt: row.createdAt, updatedAt: row.updatedAt
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    const last = rows.at(-1)!;
    cursor = { entryDate: last.entryDate, id: last.id };
  }
}

async function* habitJsonChunks(userId: string) {
  let cursor: string | null = null;
  yield '[';
  let first = true;
  while (true) {
    const rows = await getDb().select().from(habits).where(and(
      eq(habits.userId, userId), cursor ? gt(habits.id, cursor) : undefined
    )).orderBy(asc(habits.id)).limit(PAGE_SIZE).all();
    for (const row of rows) {
      const value = mapHabitBase(row);
      yield `${first ? '' : ','}${JSON.stringify(value).slice(0, -1)},"configurations":`;
      yield* jsonArray(habitConfigRows(userId, row.id));
      yield ',"entries":';
      yield* jsonArray(habitHistoryRows(userId, row.id));
      yield '}';
      first = false;
    }
    if (rows.length < PAGE_SIZE) break;
    cursor = rows.at(-1)!.id;
  }
  yield ']';
}

function mapHabitBase(row: typeof habits.$inferSelect) {
  return exportHabitBaseSchema.parse({
    id: row.id, title: row.title, description: row.description, startDate: row.startDate,
    endDate: row.endDate, completedAt: row.completedAt, archivedAt: row.archivedAt,
    archivePeriods: parseStoredJson(row.archivePeriodsJson, `habit:${row.id}:archive-periods`),
    missedEntryMode: row.missedEntryMode, order: row.sortOrder, currentConfigId: row.currentConfigId,
    createdAt: row.createdAt, updatedAt: row.updatedAt
  });
}

async function storyMediaIds(userId: string, kind: 'event' | 'phase', first: string, last: string) {
  const table = kind === 'event' ? storyEventMedia : storyPhaseMedia;
  const parent = kind === 'event' ? storyEventMedia.eventId : storyPhaseMedia.phaseId;
  const rows = await getDb().select({ parent, id: table.mediaId })
    .from(table).where(and(eq(table.userId, userId), gte(parent, first), lte(parent, last)))
    .orderBy(asc(table.sortOrder), asc(table.createdAt), asc(table.mediaId)).all();
  return idsByParent(rows);
}

async function* phaseRows(
  userId: string,
  knownCategoryIds: Set<string>,
  initialCursor: string | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  let cursor = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(storyPhases).where(and(
      eq(storyPhases.userId, userId), cursor ? gt(storyPhases.id, cursor) : undefined
    )).orderBy(asc(storyPhases.id)).limit(limit).all();
    if (!rows.length) return;
    const linkedMedia = await storyMediaIds(userId, 'phase', rows[0]!.id, rows.at(-1)!.id);
    for (const row of rows) {
      yield exportStoryPhaseSchema.parse({
        id: row.id, title: row.title, description: row.description, startDate: row.startDate,
        startDatePrecision: row.startDatePrecision,
        endDate: row.endDate, endDatePrecision: row.endDatePrecision, categoryId: row.categoryId,
        categoryUnresolved: Boolean(row.categoryId && !knownCategoryIds.has(row.categoryId)),
        color: row.colorKey, order: row.sortOrder, mediaIds: linkedMedia.get(row.id) ?? [],
        createdAt: row.createdAt, updatedAt: row.updatedAt
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    cursor = rows.at(-1)!.id;
  }
}

async function* eventRows(
  userId: string,
  knownCategoryIds: Set<string>,
  initialCursor: string | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  let cursor = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(storyEvents).where(and(
      eq(storyEvents.userId, userId), cursor ? gt(storyEvents.id, cursor) : undefined
    )).orderBy(asc(storyEvents.id)).limit(limit).all();
    if (!rows.length) return;
    const linkedMedia = await storyMediaIds(userId, 'event', rows[0]!.id, rows.at(-1)!.id);
    for (const row of rows) {
      yield exportStoryEventSchema.parse({
        id: row.id, title: row.title, description: row.description, date: row.eventDate,
        datePrecision: row.eventDatePrecision,
        categoryId: row.categoryId,
        categoryUnresolved: Boolean(row.categoryId && !knownCategoryIds.has(row.categoryId)),
        legacyCategory: row.category, color: row.colorKey,
        phaseId: row.phaseId, mediaIds: linkedMedia.get(row.id) ?? [],
        createdAt: row.createdAt, updatedAt: row.updatedAt
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    cursor = rows.at(-1)!.id;
  }
}

async function* planRows(
  userId: string,
  initialCursor: string | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  let cursor = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(storyPlans).where(and(
      eq(storyPlans.userId, userId), cursor ? gt(storyPlans.id, cursor) : undefined
    )).orderBy(asc(storyPlans.id)).limit(limit).all();
    for (const row of rows) {
      yield exportStoryPlanSchema.parse({
        id: row.id, title: row.title, description: row.description, targetDate: row.targetDate,
        status: row.status, color: row.colorKey, createdAt: row.createdAt, updatedAt: row.updatedAt
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    cursor = rows.at(-1)!.id;
  }
}

async function mediaLinks(userId: string, first: string, last: string) {
  const db = getDb();
  const [journal, events, phases] = await Promise.all([
    db.select({ mediaId: dayMedia.mediaId, id: dayMedia.dayDate, order: dayMedia.sortOrder }).from(dayMedia)
      .where(and(eq(dayMedia.userId, userId), gte(dayMedia.mediaId, first), lte(dayMedia.mediaId, last))).all(),
    db.select({ mediaId: storyEventMedia.mediaId, id: storyEventMedia.eventId, order: storyEventMedia.sortOrder }).from(storyEventMedia)
      .where(and(eq(storyEventMedia.userId, userId), gte(storyEventMedia.mediaId, first), lte(storyEventMedia.mediaId, last))).all(),
    db.select({ mediaId: storyPhaseMedia.mediaId, id: storyPhaseMedia.phaseId, order: storyPhaseMedia.sortOrder }).from(storyPhaseMedia)
      .where(and(eq(storyPhaseMedia.userId, userId), gte(storyPhaseMedia.mediaId, first), lte(storyPhaseMedia.mediaId, last))).all()
  ]);
  const grouped = new Map<string, ReturnType<typeof exportMediaSchema.parse>['links']>();
  for (const row of [
    ...journal.map(row => ({ ...row, kind: 'journal' as const, id: `day:${row.id}` })),
    ...events.map(row => ({ ...row, kind: 'event' as const })),
    ...phases.map(row => ({ ...row, kind: 'phase' as const }))
  ]) {
    const links = grouped.get(row.mediaId) ?? [];
    links.push({ kind: row.kind, id: row.id, order: row.order });
    grouped.set(row.mediaId, links);
  }
  for (const links of grouped.values()) links.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id) || a.order - b.order);
  return grouped;
}

export async function* mediaRows(
  userId: string,
  initialCursor: string | null = null,
  maxRows = Number.POSITIVE_INFINITY
) {
  let cursor = initialCursor;
  let emitted = 0;
  while (true) {
    const limit = Math.min(PAGE_SIZE, maxRows - emitted);
    if (limit <= 0) return;
    const rows = await getDb().select().from(media).where(and(
      eq(media.userId, userId), savedMediaPredicate(), cursor ? gt(media.id, cursor) : undefined
    )).orderBy(asc(media.id)).limit(limit).all();
    if (!rows.length) return;
    const linksByMedia = await mediaLinks(userId, rows[0]!.id, rows.at(-1)!.id);
    for (const row of rows) {
      if (!Number.isSafeInteger(row.originalBytes) || (row.originalBytes ?? -1) < 0) {
        throw new Error('media_unavailable');
      }
      yield exportMediaSchema.parse({
        id: row.id, path: safeExportMediaPath(row.id, row.originalContentType),
        originalFilename: row.originalFilename, mimeType: row.originalContentType,
        bytes: row.originalBytes, kind: row.mediaKind, width: row.originalWidth,
        height: row.originalHeight, durationMs: row.durationMs, createdAt: row.createdAt,
        originalFidelity: row.originalFidelity,
        links: linksByMedia.get(row.id) ?? []
      });
      emitted += 1;
      if (emitted >= maxRows) return;
    }
    if (rows.length < limit) return;
    cursor = rows.at(-1)!.id;
  }
}

export async function* accountExportDataChunks(userId: string, snapshotAt: string) {
  const prefs = await rawPreferences(userId);
  const knownCategoryIds = new Set(prefs.storyCategories.map(category => category.id));
  const preferenceExport = settingsFromPreferences(prefs);
  const reminders = await reminderExport(userId);
  const privacy = await privacyExport(userId);
  yield JSON.stringify({
    format: ACCOUNT_EXPORT_FORMAT,
    schemaVersion: ACCOUNT_EXPORT_SCHEMA_VERSION,
    snapshotAt,
    profile: preferenceExport.profile,
    privacy,
    settings: { ...preferenceExport.settings, reminders },
    metadata: preferenceExport.metadata
  }).slice(0, -1);
  yield ',"weeklyReflections":'; yield* jsonArray(weeklyReflectionRows(userId));
  yield ',"journalEntries":'; yield* jsonArray(journalRows(userId, prefs));
  yield ',"habits":'; yield* habitJsonChunks(userId);
  yield ',"story":{"phases":'; yield* jsonArray(phaseRows(userId, knownCategoryIds));
  yield ',"events":'; yield* jsonArray(eventRows(userId, knownCategoryIds));
  yield ',"plans":'; yield* jsonArray(planRows(userId)); yield '}';
  yield ',"media":'; yield* jsonArray(mediaRows(userId));
  yield '}';
}

type PairCursor = { first: string; id: string };
export type AccountExportDataCursor =
  | { section: 'header' }
  | { section: 'weekly-reflections'; cursor: string | null; first: boolean }
  | { section: 'journal'; cursor: string | null; first: boolean }
  | { section: 'habits'; cursor: string | null; first: boolean }
  | { section: 'habit-configurations'; habitId: string; habitCursor: string; cursor: PairCursor | null; first: boolean }
  | { section: 'habit-entries'; habitId: string; habitCursor: string; cursor: PairCursor | null; first: boolean }
  | { section: 'phases' | 'events' | 'plans' | 'media'; cursor: string | null; first: boolean };

async function collectPage<T>(items: AsyncIterable<T>) {
  const rows: T[] = [];
  for await (const item of items) rows.push(item);
  return rows;
}

function boundedJsonValues(rows: readonly unknown[], first: boolean, suffix = '') {
  const values: string[] = [];
  let bytes = 0;
  const suffixBytes = textEncoder.encode(suffix).byteLength;
  for (const row of rows) {
    const value = JSON.stringify(row);
    const delimiterBytes = values.length || !first ? 1 : 0;
    const valueBytes = textEncoder.encode(value).byteLength + delimiterBytes;
    if (bytes + valueBytes + suffixBytes > SNAPSHOT_PAGE_BYTES) {
      if (!values.length) throw new Error('export_row_too_large');
      break;
    }
    values.push(value);
    bytes += valueBytes;
  }
  return { values, consumed: values.length };
}

function boundedFragment(fragment: string) {
  if (textEncoder.encode(fragment).byteLength > SNAPSHOT_PAGE_BYTES) throw new Error('export_row_too_large');
  return fragment;
}

function arrayFragment(values: string[], first: boolean) {
  if (!values.length) return '';
  return `${first ? '' : ','}${values.join(',')}`;
}

/**
 * Produce one bounded, syntactically contiguous data.json fragment. The returned cursor is
 * durable and can be resumed by another Worker without replaying earlier database pages.
 */
export async function nextAccountExportDataFragment(
  userId: string,
  snapshotAt: string,
  cursor: AccountExportDataCursor = { section: 'header' }
): Promise<{ fragment: string; next: AccountExportDataCursor | null }> {
  if (cursor.section === 'header') {
    const prefs = await rawPreferences(userId);
    const preferenceExport = settingsFromPreferences(prefs);
    const reminders = await reminderExport(userId);
    const privacy = await privacyExport(userId);
    const header = JSON.stringify({
      format: ACCOUNT_EXPORT_FORMAT,
      schemaVersion: ACCOUNT_EXPORT_SCHEMA_VERSION,
      snapshotAt,
      profile: preferenceExport.profile,
      privacy,
      settings: { ...preferenceExport.settings, reminders },
      metadata: preferenceExport.metadata
    }).slice(0, -1);
    return {
      fragment: boundedFragment(`${header},"weeklyReflections":[`),
      next: { section: 'weekly-reflections', cursor: null, first: true }
    };
  }

  if (cursor.section === 'weekly-reflections') {
    const rows = await collectPage(weeklyReflectionRows(userId, cursor.cursor, SNAPSHOT_PAGE_ROWS));
    const page = boundedJsonValues(rows, cursor.first, '],"journalEntries":[');
    const included = rows.slice(0, page.consumed);
    const final = page.consumed === rows.length && rows.length < SNAPSHOT_PAGE_ROWS;
    return {
      fragment: `${arrayFragment(page.values, cursor.first)}${final ? '],"journalEntries":[' : ''}`,
      next: final
        ? { section: 'journal', cursor: null, first: true }
        : { section: 'weekly-reflections', cursor: included.at(-1)!.weekStart, first: false }
    };
  }

  const prefs = cursor.section === 'journal' || cursor.section === 'phases' || cursor.section === 'events'
    ? await rawPreferences(userId)
    : null;

  if (cursor.section === 'journal') {
    const rows = await collectPage(journalRows(userId, prefs!, cursor.cursor, SNAPSHOT_PAGE_ROWS));
    const page = boundedJsonValues(rows, cursor.first, '],"habits":[');
    const included = rows.slice(0, page.consumed);
    const final = page.consumed === rows.length && rows.length < SNAPSHOT_PAGE_ROWS;
    return {
      fragment: `${arrayFragment(page.values, cursor.first)}${final ? '],"habits":[' : ''}`,
      next: final
        ? { section: 'habits', cursor: null, first: true }
        : { section: 'journal', cursor: included.at(-1)!.date, first: false }
    };
  }

  if (cursor.section === 'habits') {
    const row = await getDb().select().from(habits).where(and(
      eq(habits.userId, userId), cursor.cursor ? gt(habits.id, cursor.cursor) : undefined
    )).orderBy(asc(habits.id)).limit(1).get();
    if (!row) {
      return { fragment: '],"story":{"phases":[', next: { section: 'phases', cursor: null, first: true } };
    }
    const base = JSON.stringify(mapHabitBase(row)).slice(0, -1);
    return {
      fragment: boundedFragment(`${cursor.first ? '' : ','}${base},"configurations":[`),
      next: { section: 'habit-configurations', habitId: row.id, habitCursor: row.id, cursor: null, first: true }
    };
  }

  if (cursor.section === 'habit-configurations') {
    const pair = cursor.cursor ? { effectiveFrom: cursor.cursor.first, id: cursor.cursor.id } : null;
    const rows = await collectPage(habitConfigRows(userId, cursor.habitId, pair, SNAPSHOT_PAGE_ROWS));
    const page = boundedJsonValues(rows, cursor.first, '],"entries":[');
    const included = rows.slice(0, page.consumed);
    const final = page.consumed === rows.length && rows.length < SNAPSHOT_PAGE_ROWS;
    const last = included.at(-1);
    return {
      fragment: `${arrayFragment(page.values, cursor.first)}${final ? '],"entries":[' : ''}`,
      next: final
        ? { section: 'habit-entries', habitId: cursor.habitId, habitCursor: cursor.habitCursor, cursor: null, first: true }
        : { section: 'habit-configurations', habitId: cursor.habitId, habitCursor: cursor.habitCursor,
            cursor: { first: last!.effectiveFrom, id: last!.id }, first: false }
    };
  }

  if (cursor.section === 'habit-entries') {
    const pair = cursor.cursor ? { entryDate: cursor.cursor.first, id: cursor.cursor.id } : null;
    const rows = await collectPage(habitHistoryRows(userId, cursor.habitId, pair, SNAPSHOT_PAGE_ROWS));
    const page = boundedJsonValues(rows, cursor.first, ']}');
    const included = rows.slice(0, page.consumed);
    const final = page.consumed === rows.length && rows.length < SNAPSHOT_PAGE_ROWS;
    const last = included.at(-1);
    return {
      fragment: `${arrayFragment(page.values, cursor.first)}${final ? ']}' : ''}`,
      next: final
        ? { section: 'habits', cursor: cursor.habitCursor, first: false }
        : { section: 'habit-entries', habitId: cursor.habitId, habitCursor: cursor.habitCursor,
            cursor: { first: last!.date, id: last!.id }, first: false }
    };
  }

  const knownCategoryIds = new Set((prefs?.storyCategories ?? []).map(category => category.id));
  const pageRows = cursor.section === 'phases'
    ? await collectPage(phaseRows(userId, knownCategoryIds, cursor.cursor, SNAPSHOT_PAGE_ROWS))
    : cursor.section === 'events'
      ? await collectPage(eventRows(userId, knownCategoryIds, cursor.cursor, SNAPSHOT_PAGE_ROWS))
      : cursor.section === 'plans'
        ? await collectPage(planRows(userId, cursor.cursor, SNAPSHOT_PAGE_ROWS))
        : await collectPage(mediaRows(userId, cursor.cursor, SNAPSHOT_PAGE_ROWS));
  const suffix = cursor.section === 'phases' ? '],"events":['
    : cursor.section === 'events' ? '],"plans":['
      : cursor.section === 'plans' ? ']},"media":[' : ']}';
  const page = boundedJsonValues(pageRows, cursor.first, suffix);
  const included = pageRows.slice(0, page.consumed) as Array<{ id: string }>;
  const final = page.consumed === pageRows.length && pageRows.length < SNAPSHOT_PAGE_ROWS;
  const nextSection = cursor.section === 'phases' ? 'events'
    : cursor.section === 'events' ? 'plans'
      : cursor.section === 'plans' ? 'media' : null;
  return {
    fragment: `${arrayFragment(page.values, cursor.first)}${final ? suffix : ''}`,
    next: final
      ? nextSection ? { section: nextSection, cursor: null, first: true } : null
      : { section: cursor.section, cursor: included.at(-1)!.id, first: false }
  };
}

function labelMaps(prefs: ReturnType<typeof userPreferencesSchema.parse>) {
  return {
    statuses: new Map(prefs.journalStatusSeries.map(group => [group.id, {
      label: group.label,
      options: new Map(group.options.map(option => [option.id, option.label]))
    }])),
    tags: new Map(prefs.journalTags.map(tag => [tag.id, tag.label]))
  };
}

function markdownSafe(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('!', '\\!')
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]');
}

export async function* accountJournalMarkdownChunks(userId: string) {
  const prefs = await rawPreferences(userId);
  const labels = labelMaps(prefs);
  yield '# All My Days journal\n\n';
  for await (const entry of journalRows(userId, prefs)) yield await markdownEntry(userId, entry, labels);
}

async function markdownEntry(
  userId: string,
  entry: Awaited<ReturnType<typeof exportJournalEntrySchema.parse>>,
  labels: ReturnType<typeof labelMaps>,
  pageMedia?: Array<{ id: string; type: string }>
) {
  let result = `## ${entry.date}\n\n`;
  if (entry.summary) result += `**Summary:** ${markdownSafe(entry.summary)}\n\n`;
  if (entry.journalText) result += `${markdownSafe(entry.journalText)}\n\n`;
  const statuses = Object.entries(entry.statusSelections).map(([groupId, optionId]) => {
    const group = labels.statuses.get(groupId);
    return `${group?.label ?? groupId}: ${group?.options.get(String(optionId)) ?? String(optionId)}`;
  });
  if (statuses.length) result += `**Status:** ${statuses.map(markdownLabel).join('; ')}\n\n`;
  const tags = entry.tagIds.map(id => labels.tags.get(id) ?? id);
  if (tags.length) result += `**Tags:** ${tags.map(markdownLabel).join(', ')}\n\n`;
  const linkedMedia = pageMedia ?? (entry.mediaIds.length
    ? await getDb().select({ id: media.id, type: media.originalContentType }).from(dayMedia)
        .innerJoin(media, and(
          eq(media.userId, dayMedia.userId), eq(media.id, dayMedia.mediaId)
        ))
        .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, entry.date)))
        .orderBy(asc(dayMedia.sortOrder), asc(dayMedia.createdAt), asc(dayMedia.mediaId)).all()
    : []);
  for (const linked of linkedMedia) {
    result += `- [Media ${markdownLabel(linked.id)}](${safeExportMediaPath(linked.id, linked.type)})\n`;
  }
  if (linkedMedia.length) result += '\n';
  return result;
}

export async function nextAccountJournalMarkdownFragment(
  userId: string,
  cursor: string | null,
  includeHeader: boolean
): Promise<{ fragment: string; nextCursor: string | null; done: boolean }> {
  const prefs = await rawPreferences(userId);
  const labels = labelMaps(prefs);
  const rows = await collectPage(journalRows(userId, prefs, cursor, SNAPSHOT_PAGE_ROWS));
  const linkedMedia = rows.some(row => row.mediaIds.length)
    ? await getDb().select({ date: dayMedia.dayDate, id: media.id, type: media.originalContentType }).from(dayMedia)
        .innerJoin(media, and(eq(media.userId, dayMedia.userId), eq(media.id, dayMedia.mediaId)))
        .where(and(eq(dayMedia.userId, userId), gte(dayMedia.dayDate, rows[0]!.date), lte(dayMedia.dayDate, rows.at(-1)!.date)))
        .orderBy(asc(dayMedia.sortOrder), asc(dayMedia.createdAt), asc(dayMedia.mediaId)).all()
    : [];
  const mediaByDate = new Map<string, Array<{ id: string; type: string }>>();
  for (const linked of linkedMedia) {
    const entries = mediaByDate.get(linked.date) ?? [];
    entries.push({ id: linked.id, type: linked.type });
    mediaByDate.set(linked.date, entries);
  }
  const values: string[] = [];
  let bytes = includeHeader ? textEncoder.encode('# All My Days journal\n\n').byteLength : 0;
  for (const row of rows) {
    const value = await markdownEntry(userId, row, labels, mediaByDate.get(row.date) ?? []);
    const valueBytes = textEncoder.encode(value).byteLength;
    if (values.length && bytes + valueBytes > SNAPSHOT_PAGE_BYTES) break;
    values.push(value);
    bytes += valueBytes;
  }
  const included = rows.slice(0, values.length);
  return {
    fragment: `${includeHeader ? '# All My Days journal\n\n' : ''}${values.join('')}`,
    nextCursor: included.at(-1)?.date ?? cursor,
    done: values.length === rows.length && rows.length < SNAPSHOT_PAGE_ROWS
  };
}

export async function accountExportCounts(userId: string) {
  const db = getDb();
  const count = async (table: any, userColumn: any) => Number((await db.select({ n: sql<number>`count(*)` })
    .from(table).where(eq(userColumn, userId)).get())?.n ?? 0);
  const [journalEntries, habitCount, habitEntryCount, phases, events, plans, mediaCount, mediaTotals] = await Promise.all([
    count(days, days.userId), count(habits, habits.userId), count(habitEntries, habitEntries.userId),
    count(storyPhases, storyPhases.userId), count(storyEvents, storyEvents.userId),
    count(storyPlans, storyPlans.userId),
    Number((await db.select({ n: sql<number>`count(*)` }).from(media)
      .where(and(eq(media.userId, userId), savedMediaPredicate())).get())?.n ?? 0),
    db.select({ bytes: sql<number>`coalesce(sum(${media.originalBytes}),0)` }).from(media)
      .where(and(eq(media.userId, userId), savedMediaPredicate())).get()
  ]);
  return {
    counts: { journalEntries, habits: habitCount, habitEntries: habitEntryCount, phases, events, plans },
    mediaFiles: mediaCount,
    mediaBytes: Number(mediaTotals?.bytes ?? 0)
  };
}

export async function createManifest(userId: string, input: {
  exportId: string;
  generatedAt: string;
  snapshotAt: string;
}): Promise<AccountExportManifest> {
  const totals = await accountExportCounts(userId);
  return accountExportManifestSchema.parse({
    format: ACCOUNT_EXPORT_FORMAT, schemaVersion: ACCOUNT_EXPORT_SCHEMA_VERSION,
    exportId: input.exportId, generatedAt: input.generatedAt, snapshotAt: input.snapshotAt,
    dataFile: 'data.json', journalFile: 'journal.md', mediaDirectory: 'media/',
    consistency: 'revision-verified-snapshot', scope: 'saved-history', ...totals,
    notes: [
      'This archive contains saved product history only.',
      'Files marked legacy-stored are the oldest original bytes still held by All My Days and may have been converted during upload.'
    ]
  });
}

export function publicExportStatus(row: typeof accountExportJobs.$inferSelect) {
  const expired = row.state === 'ready' && row.expiresAt != null && row.expiresAt <= nowIso();
  const state = expired ? 'expired' : row.state === 'cleanup' ? 'expired' : row.state;
  return accountExportStatusSchema.parse({
    id: row.id, state, phase: row.phase, snapshotAt: row.snapshotAt, readyAt: row.readyAt,
    expiresAt: row.expiresAt, archiveBytes: row.archiveBytes,
    progressEntries: row.progressEntries, progressBytes: row.progressBytes,
    totalEntries: row.totalEntries, totalBytes: row.totalBytes,
    retryable: state === 'failed', errorCode: row.errorCode,
    downloadPath: state === 'ready' ? `/api/account/exports/${encodeURIComponent(row.id)}/download` : null
  });
}

export async function getLatestExportJob(userId: string) {
  return await getDb().select().from(accountExportJobs).where(eq(accountExportJobs.userId, userId))
    .orderBy(sql`${accountExportJobs.createdAt} DESC`).limit(1).get() ?? null;
}

export async function getAvailableExportJob(userId: string) {
  const now = nowIso();
  return await getDb().select().from(accountExportJobs).where(and(
    eq(accountExportJobs.userId, userId), eq(accountExportJobs.state, 'ready'),
    gt(accountExportJobs.expiresAt, now)
  )).orderBy(sql`${accountExportJobs.readyAt} DESC`).limit(1).get() ?? null;
}

export async function getOwnedExportJob(userId: string, jobId: string) {
  return await getDb().select().from(accountExportJobs).where(and(
    eq(accountExportJobs.userId, userId), eq(accountExportJobs.id, jobId)
  )).get() ?? null;
}

export async function requestExport(userId: string, requestKey: string, now = new Date(), skipRateLimit = false) {
  const db = getDb();
  const existing = await db.select().from(accountExportJobs).where(and(
    eq(accountExportJobs.userId, userId), eq(accountExportJobs.requestKey, requestKey)
  )).get();
  if (existing) return existing;
  const active = await db.select().from(accountExportJobs).where(and(
    eq(accountExportJobs.userId, userId), sql`${accountExportJobs.state} IN ('queued','preparing')`
  )).get();
  if (active) return active;
  if (!skipRateLimit) {
    const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const recent = await db.select().from(accountExportJobs).where(and(
      eq(accountExportJobs.userId, userId), gt(accountExportJobs.createdAt, cutoff),
      sql`${accountExportJobs.state} NOT IN ('failed','expired','cleanup')`
    )).orderBy(sql`${accountExportJobs.createdAt} DESC`).limit(1).get();
    if (recent) {
      throw createError({
        statusCode: 429, statusMessage: 'A fresh export can be requested once every 24 hours',
        data: { code: 'export_rate_limited', nextAllowedAt: new Date(Date.parse(recent.createdAt) + 86_400_000).toISOString() }
      });
    }
  }
  const timestamp = now.toISOString();
  const row = {
    id: crypto.randomUUID(), userId, requestKey, state: 'queued', phase: 'snapshot',
    generation: 1, captureAttempts: 0, generatedAt: timestamp,
    progressEntries: 0, progressBytes: 0, attempts: 0,
    nextAttemptAt: timestamp, createdAt: timestamp, updatedAt: timestamp
  } as const;
  try { await db.insert(accountExportJobs).values(row).run(); } catch (error) {
    const winner = await db.select().from(accountExportJobs).where(and(
      eq(accountExportJobs.userId, userId),
      or(eq(accountExportJobs.requestKey, requestKey), sql`${accountExportJobs.state} IN ('queued','preparing')`)
    )).get();
    if (winner) return winner;
    throw error;
  }
  return await getOwnedExportJob(userId, row.id);
}

export async function retryExport(userId: string, jobId: string, requestKey: string) {
  const current = await getOwnedExportJob(userId, jobId);
  if (!current) throw createError({ statusCode: 404, statusMessage: 'Export not found' });
  if (current.state !== 'failed') throw createError({ statusCode: 409, statusMessage: 'This export cannot be retried' });
  return await requestExport(userId, `retry:${jobId}:${requestKey}`, new Date(), true);
}

export async function operatorRetryExport(jobId: string) {
  const current = await getDb().select().from(accountExportJobs)
    .where(eq(accountExportJobs.id, jobId)).get();
  if (!current || current.state !== 'failed') return null;
  return await requestExport(current.userId, `operator-retry:${jobId}:${crypto.randomUUID()}`, new Date(), true);
}

export async function acquireExportPins(job: typeof accountExportJobs.$inferSelect, expiresAt: string) {
  const invalid = await getDb().select({ n: sql<number>`count(*)` }).from(media).where(and(
    eq(media.userId, job.userId), savedMediaPredicate(),
    or(sql`${media.originalBytes} IS NULL`, sql`${media.originalBytes} < 0`)
  )).get();
  if (Number(invalid?.n ?? 0) > 0) throw new Error('media_unavailable');
  await getDb().run(sql`INSERT OR IGNORE INTO account_export_media_pins
    (job_id,generation,user_id,media_id,pathname,byte_size,crc_state,crc_offset,zip_path,expires_at,created_at)
    SELECT ${job.id},${job.generation},${job.userId},id,original_pathname,original_bytes,4294967295,0,
      'media/' || lower(hex(id)) || '.' || CASE original_content_type
        WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp'
        WHEN 'image/heic' THEN 'heic' WHEN 'image/heif' THEN 'heif'
        WHEN 'video/mp4' THEN 'mp4' WHEN 'video/webm' THEN 'webm'
        WHEN 'video/quicktime' THEN 'mov' ELSE 'bin' END,
      ${expiresAt},${nowIso()}
    FROM media WHERE user_id=${job.userId}
      AND (EXISTS (SELECT 1 FROM day_media WHERE day_media.user_id=media.user_id AND day_media.media_id=media.id)
        OR EXISTS (SELECT 1 FROM story_event_media WHERE story_event_media.user_id=media.user_id AND story_event_media.media_id=media.id)
        OR EXISTS (SELECT 1 FROM story_phase_media WHERE story_phase_media.user_id=media.user_id AND story_phase_media.media_id=media.id))`);
  await renewExportPins(job.id, job.generation, expiresAt);
}

export async function acquireExportPinsPage(
  job: typeof accountExportJobs.$inferSelect,
  expiresAt: string,
  afterMediaId: string | null,
  limit = 50
) {
  const rows = await getDb().select({
    id: media.id,
    originalBytes: media.originalBytes
  }).from(media).where(and(
    eq(media.userId, job.userId), savedMediaPredicate(),
    afterMediaId ? gt(media.id, afterMediaId) : undefined
  )).orderBy(asc(media.id)).limit(limit).all();
  if (rows.some(row => row.originalBytes == null || row.originalBytes < 0)) {
    throw new Error('media_unavailable');
  }
  const lastMediaId = rows.at(-1)?.id ?? afterMediaId;
  if (lastMediaId && rows.length) {
    await getDb().run(sql`INSERT OR IGNORE INTO account_export_media_pins
      (job_id,generation,user_id,media_id,pathname,byte_size,crc_state,crc_offset,zip_path,expires_at,created_at)
      SELECT ${job.id},${job.generation},${job.userId},id,original_pathname,original_bytes,4294967295,0,
        'media/' || lower(hex(id)) || '.' || CASE original_content_type
          WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp'
          WHEN 'image/heic' THEN 'heic' WHEN 'image/heif' THEN 'heif'
          WHEN 'video/mp4' THEN 'mp4' WHEN 'video/webm' THEN 'webm'
          WHEN 'video/quicktime' THEN 'mov' ELSE 'bin' END,
        ${expiresAt},${nowIso()}
      FROM media WHERE user_id=${job.userId}
        AND id>${afterMediaId ?? ''} AND id<=${lastMediaId} AND ${savedMediaPredicate()}
        AND EXISTS (SELECT 1 FROM account_export_jobs capture_job
          WHERE capture_job.id=${job.id} AND capture_job.generation=${job.generation}
            AND capture_job.state='preparing' AND capture_job.phase='snapshot'
            AND capture_job.lease_token=${job.leaseToken})`);
    const captured = await (getDb() as any).get(sql`SELECT count(*) AS n FROM account_export_media_pins
      WHERE job_id=${job.id} AND generation=${job.generation}
        AND media_id>${afterMediaId ?? ''} AND media_id<=${lastMediaId}`);
    if (Number(captured?.n ?? 0) !== rows.length) throw new Error('media_unavailable');
  }
  return { nextCursor: lastMediaId, done: rows.length < limit, captured: rows.length };
}

export async function renewExportPins(jobId: string, generation: number, expiresAt: string) {
  await getDb().run(sql`UPDATE account_export_media_pins SET expires_at=${expiresAt}
    WHERE job_id=${jobId} AND generation=${generation}
      AND EXISTS (SELECT 1 FROM media_storage_objects object
        WHERE object.pathname=account_export_media_pins.pathname
          AND object.user_id=account_export_media_pins.user_id
          AND object.media_id=account_export_media_pins.media_id
          AND object.role='original' AND object.status='stored'
          AND object.byte_size=account_export_media_pins.byte_size)`);
  const counts = await (getDb() as any).get(sql`SELECT count(*) AS total,
      count(CASE WHEN expires_at=${expiresAt} THEN 1 END) AS renewed
    FROM account_export_media_pins WHERE job_id=${jobId} AND generation=${generation}`);
  if (Number(counts?.total ?? 0) !== Number(counts?.renewed ?? 0)) {
    throw new Error('media_unavailable');
  }
}

export async function releaseExportPins(
  jobId: string,
  generation: number,
  leaseToken?: string
) {
  const now = nowIso();
  const fence = leaseToken
    ? ` AND EXISTS (SELECT 1 FROM account_export_jobs release_job
        WHERE release_job.id=? AND release_job.generation=? AND release_job.lease_token=?)`
    : '';
  const fenceParams = leaseToken ? [jobId, generation, leaseToken] : [];
  const noReferences = `NOT EXISTS (SELECT 1 FROM day_media WHERE user_id=media_storage_objects.user_id AND media_id=media_storage_objects.media_id)
    AND NOT EXISTS (SELECT 1 FROM story_event_media WHERE user_id=media_storage_objects.user_id AND media_id=media_storage_objects.media_id)
    AND NOT EXISTS (SELECT 1 FROM story_phase_media WHERE user_id=media_storage_objects.user_id AND media_id=media_storage_objects.media_id)
    AND NOT EXISTS (SELECT 1 FROM story_event_media_drafts WHERE user_id=media_storage_objects.user_id AND media_id=media_storage_objects.media_id)`;
  await executeD1Batch([
    {
      sql: `UPDATE account_export_media_pins SET expires_at=? WHERE job_id=? AND generation=?${fence}`,
      params: [now, jobId, generation, ...fenceParams]
    },
    {
      sql: `UPDATE media_storage_objects SET status='pending_delete',updated_at=?
        WHERE status='stored' AND ${noReferences}
          AND EXISTS (SELECT 1 FROM account_export_media_pins pin
            WHERE pin.job_id=? AND pin.generation=?
              AND pin.user_id=media_storage_objects.user_id AND pin.media_id=media_storage_objects.media_id)
          AND NOT EXISTS (SELECT 1 FROM account_export_media_pins active_pin
            WHERE active_pin.pathname=media_storage_objects.pathname AND active_pin.expires_at>?)${fence}`,
      params: [now, jobId, generation, now, ...fenceParams]
    },
    {
      sql: `DELETE FROM media WHERE EXISTS (SELECT 1 FROM account_export_media_pins pin
          WHERE pin.job_id=? AND pin.generation=? AND pin.user_id=media.user_id AND pin.media_id=media.id)
        AND NOT EXISTS (SELECT 1 FROM day_media WHERE user_id=media.user_id AND media_id=media.id)
        AND NOT EXISTS (SELECT 1 FROM story_event_media WHERE user_id=media.user_id AND media_id=media.id)
        AND NOT EXISTS (SELECT 1 FROM story_phase_media WHERE user_id=media.user_id AND media_id=media.id)
        AND NOT EXISTS (SELECT 1 FROM story_event_media_drafts WHERE user_id=media.user_id AND media_id=media.id)
        AND NOT EXISTS (SELECT 1 FROM media_storage_objects allocation
          WHERE allocation.user_id=media.user_id AND allocation.media_id=media.id AND allocation.status='stored')${fence}`,
      params: [jobId, generation, ...fenceParams]
    },
    {
      sql: `DELETE FROM account_export_media_pins WHERE job_id=? AND generation=?${fence}`,
      params: [jobId, generation, ...fenceParams]
    }
  ]);
}

export async function getContentRevision(userId: string) {
  const row = await getDb().select({ revision: accountLifecycle.contentRevision, state: accountLifecycle.state })
    .from(accountLifecycle).where(eq(accountLifecycle.userId, userId)).get();
  if (!row || row.state !== 'active') throw new Error('account_inactive');
  return row.revision;
}

export async function recordExportArtifact(input: typeof accountExportArtifacts.$inferInsert) {
  await getDb().insert(accountExportArtifacts).values(input).onConflictDoUpdate({
    target: [accountExportArtifacts.jobId, accountExportArtifacts.generation, accountExportArtifacts.artifactKey],
    set: { pathname: input.pathname, byteSize: input.byteSize, crc32: input.crc32, createdAt: input.createdAt }
  }).run();
}
