import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { D1_IN_LIST_CHUNK } from '../utils';
import { createError } from 'h3';
import {
  STORY_INGESTION_DRAFT_LIFETIME_MS,
  STORY_INGESTION_DRAFT_MAX_BYTES,
  STORY_INGESTION_MAX_ITEMS,
  STORY_INGESTION_RECEIPT_LIFETIME_MS,
  hasBlockingStoryIngestionIssues,
  serializedStoryIngestionDraftBytes,
  storyIngestionDraftV1Schema,
  storyIngestionItemDedupeKey,
  type StoryIngestionDraftV1,
  type StoryIngestionItem,
  type StoryIngestionPatch,
  type StoryIngestionReceipt,
  type StoryIngestionSourceKind,
  deriveItemSemanticIssues
} from '~~/lib/domain/storyIngestion';
import {
  isStoryDateInputWhollyAfter,
  isStoryDateRangeContradictory,
  projectStoryDate
} from '~~/lib/domain/storyDates';
import { storyCategoryColorKey, type StoryEvent, type StoryPhase } from '~~/lib/domain/story';
import { evaluateStoryPhaseDateRules, evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules';
import { userPreferencesSchema, type UserPreferences } from '~~/lib/domain/userPreferences';
import type { D1BatchStatement } from '~~/lib/database/d1Batch';
import { executeD1Batch, getDb } from '../client';
import {
  storyIngestionAttempts,
  storyIngestionDrafts,
  storyMutationVersions,
  storyPhases,
  userPreferences
} from '../schema';
import { listEvents, listPhases } from './story';
import { invalidateAppDataCache } from './appData';
import { invalidateHomeResurfacingCache } from './home';
import { captureServerAnalyticsEvent, syncAnalyticsUserProperties } from '~~/server/utils/analytics';
import { assertQuotaAvailable, assertContentWriteAccess, mapQuotaError } from '~~/server/utils/entitlements';
import { recordAnalyticsStoryThreshold } from './analyticsMeasurement';

type Clock = { now: () => Date };
const systemClock: Clock = { now: () => new Date() };

type DraftRow = typeof storyIngestionDrafts.$inferSelect;

function isoAfter(date: Date, milliseconds: number) {
  return new Date(date.getTime() + milliseconds).toISOString();
}

function emptyDraft(row: DraftRow): StoryIngestionDraftV1 {
  return storyIngestionDraftV1Schema.parse({
    schemaVersion: 1,
    id: row.id,
    revision: row.revision,
    state: row.state,
    sourceKind: row.sourceKind,
    typedText: row.sourceKind === 'life_setup_text' ? row.typedSource : null,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    items: [],
    reviewEditCount: 0,
    issues: [],
    errorCode: row.errorCode ?? null,
    receipt: row.receiptJson ? JSON.parse(row.receiptJson) : null
  });
}

function mapDraftRow(row: DraftRow): StoryIngestionDraftV1 {
  if (!row.draftJson) return emptyDraft(row);
  const parsed = storyIngestionDraftV1Schema.parse(JSON.parse(row.draftJson));
  return storyIngestionDraftV1Schema.parse({
    ...parsed,
    revision: row.revision,
    state: row.state,
    sourceKind: row.sourceKind,
    typedText: row.sourceKind === 'life_setup_text' ? row.typedSource : null,
    expiresAt: row.expiresAt,
    errorCode: row.errorCode ?? null,
    receipt: row.receiptJson ? JSON.parse(row.receiptJson) : parsed.receipt
  });
}

async function mapDatabaseError(
  error: unknown,
  phaseItemIds: string[] = [],
  userId?: string,
  requestedStoryItems = 0
): Promise<never> {
  const message = String((error as Error)?.message ?? error);
  if (userId && message.includes('quota_exceeded:story_items')) {
    await mapQuotaError(error, userId, 'story_items', requestedStoryItems);
  }
  if (message.includes('story_ingestion_quota')) {
    const nextDay = new Date();
    nextDay.setUTCHours(24, 0, 0, 0);
    throw createError({ statusCode: 429, statusMessage: 'Life Setup limit reached for today', data: { code: 'quota_exceeded', retryAfter: nextDay.toISOString() } });
  }
  if (message.includes('story_ingestion_attempt_conflict') || message.includes('story_commit_guard_conflict')) {
    // A canonical Story write can advance the mutation version and consume the
    // last allowance between validation and this guarded batch. Preserve the
    // atomic rollback, but report the now-authoritative quota when that is what
    // prevents this selection from being committed.
    if (userId && requestedStoryItems > 0) {
      await assertQuotaAvailable(userId, 'story_items', requestedStoryItems);
    }
    throw createError({ statusCode: 409, statusMessage: 'Life Setup changed elsewhere', data: { code: 'revision_conflict' } });
  }
  if (message.includes('story_phase_overlap')) {
    throw createError({ statusCode: 409, statusMessage: 'More than 3 phases would overlap', data: { code: 'phase_overlap', itemIds: phaseItemIds } });
  }
  if (message.includes('story_phase_dense_boundary')) {
    throw createError({ statusCode: 409, statusMessage: 'Too many exact phase boundaries are close together', data: { code: 'phase_boundary_conflict', itemIds: phaseItemIds } });
  }
  throw error;
}

async function rowForOwner(userId: string, draftId: string) {
  return await getDb().select().from(storyIngestionDrafts)
    .where(and(eq(storyIngestionDrafts.userId, userId), eq(storyIngestionDrafts.id, draftId)))
    .get() as DraftRow | undefined;
}

async function deriveReviewIssues(userId: string, submitted: StoryIngestionItem[], acceptedDay: string) {
  const db = getDb();
  const [phases, events, prefsRow] = await Promise.all([
    listPhases(userId),
    listEvents(userId),
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get()
  ]);
  const rawPrefs = prefsRow?.prefs ?? '';
  const prefs = userPreferencesSchema.parse(rawPrefs ? JSON.parse(rawPrefs) : {});
  const enabledCategoryIds = new Set(prefs.storyCategories.filter((category) => category.enabled).map((category) => category.id));

  const phaseDrafts = submitted.flatMap((item) => {
    if (!item.included || item.kind !== 'phase' || !item.startDate
      || !item.phaseEndState || item.phaseEndState === 'unknown'
      || (item.phaseEndState === 'ended' && !item.endDate)) return [];
    return [{
      id: item.canonicalId,
      startDate: projectStoryDate(item.startDate, 'start'),
      startDatePrecision: item.startDate.precision,
      endDate: item.phaseEndState === 'ended' && item.endDate ? projectStoryDate(item.endDate, 'end', acceptedDay) : null,
      endDatePrecision: item.phaseEndState === 'ended' ? item.endDate?.precision ?? null : null
    }];
  });

  const phaseConflictIds = new Set(phaseDrafts.filter((candidate) => (
    !evaluateStoryPhaseDateRules(candidate, acceptedDay).blockingMessage
    && !!evaluateStoryPhaseRules({
      phases: [...phases, ...phaseDrafts], phaseId: candidate.id,
      draft: candidate, todayDate: acceptedDay
    }).blockingMessage
  )).map((candidate) => candidate.id));

  return submitted.map((item) => {
    const issues = deriveItemSemanticIssues({
      item,
      allDraftItems: submitted,
      enabledCategoryIds,
      currentDay: acceptedDay,
      existingPhases: phases,
      existingEvents: events,
      phaseConflictIds
    });
    return { ...item, issues };
  });
}

export async function expireStoryIngestionDrafts(clock: Clock = systemClock, userId?: string) {
  const now = clock.now().toISOString();
  const db = getDb();
  const expired = await db.select({ id: storyIngestionDrafts.id })
    .from(storyIngestionDrafts)
    .where(userId
      ? and(eq(storyIngestionDrafts.userId, userId), inArray(storyIngestionDrafts.state, ['capturing', 'processing', 'review', 'failed']), sql`${storyIngestionDrafts.expiresAt} <= ${now}`)
      : and(inArray(storyIngestionDrafts.state, ['capturing', 'processing', 'review', 'failed']), sql`${storyIngestionDrafts.expiresAt} <= ${now}`))
    .limit(100)
    .all();
  for (const row of expired) {
    await db.update(storyIngestionDrafts).set({
      state: 'expired', typedSource: null, draftJson: null, processingAttemptId: null,
      processingDigest: null, processingLeaseExpiresAt: null, errorCode: null,
      revision: sql`${storyIngestionDrafts.revision} + 1`, updatedAt: now
    }).where(and(
      eq(storyIngestionDrafts.id, row.id),
      inArray(storyIngestionDrafts.state, ['capturing', 'processing', 'review', 'failed']),
      sql`${storyIngestionDrafts.expiresAt} <= ${now}`
    )).run();
  }
  const oldAttemptCutoff = new Date(clock.now().getTime() - STORY_INGESTION_RECEIPT_LIFETIME_MS).toISOString().slice(0, 10);
  const oldAttempts = await db.select({ id: storyIngestionAttempts.attemptId }).from(storyIngestionAttempts)
    .where(userId
      ? and(eq(storyIngestionAttempts.userId, userId), sql`${storyIngestionAttempts.usageDay} < ${oldAttemptCutoff}`)
      : sql`${storyIngestionAttempts.usageDay} < ${oldAttemptCutoff}`).limit(100).all();
  if (oldAttempts.length) {
    await db.delete(storyIngestionAttempts).where(inArray(storyIngestionAttempts.attemptId, oldAttempts.map((row) => row.id))).run();
  }
  const expiredReceipts = await db.select({ id: storyIngestionDrafts.id }).from(storyIngestionDrafts)
    .where(userId
      ? and(eq(storyIngestionDrafts.userId, userId), eq(storyIngestionDrafts.state, 'committed'), sql`${storyIngestionDrafts.receiptExpiresAt} <= ${now}`)
      : and(eq(storyIngestionDrafts.state, 'committed'), sql`${storyIngestionDrafts.receiptExpiresAt} <= ${now}`))
    // The UPDATE below binds the SET values beside the id list; stay under D1's 100-parameter cap.
    .limit(D1_IN_LIST_CHUNK).all();
  if (expiredReceipts.length) {
    await db.update(storyIngestionDrafts).set({ receiptJson: null, receiptExpiresAt: null })
      .where(inArray(storyIngestionDrafts.id, expiredReceipts.map((row) => row.id))).run();
  }
  return expired.length + oldAttempts.length + expiredReceipts.length;
}

export async function getActiveStoryIngestionDraft(userId: string, clock: Clock = systemClock) {
  await expireStoryIngestionDrafts(clock, userId);
  const row = await getDb().select().from(storyIngestionDrafts)
    .where(and(eq(storyIngestionDrafts.userId, userId), inArray(storyIngestionDrafts.state, ['capturing', 'processing', 'review', 'failed'])))
    .orderBy(asc(storyIngestionDrafts.createdAt)).limit(1).get() as DraftRow | undefined;
  return row ? mapDraftRow(row) : null;
}

export async function createStoryIngestionDraft(args: {
  userId: string;
  requestId: string;
  sourceKind: StoryIngestionSourceKind;
  typedText?: string;
  clock?: Clock;
}) {
  const clock = args.clock ?? systemClock;
  await expireStoryIngestionDrafts(clock, args.userId);
  const db = getDb();
  const replay = await db.select().from(storyIngestionDrafts)
    .where(and(eq(storyIngestionDrafts.userId, args.userId), eq(storyIngestionDrafts.requestId, args.requestId)))
    .get() as DraftRow | undefined;
  if (replay) return mapDraftRow(replay);
  const active = await getActiveStoryIngestionDraft(args.userId, clock);
  if (active) return active;

  const now = clock.now();
  const row: typeof storyIngestionDrafts.$inferInsert = {
    id: crypto.randomUUID(), userId: args.userId, requestId: args.requestId,
    state: 'capturing', sourceKind: args.sourceKind,
    typedSource: args.sourceKind === 'life_setup_text' ? (args.typedText ?? null) : null,
    revision: 1, createdAt: now.toISOString(), updatedAt: now.toISOString(),
    expiresAt: isoAfter(now, STORY_INGESTION_DRAFT_LIFETIME_MS)
  };
  try {
    await db.insert(storyIngestionDrafts).values(row).run();
  } catch (error) {
    const concurrent = await getActiveStoryIngestionDraft(args.userId, clock);
    if (concurrent) return concurrent;
    throw error;
  }
  return mapDraftRow(row as DraftRow);
}

export async function getStoryIngestionDraft(userId: string, draftId: string, clock: Clock = systemClock) {
  await expireStoryIngestionDrafts(clock, userId);
  let row = await rowForOwner(userId, draftId);
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Life Setup draft not found' });
  if (row.state === 'expired') throw createError({ statusCode: 410, statusMessage: 'Life Setup draft expired' });
  const now = clock.now().toISOString();
  if (row.state === 'committed' && (!row.receiptJson || (row.receiptExpiresAt && row.receiptExpiresAt <= now))) {
    throw createError({ statusCode: 410, statusMessage: 'Life Setup receipt expired' });
  }
  if (row.state === 'processing' && row.processingLeaseExpiresAt && row.processingLeaseExpiresAt <= now) {
    await getDb().update(storyIngestionDrafts).set({
      state: 'failed', processingAttemptId: null, processingDigest: null,
      processingLeaseExpiresAt: null, errorCode: 'processing_expired',
      revision: row.revision + 1, updatedAt: now
    }).where(and(
      eq(storyIngestionDrafts.id, draftId), eq(storyIngestionDrafts.userId, userId),
      eq(storyIngestionDrafts.state, 'processing'), eq(storyIngestionDrafts.revision, row.revision),
      eq(storyIngestionDrafts.processingAttemptId, row.processingAttemptId!)
    )).run();
    row = (await rowForOwner(userId, draftId))!;
  }
  return mapDraftRow(row);
}

export async function patchStoryIngestionDraft(userId: string, draftId: string, patch: StoryIngestionPatch, clock: Clock = systemClock) {
  const row = await rowForOwner(userId, draftId);
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Life Setup draft not found' });
  const now = clock.now().toISOString();
  if (row.expiresAt <= now) {
    await expireStoryIngestionDrafts(clock, userId);
    throw createError({ statusCode: 410, statusMessage: 'Life Setup draft expired' });
  }
  if (patch.action === 'cancelProcessing') {
    // Back to capturing with the source kept. The running attempt then no longer owns the lease, so its late result
    // or error is dropped (finishStoryIngestionAttempt). A draft that already finished is returned as it is.
    if (row.state === 'processing' && row.processingAttemptId) {
      const cancelled = await getDb().update(storyIngestionDrafts).set({
        state: 'capturing', processingAttemptId: null, processingDigest: null, processingLeaseExpiresAt: null,
        errorCode: null, revision: row.revision + 1, updatedAt: now
      }).where(and(
        eq(storyIngestionDrafts.id, draftId), eq(storyIngestionDrafts.userId, userId),
        eq(storyIngestionDrafts.state, 'processing'), eq(storyIngestionDrafts.revision, row.revision)
      )).returning({ id: storyIngestionDrafts.id }).get();
      if (cancelled) {
        await getDb().update(storyIngestionAttempts).set({ outcomeCode: 'cancelled', completedAt: now })
          .where(and(eq(storyIngestionAttempts.attemptId, row.processingAttemptId), sql`${storyIngestionAttempts.completedAt} IS NULL`)).run();
      }
    }
    return await getStoryIngestionDraft(userId, draftId, clock);
  }
  if (patch.action === 'addItem' && row.state === 'review') {
    const current = mapDraftRow(row);
    const replayedItem = current.items.find((item) => item.creationOperationId === patch.operationId);
    if (replayedItem) {
      if (replayedItem.kind !== (patch.kind ?? 'memory')) {
        throw createError({ statusCode: 409, statusMessage: 'Add item operation was already used for another item type' });
      }
      return current;
    }
  }
  if (row.revision !== patch.expectedRevision) {
    throw createError({ statusCode: 409, statusMessage: 'Life Setup changed elsewhere', data: { code: 'revision_conflict' } });
  }

  let updates: Partial<typeof storyIngestionDrafts.$inferInsert>;
  if (patch.action === 'addItem') {
    if (row.state !== 'review') throw createError({ statusCode: 409, statusMessage: 'Draft is not ready for review' });
    const current = mapDraftRow(row);
    if (current.items.length >= STORY_INGESTION_MAX_ITEMS) {
      throw createError({ statusCode: 400, statusMessage: 'Maximum items reached (40)' });
    }
    const kind = patch.kind ?? 'memory';
    const newItem: StoryIngestionItem = {
      id: crypto.randomUUID(),
      canonicalId: crypto.randomUUID(),
      creationOperationId: patch.operationId,
      kind,
      title: '',
      description: null,
      categoryId: null,
      eventDate: null,
      startDate: null,
      endDate: null,
      phaseEndState: kind === 'phase' ? 'unknown' : null,
      included: false,
      issues: ['invalid_title', 'unknown_date']
    };
    const next = storyIngestionDraftV1Schema.parse({
      ...current,
      revision: row.revision + 1,
      items: [newItem, ...current.items]
    });
    updates = { draftJson: JSON.stringify(next), revision: row.revision + 1, updatedAt: now };
  } else if (patch.action === 'saveReview') {
    if (row.state !== 'review') throw createError({ statusCode: 409, statusMessage: 'Draft is not ready for review' });
    const current = mapDraftRow(row);
    const currentById = new Map(current.items.map((item) => [item.id, item]));
    const submittedIds = new Set(patch.items.map((item) => item.id));
    if (submittedIds.size !== patch.items.length
      || patch.items.some((item) => !currentById.has(item.id))) {
      throw createError({ statusCode: 400, statusMessage: 'Review items do not match this draft' });
    }
    const submittedItems = patch.items.map((nextItem) => {
      const previous = currentById.get(nextItem.id)!;
      if (nextItem.canonicalId !== previous.canonicalId) {
        throw createError({ statusCode: 400, statusMessage: 'Review item identity cannot be changed' });
      }
      return {
        ...nextItem,
        canonicalId: previous.canonicalId,
        creationOperationId: previous.creationOperationId
      };
    });
    const items = await deriveReviewIssues(userId, submittedItems, now.slice(0, 10));
    const changedItems = items.filter((nextItem) => {
      const previous = current.items.find((item) => item.id === nextItem.id);
      if (!previous) return true;
      const editable = (item: StoryIngestionItem) => ({
        kind: item.kind, title: item.title, description: item.description, categoryId: item.categoryId,
        eventDate: item.eventDate, startDate: item.startDate, endDate: item.endDate, phaseEndState: item.phaseEndState
      });
      return JSON.stringify(editable(previous)) !== JSON.stringify(editable(nextItem));
    }).length + (current.items.length - items.length);
    const next = storyIngestionDraftV1Schema.parse({
      ...current, revision: row.revision + 1, items,
      reviewEditCount: current.reviewEditCount + changedItems
    });
    if (serializedStoryIngestionDraftBytes(next) > STORY_INGESTION_DRAFT_MAX_BYTES) {
      throw createError({ statusCode: 413, statusMessage: 'Life Setup draft is too large' });
    }
    updates = { draftJson: JSON.stringify(next), revision: row.revision + 1, updatedAt: now };
  } else {
    const replacing = patch.action === 'replaceSource';
    if (replacing && !['review', 'failed'].includes(row.state)) {
      throw createError({ statusCode: 409, statusMessage: 'Draft source cannot be replaced now' });
    }
    if (!replacing && !['capturing', 'failed'].includes(row.state)) {
      throw createError({ statusCode: 409, statusMessage: 'Draft is not being captured' });
    }
    updates = {
      state: 'capturing', sourceKind: patch.sourceKind,
      typedSource: patch.sourceKind === 'life_setup_text' ? (patch.typedText ?? null) : null,
      draftJson: replacing ? null : row.draftJson,
      processingAttemptId: null, processingDigest: null, processingLeaseExpiresAt: null,
      errorCode: null, revision: row.revision + 1, updatedAt: now
    };
  }
  const updated = await getDb().update(storyIngestionDrafts).set(updates)
    .where(and(
      eq(storyIngestionDrafts.id, draftId),
      eq(storyIngestionDrafts.userId, userId),
      eq(storyIngestionDrafts.revision, patch.expectedRevision),
      sql`${storyIngestionDrafts.expiresAt} > ${now}`
    ))
    .returning({ id: storyIngestionDrafts.id }).get();
  if (!updated) throw createError({ statusCode: 409, statusMessage: 'Life Setup changed elsewhere' });
  return await getStoryIngestionDraft(userId, draftId, clock);
}

export async function discardStoryIngestionDraft(userId: string, draftId: string, clock: Clock = systemClock) {
  const now = clock.now().toISOString();
  const row = await rowForOwner(userId, draftId);
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Life Setup draft not found' });
  if (['committed', 'discarded', 'expired'].includes(row.state)) return false;

  const updated = await getDb().update(storyIngestionDrafts).set({
    state: 'discarded', typedSource: null, draftJson: null, processingAttemptId: null,
    processingDigest: null, processingLeaseExpiresAt: null, errorCode: null,
    revision: sql`${storyIngestionDrafts.revision} + 1`, updatedAt: now
  }).where(and(
    eq(storyIngestionDrafts.id, draftId),
    eq(storyIngestionDrafts.userId, userId),
    eq(storyIngestionDrafts.revision, row.revision),
    inArray(storyIngestionDrafts.state, ['capturing', 'processing', 'review', 'failed'])
  )).returning({ id: storyIngestionDrafts.id, state: storyIngestionDrafts.state }).get();

  return !!updated;
}

export async function claimStoryIngestionAttempt(args: {
  userId: string; draftId: string; expectedRevision: number; attemptId: string;
  sourceKind: StoryIngestionSourceKind; contentDigest: string; leaseExpiresAt: string; clock?: Clock;
  userDailyLimit: number; globalDailyLimit: number;
}) {
  // T0051: refuse before any AI spend in the archive; the draft stays.
  await assertContentWriteAccess(args.userId);
  const clock = args.clock ?? systemClock;
  const now = clock.now().toISOString();
  const existing = await getDb().select().from(storyIngestionAttempts)
    .where(eq(storyIngestionAttempts.attemptId, args.attemptId)).get();
  if (existing) {
    if (existing.userId !== args.userId || existing.draftId !== args.draftId || existing.contentDigest !== args.contentDigest
      || existing.sourceKind !== args.sourceKind || existing.draftRevision !== args.expectedRevision) {
      throw createError({ statusCode: 409, statusMessage: 'Processing attempt content changed' });
    }
    return { draft: await getStoryIngestionDraft(args.userId, args.draftId, clock), replay: true };
  }
  try {
    await executeD1Batch([
      {
        sql: `INSERT INTO story_ingestion_attempts
          (attempt_id,draft_id,user_id,usage_day,source_kind,content_digest,draft_revision,user_daily_limit,global_daily_limit,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`,
        params: [args.attemptId, args.draftId, args.userId, now.slice(0, 10), args.sourceKind, args.contentDigest,
          args.expectedRevision, args.userDailyLimit, args.globalDailyLimit, now]
      },
      {
        sql: `UPDATE story_ingestion_drafts SET state='processing', processing_attempt_id=?, processing_digest=?,
          processing_lease_expires_at=?, error_code=NULL, revision=revision+1, updated_at=?
          WHERE id=? AND user_id=? AND revision=? AND expires_at > ?`,
        params: [args.attemptId, args.contentDigest, args.leaseExpiresAt, now, args.draftId, args.userId, args.expectedRevision, now]
      }
    ]);
  } catch (error) {
    const recheck = await getDb().select().from(storyIngestionAttempts)
      .where(eq(storyIngestionAttempts.attemptId, args.attemptId)).get();
    if (recheck && recheck.userId === args.userId && recheck.draftId === args.draftId
      && recheck.contentDigest === args.contentDigest && recheck.sourceKind === args.sourceKind) {
      return { draft: await getStoryIngestionDraft(args.userId, args.draftId, clock), replay: true };
    }
    await mapDatabaseError(error);
  }
  return { draft: await getStoryIngestionDraft(args.userId, args.draftId, clock), replay: false };
}

export async function finishStoryIngestionAttempt(args: {
  userId: string; draftId: string; attemptId: string; contentDigest: string;
  items?: StoryIngestionItem[]; issues?: StoryIngestionDraftV1['issues']; errorCode?: string; clock?: Clock;
}) {
  const clock = args.clock ?? systemClock;
  const row = await rowForOwner(args.userId, args.draftId);
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Life Setup draft not found' });
  const now = clock.now().toISOString();
  const ownsLease = row.state === 'processing'
    && row.processingAttemptId === args.attemptId
    && row.processingDigest === args.contentDigest
    && !!row.processingLeaseExpiresAt
    && row.processingLeaseExpiresAt > now
    && row.expiresAt > now;
  if (!ownsLease) return mapDraftRow(row);

  const nextState = args.errorCode ? 'failed' : 'review';
  const next = storyIngestionDraftV1Schema.parse({
    schemaVersion: 1, id: row.id, revision: row.revision + 1, state: nextState,
    sourceKind: row.sourceKind, createdAt: row.createdAt, expiresAt: row.expiresAt,
    items: args.items ?? [], issues: args.issues ?? [], errorCode: args.errorCode ?? null,
    receipt: null, reviewEditCount: 0
  });
  if (serializedStoryIngestionDraftBytes(next) > STORY_INGESTION_DRAFT_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Life Setup draft is too large' });
  }
  await getDb().update(storyIngestionDrafts).set({
    state: nextState, draftJson: args.errorCode ? row.draftJson : JSON.stringify(next),
    typedSource: args.errorCode ? row.typedSource : null,
    processingAttemptId: null, processingDigest: null, processingLeaseExpiresAt: null,
    errorCode: args.errorCode ?? null, revision: row.revision + 1, updatedAt: now
  }).where(and(
    eq(storyIngestionDrafts.id, args.draftId), eq(storyIngestionDrafts.userId, args.userId),
    eq(storyIngestionDrafts.state, 'processing'), eq(storyIngestionDrafts.processingAttemptId, args.attemptId),
    eq(storyIngestionDrafts.processingDigest, args.contentDigest),
    sql`${storyIngestionDrafts.processingLeaseExpiresAt} > ${now}`,
    sql`${storyIngestionDrafts.expiresAt} > ${now}`
  )).run();
  await getDb().update(storyIngestionAttempts).set({ outcomeCode: args.errorCode ?? 'review', completedAt: now })
    .where(eq(storyIngestionAttempts.attemptId, args.attemptId)).run();
  return await getStoryIngestionDraft(args.userId, args.draftId, clock);
}

function selectedItemsOrThrow(draft: StoryIngestionDraftV1, acceptedDay: string) {
  const selected = draft.items.filter((item) => item.included);
  if (!selected.length) throw createError({ statusCode: 422, statusMessage: 'Select at least one item' });
  const invalid = selected.filter((item) => hasBlockingStoryIngestionIssues(item));
  if (invalid.length) {
    throw createError({ statusCode: 422, statusMessage: 'Selected items need attention', data: { code: 'selected_item_issues', itemIds: invalid.map((item) => item.id) } });
  }
  const seen = new Set<string>();
  for (const item of selected) {
    if (!item.title.trim()) throw createError({ statusCode: 422, statusMessage: 'A selected item needs a title', data: { itemIds: [item.id] } });
    const key = storyIngestionItemDedupeKey(item);
    if (seen.has(key)) throw createError({ statusCode: 422, statusMessage: 'Duplicate selected items' });
    seen.add(key);
    if (item.kind === 'memory' && !item.eventDate) throw createError({ statusCode: 422, statusMessage: 'A selected memory needs a date' });
    if (item.kind === 'phase' && (!item.startDate || !item.phaseEndState || item.phaseEndState === 'unknown' || (item.phaseEndState === 'ended' && !item.endDate))) {
      throw createError({ statusCode: 422, statusMessage: 'A selected phase needs complete dates' });
    }
    const primaryDate = item.kind === 'memory' ? item.eventDate! : item.startDate!;
    if (isStoryDateInputWhollyAfter(primaryDate, acceptedDay)) throw createError({ statusCode: 422, statusMessage: 'A selected item cannot be wholly in the future', data: { itemIds: [item.id] } });
    if (item.kind === 'phase' && item.phaseEndState === 'ended') {
      if (isStoryDateRangeContradictory(item.startDate!, item.endDate!)) throw createError({ statusCode: 422, statusMessage: 'A selected phase ends before it starts', data: { itemIds: [item.id] } });
      if (isStoryDateInputWhollyAfter(item.endDate!, acceptedDay)) throw createError({ statusCode: 422, statusMessage: 'A selected phase cannot end wholly in the future', data: { itemIds: [item.id] } });
    }
  }
  return selected;
}

function canonicalPhaseFromItem(item: StoryIngestionItem, acceptedDay: string, colorKey: string, sortOrder: number): StoryPhase {
  const start = item.startDate!;
  const ended = item.phaseEndState === 'ended';
  const end = ended ? item.endDate! : null;
  const now = new Date().toISOString();
  return {
    id: item.canonicalId, title: item.title, startDate: projectStoryDate(start, 'start'),
    startDatePrecision: start.precision,
    endDate: end ? projectStoryDate(end, 'end', acceptedDay) : null,
    endDatePrecision: end?.precision ?? null,
    categoryId: item.categoryId, colorKey, description: item.description, media: [],
    detailPromptDismissed: false, sortOrder, revision: 1,
    createdAt: now, updatedAt: now
  };
}

async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function commitStoryIngestionDraft(args: {
  userId: string; draftId: string; expectedRevision: number; confirmationId: string; clock?: Clock;
  effects?: Partial<{
    invalidateAppDataCache: typeof invalidateAppDataCache;
    invalidateHomeResurfacingCache: typeof invalidateHomeResurfacingCache;
    captureAnalyticsEvent: typeof captureServerAnalyticsEvent;
    syncAnalyticsUserProperties: typeof syncAnalyticsUserProperties;
  }>;
}): Promise<StoryIngestionReceipt> {
  const clock = args.clock ?? systemClock;
  const effects = {
    invalidateAppDataCache: args.effects?.invalidateAppDataCache ?? invalidateAppDataCache,
    invalidateHomeResurfacingCache: args.effects?.invalidateHomeResurfacingCache ?? invalidateHomeResurfacingCache,
    captureAnalyticsEvent: args.effects?.captureAnalyticsEvent ?? captureServerAnalyticsEvent,
    syncAnalyticsUserProperties: args.effects?.syncAnalyticsUserProperties ?? syncAnalyticsUserProperties
  };
  const row = await rowForOwner(args.userId, args.draftId);
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Life Setup draft not found' });
  const nowDate = clock.now();
  const now = nowDate.toISOString();
  if (row.state === 'committed') {
    if (!row.receiptJson || (row.receiptExpiresAt && row.receiptExpiresAt <= now)) {
      throw createError({ statusCode: 410, statusMessage: 'Life Setup receipt expired' });
    }
    const receipt = JSON.parse(row.receiptJson) as StoryIngestionReceipt;
    if (receipt.confirmationId !== args.confirmationId) {
      throw createError({ statusCode: 409, statusMessage: 'This draft was already committed with different confirmation', data: { code: 'confirmation_conflict' } });
    }
    try { await effects.invalidateAppDataCache(args.userId); } catch { /* receipt replay may repair cache state */ }
    try { await effects.invalidateHomeResurfacingCache(args.userId); } catch { /* receipt replay remains successful */ }
    return receipt;
  }
  if (row.expiresAt <= now) throw createError({ statusCode: 410, statusMessage: 'Life Setup draft expired' });
  if (row.state !== 'review' || row.revision !== args.expectedRevision) {
    throw createError({ statusCode: 409, statusMessage: 'Life Setup changed elsewhere', data: { code: 'revision_conflict' } });
  }
  const draft = mapDraftRow(row);
  const acceptedDay = now.slice(0, 10);
  const selected = selectedItemsOrThrow(draft, acceptedDay);

  const db = getDb();
  let attempts = 3;
  let validationSnapshot: {
    storyVersion: number;
    rawPrefs: string;
    prefs: UserPreferences;
    canonicalPhases: StoryPhase[];
    existingEvents: StoryEvent[];
  } | null = null;

  while (attempts > 0) {
    attempts--;
    // 1. Read version, prefs, and sort order first
    const [versionRowBefore, prefsRow, sortRow] = await Promise.all([
      db.select().from(storyMutationVersions).where(eq(storyMutationVersions.userId, args.userId)).get(),
      db.select().from(userPreferences).where(eq(userPreferences.userId, args.userId)).get(),
      db.select({ max: sql<number | null>`max(${storyPhases.sortOrder})` }).from(storyPhases).where(eq(storyPhases.userId, args.userId)).get()
    ]);
    const storyVersionBefore = versionRowBefore?.version ?? 0;
    const rawPrefs = prefsRow?.prefs ?? '';
    const prefs = userPreferencesSchema.parse(rawPrefs ? JSON.parse(rawPrefs) : {});
    const enabledCategoryIds = new Set(prefs.storyCategories.filter((category) => category.enabled).map((category) => category.id));

    // 2. Load authoritative data
    const [existingPhases, existingEvents] = await Promise.all([
      listPhases(args.userId),
      listEvents(args.userId)
    ]);

    // 3. Verify version didn't change while reading
    const versionRowAfter = await db.select().from(storyMutationVersions).where(eq(storyMutationVersions.userId, args.userId)).get();
    const storyVersionAfter = versionRowAfter?.version ?? 0;
    if (storyVersionAfter !== storyVersionBefore) {
      if (attempts > 0) continue;
      throw createError({ statusCode: 409, statusMessage: 'Story changed during validation', data: { code: 'version_conflict' } });
    }

    // 4. Refresh the centralized access projection before the guarded batch.
    await assertQuotaAvailable(args.userId, 'story_items', selected.length);

    const canonicalPhases: StoryPhase[] = [];
    let nextSort = (sortRow?.max ?? -1) + 1;
    for (const item of selected.filter((candidate) => candidate.kind === 'phase')) {
      if (item.categoryId && !enabledCategoryIds.has(item.categoryId)) {
        throw createError({ statusCode: 422, statusMessage: 'A selected category is unavailable', data: { itemIds: [item.id] } });
      }
      canonicalPhases.push(canonicalPhaseFromItem(item, acceptedDay, storyCategoryColorKey(prefs.storyCategories, item.categoryId), nextSort++));
    }
    const finalPhases = [...existingPhases, ...canonicalPhases];
    const conflicts = canonicalPhases.filter((candidate) => evaluateStoryPhaseRules({
      phases: finalPhases, phaseId: candidate.id, draft: candidate, todayDate: acceptedDay
    }).blockingMessage);
    if (conflicts.length) {
      throw createError({ statusCode: 409, statusMessage: 'Selected phases conflict with My Story', data: { code: 'phase_overlap', itemIds: conflicts.map((phase) => draft.items.find((item) => item.canonicalId === phase.id)?.id).filter(Boolean) } });
    }
    const existingKeys = new Set([
      ...existingPhases.map((phase) => JSON.stringify(['phase', phase.title.trim().toLocaleLowerCase(), phase.startDate, phase.endDate])),
      ...existingEvents.map((event) => JSON.stringify(['memory', event.title.trim().toLocaleLowerCase(), event.eventDate]))
    ]);
    for (const item of selected) {
      const key = item.kind === 'memory'
        ? JSON.stringify(['memory', item.title.trim().toLocaleLowerCase(), projectStoryDate(item.eventDate!, 'event')])
        : JSON.stringify(['phase', item.title.trim().toLocaleLowerCase(), projectStoryDate(item.startDate!, 'start'), item.phaseEndState === 'ended' ? projectStoryDate(item.endDate!, 'end', acceptedDay) : null]);
      if (existingKeys.has(key) && !item.issues.includes('possible_existing_duplicate')) {
        throw createError({ statusCode: 409, statusMessage: 'An item may already exist', data: { code: 'duplicate', itemIds: [item.id] } });
      }
    }
    for (const item of selected.filter((candidate) => candidate.kind === 'memory')) {
      if (item.categoryId && !enabledCategoryIds.has(item.categoryId)) {
        throw createError({ statusCode: 422, statusMessage: 'A selected category is unavailable', data: { itemIds: [item.id] } });
      }
    }

    validationSnapshot = {
      storyVersion: storyVersionBefore,
      rawPrefs,
      prefs,
      canonicalPhases,
      existingEvents
    };
    break;
  }

  if (!validationSnapshot) {
    throw createError({ statusCode: 409, statusMessage: 'Story changed during validation', data: { code: 'version_conflict' } });
  }

  const { storyVersion, rawPrefs, prefs, canonicalPhases, existingEvents } = validationSnapshot;

  const receipt: StoryIngestionReceipt = {
    confirmationId: args.confirmationId,
    commitHash: await sha256(JSON.stringify(selected.map((item) => [item.id, item.canonicalId, item.kind]))),
    storyVersion: storyVersion + selected.length,
    committedAt: now,
    expiresAt: isoAfter(nowDate, STORY_INGESTION_RECEIPT_LIFETIME_MS),
    items: selected.map((item) => ({ draftItemId: item.id, canonicalId: item.canonicalId, kind: item.kind }))
  };
  const statements: D1BatchStatement[] = [{
    sql: `INSERT INTO story_commit_guards
      (user_id,draft_id,expected_story_version,expected_preferences,expected_draft_revision,confirmation_id,now_iso)
      VALUES (?,?,?,?,?,?,?)`,
    params: [args.userId, args.draftId, storyVersion, rawPrefs, args.expectedRevision, args.confirmationId, now]
  }];
  for (const phase of canonicalPhases) {
    statements.push({
      sql: `INSERT INTO story_phases
        (id,user_id,title,start_date,start_date_precision,end_date,end_date_precision,category_id,color_key,description,sort_order,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      params: [phase.id, args.userId, phase.title, phase.startDate, phase.startDatePrecision,
        phase.endDate, phase.endDatePrecision, phase.categoryId, phase.colorKey, phase.description,
        phase.sortOrder, now, now]
    });
  }
  for (const item of selected.filter((candidate) => candidate.kind === 'memory')) {
    statements.push({
      sql: `INSERT INTO story_events
        (id,user_id,title,event_date,event_date_precision,category,category_id,color_key,description,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      params: [item.canonicalId, args.userId, item.title, projectStoryDate(item.eventDate!, 'event'), item.eventDate!.precision,
        'none', item.categoryId, storyCategoryColorKey(prefs.storyCategories, item.categoryId), item.description, now, now]
    });
  }
  statements.push({
    sql: `UPDATE story_ingestion_drafts SET state='committed', typed_source=NULL, draft_json=NULL,
      processing_attempt_id=NULL, processing_digest=NULL, processing_lease_expires_at=NULL, error_code=NULL,
      receipt_json=?, receipt_expires_at=?, revision=revision+1, updated_at=? WHERE id=? AND user_id=?`,
    params: [JSON.stringify(receipt), receipt.expiresAt, now, args.draftId, args.userId]
  });
  statements.push({ sql: 'DELETE FROM story_commit_guards WHERE user_id=?', params: [args.userId] });
  try {
    await executeD1Batch(statements);
  } catch (error) {
    const freshRow = await rowForOwner(args.userId, args.draftId);
    if (freshRow?.state === 'committed' && freshRow.receiptJson) {
      const existingReceipt = JSON.parse(freshRow.receiptJson) as StoryIngestionReceipt;
      if (existingReceipt.confirmationId === args.confirmationId) {
        if (freshRow.receiptExpiresAt && freshRow.receiptExpiresAt <= now) {
          throw createError({ statusCode: 410, statusMessage: 'Life Setup receipt expired' });
        }
        try { await effects.invalidateAppDataCache(args.userId); } catch { /* receipt replay may repair cache state */ }
        try { await effects.invalidateHomeResurfacingCache(args.userId); } catch { /* receipt replay remains successful */ }
        return existingReceipt;
      }
    }
    await mapDatabaseError(
      error,
      selected.filter((item) => item.kind === 'phase').map((item) => item.id),
      args.userId,
      selected.length
    );
  }
  try { await effects.invalidateAppDataCache(args.userId); } catch { /* committed writes stay successful */ }
  try { await effects.invalidateHomeResurfacingCache(args.userId); } catch { /* committed writes stay successful */ }
  const selectedMemories = selected.filter((item) => item.kind === 'memory').length;
  await Promise.allSettled([
    recordAnalyticsStoryThreshold(args.userId, nowDate),
    effects.captureAnalyticsEvent(args.userId, 'life_setup_committed', {
      source_kind: draft.sourceKind,
      proposal_count: draft.items.length,
      selected_count: selected.length,
      excluded_count: draft.items.length - selected.length,
      edit_count: draft.reviewEditCount,
      duration_bucket: nowDate.getTime() - new Date(draft.createdAt).getTime() < 10 * 60_000
        ? 'under_10m'
        : nowDate.getTime() - new Date(draft.createdAt).getTime() < 60 * 60_000 ? '10m_to_1h' : '1h_plus',
      issue_count: draft.issues.length + draft.items.reduce((sum, item) => sum + item.issues.length, 0),
      outcome_code: 'committed'
    }),
    ...(selectedMemories > 0 && existingEvents.length === 0
      ? [effects.captureAnalyticsEvent(args.userId, 'first_memory_saved', { source: 'story' }), effects.syncAnalyticsUserProperties(args.userId)]
      : [])
  ]);
  return receipt;
}
