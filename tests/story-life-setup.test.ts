import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { annualPlanFraming, PLAN_LIMITS } from '../lib/domain/billing';
import { evaluateNormalized } from '../scripts/life-setup-eval-scoring';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { computed, nextTick, reactive, ref } from 'vue';
import { createEvent } from 'h3';
import {
  STORY_INGESTION_MAX_ITEMS,
  clonePlainData,
  deriveItemSemanticIssues,
  storyIngestionDraftV1Schema,
  storyIngestionItemDedupeKey,
  storyIngestionPatchSchema,
  storyIngestionItemSchema,
  storyIngestionYearHint,
  type StoryIngestionDraftV1,
  type StoryIngestionItem
} from '../lib/domain/storyIngestion';
import { evaluateStoryPhaseDateRules, evaluateStoryPhaseRules } from '../lib/domain/storyPhaseRules';
import {
  formatStoryDate,
  isExactStoryAnniversary,
  isStoryDateInputWhollyAfter,
  isStoryDateRangeContradictory,
  isStoryPhaseDefinitelyActiveOn,
  isValidStoryDateValue,
  projectStoryDate,
  storyDatePossibleBounds,
  type StoryDateInput
} from '../lib/domain/storyDates';
import { buildRemoteD1BatchBody, runNativeD1Batch, validateRemoteD1BatchResponse } from '../lib/database/d1Batch';
import {
  STORY_EXTRACTION_CONTEXT_MAX_BYTES,
  buildStoryExtractionPrompt,
  extractStoryDraft,
  normalizeProviderOutput,
  readBoundedProviderJson
} from '../server/utils/storyExtraction';
import { readBoundedJsonBody, readBoundedRequestBytes } from '../server/utils/boundedRequestBody';
import {
  cleanupAllLifeSetupRecordings, cleanupStaleLifeSetupRecordings, createLifeSetupRecorderController
} from '../app/composables/useLifeSetupRecorder';
import { useStoryLifeSetup } from '../app/composables/useStoryLifeSetup';
import { initializeMobileStoryEditorDates, mobileStoryEditorDateValues } from '../app/utils/mobileStoryEditorDates';
import { buildMobileStoryMutation } from '../app/utils/mobileStorySave';
import { createStorySetupDateFieldController } from '../app/utils/storySetupDateField';
import {
  applyLifeSetupReviewItemEdit,
  lifeSetupPhaseConflictIds,
  reconcileLifeSetupReviewItems,
  type LifeSetupReviewValidationContext
} from '../app/utils/lifeSetupReview';
import { evaluateStorySetupQuota } from '../app/utils/storySetupQuota';
import { parseStoryIngestionProcessParts } from '../server/utils/storyIngestionProcessRequest';
import { analyticsEventNames } from '../lib/domain/analytics';
import { stripLifeSetupRequestContent } from '../lib/observability/sentry-scrub';
import { resolveStoryIngestionConfig } from '../lib/domain/storyIngestionConfig';
import { storyEventSchema, storyPhaseSchema, storyPhaseUpdateSchema, type StoryPhase } from '../lib/domain/story';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import * as databaseSchema from '../server/db/schema';
import { normalizeD1ProxyRows, setD1BatchExecutorForTesting, setDbClientForTesting } from '../server/db/client';
import {
  claimStoryIngestionAttempt,
  commitStoryIngestionDraft,
  discardStoryIngestionDraft,
  expireStoryIngestionDrafts,
  finishStoryIngestionAttempt,
  getStoryIngestionDraft,
  patchStoryIngestionDraft
} from '../server/db/repositories/storyIngestion';
import { resetStoryForDevelopment } from '../server/db/repositories/storyDevelopment';
import { hasStoryItems } from '../server/db/repositories/story';
import { fetchUserPreferences, upsertUserPreferences } from '../server/db/repositories/userPreferences';
import { firstRunWelcomeEntry, isFirstRunLifeSetupEligible } from '../lib/domain/storyIngestion';
import { lifeSetupCheckoutReturnPath, parseLifeSetupCheckoutReturn } from '../app/utils/lifeSetupCheckoutReturn';
import { signupLandingTarget } from '../app/utils/firstRunLifeSetup';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const tickPromises = () => new Promise<void>((resolve) => setImmediate(resolve));

test('remote D1 get returns undefined when no row exists', () => {
  assert.equal(normalizeD1ProxyRows([], 'get'), undefined);
  assert.deepEqual(normalizeD1ProxyRows([['row']], 'get'), ['row']);
  assert.deepEqual(normalizeD1ProxyRows([], 'all'), []);
});

function draftFixture(overrides: Partial<StoryIngestionDraftV1> = {}): StoryIngestionDraftV1 {
  return storyIngestionDraftV1Schema.parse({
    schemaVersion: 1,
    id: '33333333-3333-4333-8333-333333333333',
    revision: 1,
    state: 'capturing',
    sourceKind: 'life_setup_text',
    typedText: null,
    createdAt: '2026-09-07T00:00:00.000Z',
    expiresAt: '2026-09-14T00:00:00.000Z',
    items: [],
    issues: [],
    errorCode: null,
    receipt: null,
    ...overrides
  });
}

async function productionRepositoryDatabase() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.keys(expectedSchema) as Array<keyof typeof expectedSchema>) {
    await client.execute(expectedSchema[table].createSql);
  }
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement);
  await client.execute(`INSERT OR IGNORE INTO billing_plan_limits (plan, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at)
    VALUES
      ('free', 3, 8, 250000000, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z'),
      ('pro', 200, 5000, ${PLAN_LIMITS.pro.maxStorageBytes}, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z')`);
  await client.execute(`INSERT INTO billing_runtime_state
    (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
    VALUES (1, 'test', 1, 0, 0, '2026-09-07T00:00:00.000Z')`);
  setDbClientForTesting(drizzle(client, { schema: databaseSchema }) as any);
  const binding = {
    prepare(sql: string) {
      const prepared = { sql, args: [] as unknown[] };
      return { ...prepared, bind: (...args: unknown[]) => ({ sql, args }) };
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements.map((statement) => ({ sql: statement.sql, args: statement.args })), 'write');
      return results.map(() => ({ success: true }));
    }
  };
  const executeBatch = (statements: Parameters<typeof runNativeD1Batch>[1]) => runNativeD1Batch(binding, statements);
  setD1BatchExecutorForTesting(executeBatch);
  return {
    client,
    executeBatch,
    close() {
      setD1BatchExecutorForTesting(null);
      setDbClientForTesting(null);
      client.close();
    }
  };
}

function fakeRecorder() {
  const listeners = new Map<string, Array<(value: any) => void>>();
  const permission = deferred<{ recordAudio: 'granted' }>();
  let recorderStatus = 'INACTIVE';
  let stopResult = Promise.resolve<any>({ blob: new Blob(['a'.repeat(2048)], { type: 'audio/webm' }), duration: 1000 });
  const calls = { start: 0, stop: 0, cancel: 0, remove: 0 };
  const plugin = {
    requestPermissions: () => permission.promise,
    startRecording: async () => { calls.start += 1; recorderStatus = 'RECORDING'; },
    pauseRecording: async () => { recorderStatus = 'PAUSED'; },
    resumeRecording: async () => { recorderStatus = 'RECORDING'; },
    stopRecording: () => { calls.stop += 1; recorderStatus = 'INACTIVE'; return stopResult; },
    cancelRecording: async () => { calls.cancel += 1; recorderStatus = 'INACTIVE'; },
    getRecordingStatus: async () => ({ status: recorderStatus }),
    addListener: async (name: string, listener: (value: any) => void) => {
      const entries = listeners.get(name) ?? [];
      entries.push(listener);
      listeners.set(name, entries);
      return { remove: async () => { calls.remove += 1; listeners.set(name, entries.filter((entry) => entry !== listener)); } };
    }
  };
  return {
    plugin: plugin as any,
    permission,
    calls,
    setStatus: (status: string) => { recorderStatus = status; },
    setStopResult: (result: Promise<any>) => { stopResult = result; },
    snapshotListeners: (name: string) => [...(listeners.get(name) ?? [])],
    emit: (name: string, value: any) => { for (const listener of listeners.get(name) ?? []) listener(value); }
  };
}

function recorderController(fake: ReturnType<typeof fakeRecorder>, options: Record<string, unknown> = {}) {
  return createLifeSetupRecorderController({
    client: true,
    native: false,
    getRecorder: async () => fake.plugin,
    createObjectURL: () => `blob:test-${Math.random()}`,
    revokeObjectURL: () => undefined,
    document: null,
    storage: null,
    ...options
  });
}

test('Story dates validate, project, and render without invented precision', () => {
  assert.equal(isValidStoryDateValue('2024-02-29', 'day'), true);
  assert.equal(isValidStoryDateValue('2023-02-29', 'day'), false);
  assert.equal(isValidStoryDateValue('2020', 'month'), false);
  assert.equal(projectStoryDate({ value: '2020-02', precision: 'month' }, 'start'), '2020-02-01');
  assert.equal(projectStoryDate({ value: '2020-02', precision: 'month' }, 'end'), '2020-02-29');
  assert.deepEqual(storyDatePossibleBounds('2020-02-01', 'month'), { earliest: '2020-02-01', latest: '2020-02-29' });
  assert.equal(formatStoryDate({ date: '2020-02-01', precision: 'month' }), 'Feb 2020');
  assert.equal(isExactStoryAnniversary({ precision: 'month' }), false);
  assert.equal(isExactStoryAnniversary({ precision: 'day' }), true);
  assert.equal(isStoryPhaseDefinitelyActiveOn({ startDate: '2020-01-01', startDatePrecision: 'month', endDate: '2026-12-31', endDatePrecision: 'month' }, '2026-09-07'), true);
  assert.equal(isStoryPhaseDefinitelyActiveOn({ startDate: '2020-01-01', startDatePrecision: 'month', endDate: '2026-12-31', endDatePrecision: 'month' }, '2026-12-07'), false);
  assert.equal(isStoryPhaseDefinitelyActiveOn({ startDate: '2020-01-01', startDatePrecision: 'month', endDate: null }, '2026-09-07'), true);
});

test('mixed-precision phase validation uses possible date bounds consistently', () => {
  const evaluate = (
    startDate: string,
    startDatePrecision: 'day' | 'month',
    endDate: string | null,
    endDatePrecision: 'day' | 'month' | null,
    todayDate = '2026-09-15'
  ) => evaluateStoryPhaseDateRules({ startDate, startDatePrecision, endDate, endDatePrecision }, todayDate);

  assert.equal(evaluate('2020-05-15', 'day', '2020-05-31', 'month').blockingMessage, null);
  assert.equal(evaluate('2020-05-01', 'month', '2020-05-05', 'day').blockingMessage, null);
  assert.match(evaluate('2020-06-01', 'day', '2020-05-31', 'month').blockingMessage ?? '', /end on or after/);
  assert.equal(evaluate('2024-02-29', 'day', '2024-02-29', 'month').blockingMessage, null);
  assert.equal(evaluate('2026-09-01', 'month', '2026-09-15', 'month').blockingMessage, null);
  assert.equal(evaluate('2020-05-01', 'month', null, null).blockingMessage, null);
  assert.match(evaluate('2026-10-01', 'month', null, null).blockingMessage ?? '', /future/);
  assert.match(evaluate('2020-05-01', 'month', '2026-10-31', 'month').blockingMessage ?? '', /future/);
  assert.equal(evaluateStoryPhaseRules({
    phases: [],
    draft: {
      startDate: '2020-05-15', startDatePrecision: 'day',
      endDate: '2020-05-31', endDatePrecision: 'month'
    },
    todayDate: '2026-09-15'
  }).blockingMessage, null);

  assert.equal(isStoryDateRangeContradictory(
    { value: '2020-05-15', precision: 'day' },
    { value: '2020-05', precision: 'month' }
  ), false);
  assert.equal(isStoryDateRangeContradictory(
    { value: '2020-06-01', precision: 'day' },
    { value: '2020-05', precision: 'month' }
  ), true);
  assert.equal(isStoryDateInputWhollyAfter({ value: '2026-09', precision: 'month' }, '2026-09-15'), false);
  assert.equal(isStoryDateInputWhollyAfter({ value: '2026-10', precision: 'month' }, '2026-09-15'), true);

  const normalized = normalizeProviderOutput({ items: [{
    kind: 'phase', title: 'Same-month phase', startDate: { value: '2020-05-15', precision: 'day' },
    endDate: { value: '2020-05', precision: 'month' }, phaseEndState: 'ended',
    issues: ['contradictory_dates']
  }] }, [], { phases: [], events: [] }, '2026-09-15');
  assert.deepEqual(normalized.items[0]?.issues, []);
  assert.equal(normalized.items[0]?.included, true);
});

test('ordinary mobile Story date mapping preserves precision through edit and save', () => {
  const timestamps = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  const memory = storyEventSchema.parse({
    id: 'memory-month', title: 'Moved home', eventDate: '2020-05-01', eventDatePrecision: 'month',
    categoryId: null, colorKey: 'neutral', description: null, media: [], ...timestamps
  });
  const memoryState = initializeMobileStoryEditorDates({ kind: 'memory', item: memory, defaultDate: '2026-09-15' });
  assert.deepEqual(memoryState.dateInput, { value: '2020-05', precision: 'month' });
  assert.deepEqual(mobileStoryEditorDateValues({
    kind: 'memory', ...memoryState, currentDay: '2026-09-15'
  }), { eventDate: '2020-05-01', eventDatePrecision: 'month' });
  assert.deepEqual(mobileStoryEditorDateValues({
    kind: 'memory', ...memoryState, dateInput: { value: '2020-06', precision: 'month' }, currentDay: '2026-09-15'
  }), { eventDate: '2020-06-01', eventDatePrecision: 'month' });

  const phase = storyPhaseSchema.parse({
    id: 'phase-mixed', title: 'A chapter', startDate: '2020-05-15', startDatePrecision: 'day',
    endDate: '2020-06-30', endDatePrecision: 'month', categoryId: null, colorKey: 'neutral',
    description: null, media: [], sortOrder: 0, ...timestamps
  });
  const phaseState = initializeMobileStoryEditorDates({ kind: 'phase', item: phase, defaultDate: '2026-09-15' });
  assert.deepEqual(phaseState, {
    dateInput: { value: '2020-05-15', precision: 'day' },
    endDateInput: { value: '2020-06', precision: 'month' },
    phaseEndState: 'ended'
  });
  assert.deepEqual(mobileStoryEditorDateValues({
    kind: 'phase', ...phaseState, currentDay: '2026-09-15'
  }), {
    startDate: '2020-05-15', startDatePrecision: 'day',
    endDate: '2020-06-30', endDatePrecision: 'month'
  });
  assert.deepEqual(mobileStoryEditorDateValues({
    kind: 'phase', ...phaseState, endDateInput: { value: '2020-06-18', precision: 'day' }, currentDay: '2026-09-15'
  }), {
    startDate: '2020-05-15', startDatePrecision: 'day',
    endDate: '2020-06-18', endDatePrecision: 'day'
  });
  assert.deepEqual(mobileStoryEditorDateValues({
    kind: 'phase', ...phaseState, phaseEndState: 'ongoing', currentDay: '2026-09-15'
  }), {
    startDate: '2020-05-15', startDatePrecision: 'day', endDate: null, endDatePrecision: null
  });

  const legacy = { ...memory } as any;
  delete legacy.eventDatePrecision;
  assert.deepEqual(
    initializeMobileStoryEditorDates({ kind: 'memory', item: legacy, defaultDate: '2026-09-15' }).dateInput,
    { value: '2020-05-01', precision: 'day' }
  );
  assert.deepEqual(mobileStoryEditorDateValues({
    kind: 'memory', dateInput: { value: '2024-02', precision: 'month' }, endDateInput: null,
    phaseEndState: 'unknown', currentDay: '2026-09-15'
  }), { eventDate: '2024-02-01', eventDatePrecision: 'month' });

  const mutation = buildMobileStoryMutation({
    kind: 'phase', clientId: 'new-phase',
    values: {
      title: 'A chapter', startDate: '2020-05-15', startDatePrecision: 'day',
      endDate: '2020-06-30', endDatePrecision: 'month', categoryId: null,
      colorKey: 'neutral', description: 'Notes-only edits retain both precisions.'
    },
    files: [], mediaOrderIds: [], removedMediaIds: []
  });
  assert.deepEqual(mutation, {
    kind: 'phase',
    values: {
      title: 'A chapter', categoryId: null, colorKey: 'neutral',
      description: 'Notes-only edits retain both precisions.',
      startDate: '2020-05-15', startDatePrecision: 'day',
      endDate: '2020-06-30', endDatePrecision: 'month'
    }
  });
  assert.throws(() => buildMobileStoryMutation({
    kind: 'memory', clientId: 'invalid-memory',
    values: {
      title: 'Missing precision', eventDate: '2020-05-01', categoryId: null,
      colorKey: 'neutral', description: null
    },
    files: [], mediaOrderIds: [], removedMediaIds: []
  }), /specific/);
});

test('Life Setup selection quota preserves review access while blocking only oversized commits', () => {
  assert.deepEqual(evaluateStorySetupQuota(3, 6, 8), {
    ready: true, remaining: 2, overage: 1, blocksCommit: true
  });
  assert.deepEqual(evaluateStorySetupQuota(0, 8, 8), {
    ready: true, remaining: 0, overage: 0, blocksCommit: false
  });
  assert.deepEqual(evaluateStorySetupQuota(1, null, null), {
    ready: false, remaining: null, overage: 0, blocksCommit: false
  });
});

test('coarse phase ranges are checked conservatively for overlap', () => {
  const phases = [
    { id: 'a', startDate: '2020-01-01', startDatePrecision: 'month' as const, endDate: '2020-12-31', endDatePrecision: 'month' as const },
    { id: 'b', startDate: '2020-02-01', endDate: '2020-08-01' },
    { id: 'c', startDate: '2020-03-01', endDate: '2020-09-01' }
  ];
  const result = evaluateStoryPhaseRules({
    phases,
    draft: { id: 'd', startDate: '2020-06-01', endDate: '2020-07-01' },
    todayDate: '2025-01-01'
  });
  assert.match(result.blockingMessage ?? '', /more than 3 overlapping phases/);
});

test('coarse boundaries do not trigger exact dense-boundary rejection', () => {
  const phases = [
    { id: 'a', startDate: '2020-01-01', endDate: '2020-01-10' },
    { id: 'b', startDate: '2020-01-15', endDate: '2020-01-20' }
  ];
  const result = evaluateStoryPhaseRules({
    phases,
    draft: {
      id: 'c', startDate: '2020-01-01', startDatePrecision: 'month',
      endDate: '2020-12-31', endDatePrecision: 'month'
    },
    todayDate: '2025-01-01'
  });
  assert.equal(result.blockingMessage, null);
});

test('draft schema round-trips precision and dedupes by semantic source date', () => {
  const item = {
    id: '11111111-1111-4111-8111-111111111111',
    canonicalId: '22222222-2222-4222-8222-222222222222',
    kind: 'memory' as const,
    title: 'Moved home', description: null, categoryId: null,
    eventDate: { value: '2019-06', precision: 'month' as const },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const draft = storyIngestionDraftV1Schema.parse({
    schemaVersion: 1, id: '33333333-3333-4333-8333-333333333333', revision: 1, state: 'review',
    sourceKind: 'life_setup_text', createdAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-08T00:00:00.000Z',
    items: [item], issues: [], errorCode: null, receipt: null
  });
  assert.deepEqual(draft.items[0]?.eventDate, item.eventDate);
  assert.equal(storyIngestionItemDedupeKey(item), storyIngestionItemDedupeKey({ ...item, title: '  MOVED   HOME ' }));
});

test('D1 helpers submit one batch and reject partial statement failures', async () => {
  const batches: unknown[][] = [];
  const binding = {
    prepare: (sql: unknown) => ({ bind: (...params: unknown[]) => ({ sql, params }) }),
    batch: async (statements: unknown[]) => { batches.push(statements); return statements.map(() => ({ success: true })); }
  };
  await runNativeD1Batch(binding, [{ sql: 'one', params: [1] }, { sql: 'two', params: [2] }]);
  assert.equal(batches.length, 1);
  assert.equal(batches[0]?.length, 2);
  assert.deepEqual(buildRemoteD1BatchBody([{ sql: 'one' }, { sql: 'two', params: [2] }]), { batch: [{ sql: 'one', params: [] }, { sql: 'two', params: [2] }] });
  await assert.rejects(() => validateRemoteD1BatchResponse({ success: true, result: [{ success: true }, { success: false }] }, 2));
});

test('extractor normalization keeps partial, duplicate, relative, and future results explicit', () => {
  const normalized = normalizeProviderOutput({ items: [
    { kind: 'memory', title: 'Next year', eventDate: { value: '2028-01', precision: 'month' } },
    { kind: 'memory', title: 'Someday', eventDate: null, issues: ['relative_date_needs_context'] },
    { kind: 'memory', title: 'Next year', eventDate: { value: '2028-01', precision: 'month' } },
    { kind: 'invalid' }
  ] }, [], { phases: [], events: [] }, '2026-09-06');
  assert.ok(normalized.issues.includes('partial_extraction'));
  assert.ok(normalized.items[0]?.issues.includes('future_date'));
  assert.ok(normalized.items[1]?.issues.includes('relative_date_needs_context'));
  assert.ok(normalized.items[2]?.issues.includes('duplicate_candidate'));
  assert.equal(normalized.items.every((item) => !item.included), true);
  assert.throws(() => normalizeProviderOutput({ items: [] }, [], { phases: [], events: [] }, '2026-09-06'));
});

test('Life Setup telemetry is allowlisted and request content is scrubbed', () => {
  assert.ok(analyticsEventNames.includes('life_setup_committed'));
  const request: Record<string, unknown> = { url: 'https://example.test/api/story/ingestions/id/process', data: { text: 'private' }, query_string: 'x=private', cookies: 'private' };
  stripLifeSetupRequestContent(request);
  assert.deepEqual(request, { url: 'https://example.test/api/story/ingestions/id/process' });
});

test('provider enablement is fail-closed, off-by-default, and parses boolean runtime settings', () => {
  // Enabled without API key is false
  assert.equal(resolveStoryIngestionConfig({ enabled: true, geminiApiKey: '' }).enabled, false);
  // Disabled with API key is false
  assert.equal(resolveStoryIngestionConfig({ enabled: false, geminiApiKey: 'secret' }).enabled, false);
  assert.equal(resolveStoryIngestionConfig({ enabled: 'false', geminiApiKey: 'secret' }).enabled, false);
  // Enabled with API key and valid baseline model is true
  assert.equal(resolveStoryIngestionConfig({ enabled: 'true', geminiApiKey: 'secret', model: 'gemini-3.8-flash' }).enabled, true);
  assert.equal(resolveStoryIngestionConfig({ enabled: '1', geminiApiKey: 'secret' }).enabled, true);
  assert.equal(resolveStoryIngestionConfig({
    enabled: true, geminiApiKey: 'secret', requireProviderPolicyAttestation: true,
    providerPolicyAttested: false
  }).enabled, false);
  assert.equal(resolveStoryIngestionConfig({
    enabled: true, geminiApiKey: 'secret', requireProviderPolicyAttestation: true,
    providerPolicyAttested: true
  }).enabled, true);
  // Rejects untested latest models
  assert.equal(resolveStoryIngestionConfig({ enabled: true, geminiApiKey: 'secret', model: 'gemini-latest' }).enabled, false);

  // Model profiles
  const config38 = resolveStoryIngestionConfig({ enabled: true, geminiApiKey: 'secret', model: 'gemini-3.8-flash' });
  assert.deepEqual(config38.extractor.profile.thinkingConfig, { thinkingLevel: 'low' });

  // Quotas bounded properly
  assert.deepEqual(resolveStoryIngestionConfig({ userDailyAttempts: 2.9, globalDailyAttempts: 1 }).quotas, {
    userDailyAttempts: 2,
    globalDailyAttempts: 2
  });
  assert.deepEqual(resolveStoryIngestionConfig({ userDailyAttempts: Number.POSITIVE_INFINITY, globalDailyAttempts: 'invalid' }).quotas, {
    userDailyAttempts: 3,
    globalDailyAttempts: 100
  });
});

test('legacy Story records default to day precision and invalid end metadata is rejected', () => {
  const timestamps = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  const phase = storyPhaseSchema.parse({ id: 'p', title: 'Phase', startDate: '2020-01-01', endDate: null, categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 0, ...timestamps });
  const event = storyEventSchema.parse({ id: 'e', title: 'Memory', eventDate: '2020-01-01', categoryId: null, colorKey: 'neutral', description: null, media: [], ...timestamps });
  assert.equal(phase.startDatePrecision, 'day');
  assert.equal(event.eventDatePrecision, 'day');
  assert.equal(storyPhaseUpdateSchema.safeParse({ endDate: null, endDatePrecision: 'year' }).success, false);
  assert.equal(storyPhaseUpdateSchema.safeParse({ endDate: '2020-01-01', endDatePrecision: null }).success, false);
  assert.equal(storyPhaseUpdateSchema.safeParse({ startDate: '2020-05-01', endDate: '2020-01-01', endDatePrecision: 'day' }).success, false);
});

test('clonePlainData safely strips Vue reactive proxies and preserves plain data structure', () => {
  const reactiveProxy = reactive({
    id: 'draft-1',
    items: [
      {
        id: 'item-1',
        title: 'Proxy Title', eventDate: { value: '2020-01', precision: 'month' as const }
      }
    ]
  });

  const cloned = clonePlainData(reactiveProxy);
  assert.deepEqual(cloned, {
    id: 'draft-1',
    items: [
      {
        id: 'item-1',
        title: 'Proxy Title',
        eventDate: { value: '2020-01', precision: 'month' }
      }
    ]
  });
  // Modifying proxy doesn't modify cloned object
  (reactiveProxy as any).id = 'draft-modified';
  assert.equal(cloned.id, 'draft-1');
});

test('production date field never retains a stale month while invalid or cleared text is visible', async () => {
  const model = ref<any>({ value: '1999-09', precision: 'month' });
  const field = createStorySetupDateFieldController(model);
  for (const typed of ['2', '20', '2020-13'] as const) {
    field.onDateInput(typed);
    assert.equal(model.value, null);
    assert.equal(field.localMonth.value, typed);
    assert.equal(field.fieldIssue.value, 'Choose a valid month');
    await tickPromises();
  }
  field.onDateInput('2020-08');
  assert.deepEqual(model.value, { value: '2020-08', precision: 'month' });
  field.onDateInput('');
  assert.equal(model.value, null);
  assert.equal(field.fieldIssue.value, null);
});

test('production date field asks for finer precision and rejects invalid visible dates', async () => {
  const model = ref<any>({ value: '2020-08-12', precision: 'day' });
  const field = createStorySetupDateFieldController(model);
  field.onPrecisionChange('month');
  assert.deepEqual(model.value, { value: '2020-08', precision: 'month' });
  assert.equal(field.localMonth.value, '2020-08');
  assert.equal(field.fieldIssue.value, null);
  await tickPromises();
  field.onDateInput('2020-13');
  assert.equal(model.value, null);
  assert.equal(field.fieldIssue.value, 'Choose a valid month');
  field.onDateInput('2020-08');
  assert.deepEqual(model.value, { value: '2020-08', precision: 'month' });
  await tickPromises();
  field.onPrecisionChange('day');
  assert.equal(model.value, null);
  assert.equal(field.fieldIssue.value, 'Choose a day');
  field.onDateInput('2020-02-30');
  assert.equal(model.value, null);
  assert.equal(field.fieldIssue.value, 'Choose a valid date');
});

test('switching specificity preserves a known day only while its month stays unchanged', () => {
  const model = ref<any>({ value: '2020-08-12', precision: 'day' });
  const field = createStorySetupDateFieldController(model);
  field.onPrecisionChange('month');
  field.onPrecisionChange('day');
  assert.deepEqual(model.value, { value: '2020-08-12', precision: 'day' });
  field.onPrecisionChange('month');
  field.onDateInput('2020-09');
  field.onPrecisionChange('day');
  assert.equal(model.value, null);
  assert.equal(field.localMonth.value, '2020-09');
  assert.equal(field.fieldIssue.value, 'Choose a day');
});

test('deriveItemSemanticIssues handles duplicate survivor and retains relative warnings', () => {
  const item1: StoryIngestionItem = {
    id: '1', canonicalId: 'c1', kind: 'memory', title: 'Moved to Austin', description: null, categoryId: null,
    eventDate: { value: '2020-05', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const item2: StoryIngestionItem = {
    id: '2', canonicalId: 'c2', kind: 'memory', title: 'Moved to Austin', description: null, categoryId: null,
    eventDate: { value: '2020-05', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };

  // When both duplicates are included:
  const issuesBoth = deriveItemSemanticIssues({
    item: item2,
    allDraftItems: [item1, item2],
    enabledCategoryIds: new Set(),
    currentDay: '2026-09-07',
    existingPhases: [],
    existingEvents: []
  });
  assert.ok(issuesBoth.includes('duplicate_candidate'));

  // Survivor logic: when user excludes item1, item2 is clean and unblocked
  const issuesOneExcluded = deriveItemSemanticIssues({
    item: item2,
    allDraftItems: [{ ...item1, included: false }, item2],
    enabledCategoryIds: new Set(),
    currentDay: '2026-09-07',
    existingPhases: [],
    existingEvents: []
  });
  assert.equal(issuesOneExcluded.includes('duplicate_candidate'), false);

  // Warning retention: relative_date_needs_context stays even when editing title or category
  const itemRelative: StoryIngestionItem = {
    id: '3', canonicalId: 'c3', kind: 'memory', title: 'Age 7 in Oregon', description: null, categoryId: null,
    eventDate: null, startDate: null, endDate: null, phaseEndState: null, included: false,
    issues: ['relative_date_needs_context']
  };
  const issuesEdited = deriveItemSemanticIssues({
    item: { ...itemRelative, title: 'Updated Title' },
    allDraftItems: [{ ...itemRelative, title: 'Updated Title' }],
    enabledCategoryIds: new Set(),
    currentDay: '2026-09-07',
    existingPhases: [],
    existingEvents: []
  });
  assert.ok(issuesEdited.includes('relative_date_needs_context'));
});

test('production review reconciliation keeps current issues when a server response predates local edits', () => {
  const serverItem: StoryIngestionItem = {
    id: '24111111-1111-4111-8111-111111111111', canonicalId: '25111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Old server title', description: null, categoryId: null,
    eventDate: null, startDate: null, endDate: null, phaseEndState: null,
    included: false, issues: ['unknown_date']
  };
  const localItem = { ...serverItem, title: 'New local title', included: true, issues: [] as StoryIngestionItem['issues'] };
  const reconciled = reconcileLifeSetupReviewItems({
    localItems: [localItem],
    serverItems: [{ ...serverItem, issues: ['unknown_date', 'relative_date_needs_context'] }],
    knownItemIds: new Set([serverItem.id]),
    replaceAll: false
  });
  assert.equal(reconciled.items[0]?.title, 'New local title');
  assert.equal(reconciled.items[0]?.included, true);
  assert.deepEqual(reconciled.items[0]?.issues, []);
  const matching = reconcileLifeSetupReviewItems({
    localItems: [serverItem],
    serverItems: [{ ...serverItem, issues: ['unknown_date', 'relative_date_needs_context'] }],
    knownItemIds: new Set([serverItem.id]),
    replaceAll: false
  });
  assert.deepEqual(matching.items[0]?.issues, ['unknown_date', 'relative_date_needs_context']);
});

test('production review edit path reactively auto-selects only corrected conflict-free items', async () => {
  const context: LifeSetupReviewValidationContext = {
    categories: [], phases: [], events: [], currentDay: '2026-09-15'
  };
  const invalidMemory: StoryIngestionItem = {
    id: 'review-memory', canonicalId: 'canonical-memory', kind: 'memory', title: 'Moved home',
    description: null, categoryId: null, eventDate: null, startDate: null, endDate: null,
    phaseEndState: null, included: false, issues: ['unknown_date']
  };
  const items = ref<StoryIngestionItem[]>([invalidMemory]);
  const selectedCount = computed(() => items.value.filter((item) => item.included).length);
  const conflicts = computed(() => lifeSetupPhaseConflictIds(items.value, context.phases, context.currentDay));
  assert.equal(selectedCount.value, 0);
  assert.equal(conflicts.value.size, 0);

  const pendingSave = deferred<StoryIngestionItem[]>();
  const corrected = applyLifeSetupReviewItemEdit({
    items: items.value,
    editedItem: { ...invalidMemory, eventDate: { value: '2020-05', precision: 'month' } },
    context
  });
  items.value = corrected.items;
  await nextTick();
  assert.equal(selectedCount.value, 1);
  assert.equal(items.value[0]?.included, true);
  assert.deepEqual(items.value[0]?.issues, []);
  assert.equal(conflicts.value.size, 0);

  pendingSave.resolve([invalidMemory]);
  const staleResponse = await pendingSave.promise;
  const reconciled = reconcileLifeSetupReviewItems({
    localItems: items.value,
    serverItems: staleResponse,
    knownItemIds: new Set([invalidMemory.id]),
    replaceAll: false
  });
  assert.equal(reconciled.items[0]?.included, true);
  assert.deepEqual(reconciled.items[0]?.eventDate, { value: '2020-05', precision: 'month' });

  const invalidPhase: StoryIngestionItem = {
    id: 'review-phase', canonicalId: 'canonical-phase', kind: 'phase', title: 'College',
    description: null, categoryId: null, eventDate: null, startDate: null, endDate: null,
    phaseEndState: 'unknown', included: false, issues: ['unknown_date', 'unknown_phase_end']
  };
  const correctedPhase = applyLifeSetupReviewItemEdit({
    items: [invalidPhase],
    editedItem: {
      ...invalidPhase, startDate: { value: '2018-08', precision: 'month' },
      phaseEndState: 'ongoing'
    },
    context
  });
  assert.equal(correctedPhase.items[0]?.included, true);

  const manuallyExcluded = { ...items.value[0]!, included: false };
  const ordinaryEdit = applyLifeSetupReviewItemEdit({
    items: [manuallyExcluded], editedItem: { ...manuallyExcluded, description: 'A note' }, context
  });
  assert.equal(ordinaryEdit.items[0]?.included, false);

  const stillInvalid = applyLifeSetupReviewItemEdit({
    items: [invalidMemory], editedItem: { ...invalidMemory, title: 'Still missing a date' }, context
  });
  assert.equal(stillInvalid.items[0]?.included, false);
  assert.ok(stillInvalid.items[0]?.issues.includes('unknown_date'));
});

test('corrected review items stay excluded when prospective selection would conflict', () => {
  const context: LifeSetupReviewValidationContext = {
    categories: [], phases: [], events: [], currentDay: '2026-09-15'
  };
  const selectedMemory: StoryIngestionItem = {
    id: 'selected-memory', canonicalId: 'selected-memory-canonical', kind: 'memory', title: 'Moved home',
    description: null, categoryId: null, eventDate: { value: '2020-05', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const invalidDuplicate: StoryIngestionItem = {
    ...selectedMemory, id: 'duplicate-memory', canonicalId: 'duplicate-memory-canonical',
    eventDate: null, included: false, issues: ['unknown_date']
  };
  const duplicate = applyLifeSetupReviewItemEdit({
    items: [selectedMemory, invalidDuplicate],
    editedItem: { ...invalidDuplicate, eventDate: { value: '2020-05', precision: 'month' } },
    context
  });
  assert.equal(duplicate.items[1]?.included, false);
  assert.ok(duplicate.automaticSelectionIssues.includes('duplicate_candidate'));

  const existingEvent = storyEventSchema.parse({
    id: 'existing-memory', title: 'First job', eventDate: '2021-04-01', eventDatePrecision: 'month',
    categoryId: null, colorKey: 'neutral', description: null, media: [],
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
  });
  const invalidExistingMatch: StoryIngestionItem = {
    ...invalidDuplicate, id: 'existing-match', canonicalId: 'existing-match-canonical',
    title: 'First job'
  };
  const existingMatch = applyLifeSetupReviewItemEdit({
    items: [invalidExistingMatch],
    editedItem: { ...invalidExistingMatch, eventDate: { value: '2021-04', precision: 'month' } },
    context: { ...context, events: [existingEvent] }
  });
  assert.equal(existingMatch.items[0]?.included, false);
  assert.ok(existingMatch.items[0]?.issues.includes('possible_existing_duplicate'));

  const selectedPhases = Array.from({ length: 3 }, (_, index): StoryIngestionItem => ({
    id: `selected-phase-${index}`, canonicalId: `selected-phase-canonical-${index}`,
    kind: 'phase', title: `Phase ${index}`, description: null, categoryId: null, eventDate: null,
    startDate: { value: '2020-01', precision: 'month' },
    endDate: { value: '2020-12', precision: 'month' }, phaseEndState: 'ended',
    included: true, issues: []
  }));
  const invalidFourth: StoryIngestionItem = {
    id: 'fourth-phase', canonicalId: 'fourth-phase-canonical', kind: 'phase', title: 'Fourth phase',
    description: null, categoryId: null, eventDate: null, startDate: null, endDate: null,
    phaseEndState: 'unknown', included: false, issues: ['unknown_date', 'unknown_phase_end']
  };
  const fourth = applyLifeSetupReviewItemEdit({
    items: [...selectedPhases, invalidFourth],
    editedItem: {
      ...invalidFourth,
      startDate: { value: '2020-02', precision: 'month' },
      endDate: { value: '2020-11', precision: 'month' },
      phaseEndState: 'ended'
    },
    context
  });
  assert.equal(fourth.items.at(-1)?.included, false);
  assert.ok(fourth.automaticSelectionIssues.includes('phase_overlap'));
});

test('auto-selection checks new conflicts on neighbouring selected phases before a save response', async () => {
  const context: LifeSetupReviewValidationContext = {
    categories: [], phases: [], events: [], currentDay: '2026-09-15'
  };
  const phase = (id: string, start: string, end: string): StoryIngestionItem => ({
    id, canonicalId: `canonical-${id}`, kind: 'phase', title: id, description: null,
    categoryId: null, eventDate: null, startDate: { value: start, precision: 'day' },
    endDate: { value: end, precision: 'day' }, phaseEndState: 'ended', included: true, issues: []
  });
  const first = phase('first', '2020-01-01', '2020-01-02');
  const neighbour = phase('neighbour', '2020-02-10', '2020-02-11');
  const corrected = phase('corrected', '2020-03-20', '2020-03-21');
  const invalid: StoryIngestionItem = {
    ...corrected, endDate: null, included: false, issues: ['unknown_date']
  };
  const items = ref([first, neighbour, invalid]);
  const conflicts = computed(() => lifeSetupPhaseConflictIds(items.value, context.phases, context.currentDay));
  const selected = computed(() => items.value.filter((item) => item.included).length);
  assert.equal(conflicts.value.size, 0);
  assert.equal(selected.value, 2);
  const prospectiveConflicts = lifeSetupPhaseConflictIds([first, neighbour, corrected], [], context.currentDay);
  assert.equal(prospectiveConflicts.has(corrected.canonicalId), false);
  assert.equal(prospectiveConflicts.has(neighbour.canonicalId), true);

  const result = applyLifeSetupReviewItemEdit({
    items: items.value, editedItem: { ...corrected, included: false }, context
  });
  items.value = result.items;
  assert.deepEqual(result.automaticSelectionIssues, ['phase_overlap']);
  assert.equal(selected.value, 2);
  assert.equal(conflicts.value.size, 0);
  await nextTick();
  assert.equal(items.value[2]?.included, false);
  assert.equal(conflicts.value.size, 0);

  // An explicit selection remains possible, with the resulting conflict
  // reflected immediately so confirmation cannot bypass review validation.
  items.value[2]!.included = true;
  assert.equal(selected.value, 3);
  assert.equal(conflicts.value.has(neighbour.canonicalId), true);
});

test('a newer checkbox choice does not briefly restore stale warnings on another item', () => {
  const first: StoryIngestionItem = {
    id: '24111111-1111-4111-8111-111111111111', canonicalId: '25111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Moved home', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' }, startDate: null, endDate: null, phaseEndState: null,
    included: true, issues: []
  };
  const second: StoryIngestionItem = { ...first, id: '26111111-1111-4111-8111-111111111111', canonicalId: '27111111-1111-4111-8111-111111111111' };
  const reconciled = reconcileLifeSetupReviewItems({
    localItems: [first, { ...second, included: false, issues: [] }],
    serverItems: [{ ...first, issues: ['duplicate_candidate'] }, { ...second, issues: ['duplicate_candidate'] }],
    knownItemIds: new Set([first.id, second.id]),
    replaceAll: false
  });
  assert.deepEqual(reconciled.items.map((item) => item.issues), [[], []]);
});

test('production review reconciliation opens a server-added row and replaces rows for a new draft', () => {
  const first: StoryIngestionItem = {
    id: '26111111-1111-4111-8111-111111111111', canonicalId: '27111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'First', description: null, categoryId: null, eventDate: null,
    startDate: null, endDate: null, phaseEndState: null, included: false, issues: ['unknown_date']
  };
  const added = { ...first, id: '28111111-1111-4111-8111-111111111111', canonicalId: '29111111-1111-4111-8111-111111111111', title: '' };
  const merged = reconcileLifeSetupReviewItems({
    localItems: [first], serverItems: [first, added], knownItemIds: new Set([first.id]), replaceAll: false
  });
  assert.equal(merged.items.length, 2);
  assert.equal(merged.newItemId, added.id);
  const replaced = reconcileLifeSetupReviewItems({
    localItems: [first], serverItems: [added], knownItemIds: new Set([first.id]), replaceAll: true
  });
  assert.deepEqual(replaced.items.map((item) => item.id), [added.id]);
  assert.equal(replaced.newItemId, null);
});

test('review reconciliation does not restore or edit a locally deleted known item from an older save response', () => {
  const first: StoryIngestionItem = {
    id: '51111111-1111-4111-8111-111111111111', canonicalId: '52111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'First', description: null, categoryId: null, eventDate: null,
    startDate: null, endDate: null, phaseEndState: null, included: false, issues: ['unknown_date']
  };
  const second: StoryIngestionItem = {
    ...first,
    id: '53111111-1111-4111-8111-111111111111', canonicalId: '54111111-1111-4111-8111-111111111111', title: 'Second'
  };
  const reconciled = reconcileLifeSetupReviewItems({
    localItems: [second],
    serverItems: [first, second],
    knownItemIds: new Set([first.id, second.id]),
    replaceAll: false
  });
  assert.deepEqual(reconciled.items.map((item) => item.id), [second.id]);
  assert.equal(reconciled.newItemId, null);
});

test('Add item request schema requires stable operation identity', () => {
  const addMemoryPatch = storyIngestionPatchSchema.parse({
    action: 'addItem',
    expectedRevision: 1,
    operationId: '11111111-1111-4111-8111-111111111111',
    kind: 'memory'
  });
  assert.equal(addMemoryPatch.action, 'addItem');
  assert.equal(addMemoryPatch.kind, 'memory');

  const addPhasePatch = storyIngestionPatchSchema.parse({
    action: 'addItem',
    expectedRevision: 2,
    operationId: '22222222-2222-4222-8222-222222222222',
    kind: 'phase'
  });
  assert.equal(addPhasePatch.kind, 'phase');

  // Verify 40-item cap constraint in domain
  assert.equal(STORY_INGESTION_MAX_ITEMS, 40);
});

test('production repository replays Add another with stable server IDs and enforces 40 items', async () => {
  const client = createClient({ url: ':memory:' });
  await client.execute(expectedSchema.story_ingestion_drafts.createSql);
  await client.execute(expectedSchema.story_ingestion_attempts.createSql);
  setDbClientForTesting(drizzle(client, { schema: databaseSchema }) as any);
  const now = { now: () => new Date('2026-09-07T12:00:00.000Z') };
  const base = draftFixture({ state: 'review' });
  await client.execute({
    sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    args: [base.id, 'user-repo', '55555555-5555-4555-8555-555555555555', 'review', 1, 'life_setup_text', JSON.stringify(base), base.createdAt, base.createdAt, base.expiresAt]
  });
  const operationId = '66666666-6666-4666-8666-666666666666';
  const first = await patchStoryIngestionDraft('user-repo', base.id, { action: 'addItem', expectedRevision: 1, operationId, kind: 'memory' }, now);
  const replay = await patchStoryIngestionDraft('user-repo', base.id, { action: 'addItem', expectedRevision: 1, operationId, kind: 'memory' }, now);
  assert.equal(first.items.length, 1);
  assert.equal(replay.items.length, 1);
  assert.equal(replay.items[0]?.id, first.items[0]?.id);
  assert.equal(replay.items[0]?.canonicalId, first.items[0]?.canonicalId);
  assert.equal(replay.items[0]?.included, false);

  const operationId2 = '66666666-6666-4666-8666-666666666667';
  const second = await patchStoryIngestionDraft('user-repo', base.id, { action: 'addItem', expectedRevision: 2, operationId: operationId2, kind: 'phase' }, now);
  assert.equal(second.items.length, 2);
  assert.equal(second.items[0]?.kind, 'phase');
  assert.equal(second.items[1]?.id, first.items[0]?.id);

  const fortyItems = Array.from({ length: 40 }, (_, index): StoryIngestionItem => ({
    id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    canonicalId: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    kind: 'memory', title: `Memory ${index}`, description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: false, issues: []
  }));
  const full = draftFixture({ id: '77777777-7777-4777-8777-777777777777', state: 'review', items: fortyItems });
  await client.execute({
    sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    args: [full.id, 'user-full', '88888888-8888-4888-8888-888888888888', 'review', 1, 'life_setup_text', JSON.stringify(full), full.createdAt, full.createdAt, full.expiresAt]
  });
  await assert.rejects(
    patchStoryIngestionDraft('user-full', full.id, {
      action: 'addItem', expectedRevision: 1, operationId: '99999999-9999-4999-8999-999999999999', kind: 'phase'
    }, now),
    (reason: any) => reason?.statusCode === 400
  );
  setDbClientForTesting(null);
  client.close();
});

test('production review save allows deleting proposals while preserving item identity checks', async () => {
  const database = await productionRepositoryDatabase();
  try {
    const first: StoryIngestionItem = {
      id: '41111111-1111-4111-8111-111111111111', canonicalId: '42111111-1111-4111-8111-111111111111',
      kind: 'memory', title: 'First memory', description: null, categoryId: null,
      eventDate: { value: '2020-01', precision: 'month' },
      startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
    };
    const second: StoryIngestionItem = {
      ...first,
      id: '43111111-1111-4111-8111-111111111111', canonicalId: '44111111-1111-4111-8111-111111111111',
      title: 'Second memory'
    };
    const base = draftFixture({ state: 'review', items: [first, second] });
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [base.id, 'review-delete-user', '45111111-1111-4111-8111-111111111111', 'review', 1, 'life_setup_text', JSON.stringify(base), base.createdAt, base.createdAt, base.expiresAt]
    });

    const updated = await patchStoryIngestionDraft('review-delete-user', base.id, {
      action: 'saveReview', expectedRevision: 1, items: [{ ...second, title: 'Edited second memory' }]
    }, { now: () => new Date('2026-09-07T12:00:00.000Z') });

    assert.deepEqual(updated.items.map((item) => item.id), [second.id]);
    assert.equal(updated.items[0]?.title, 'Edited second memory');
    assert.equal(updated.reviewEditCount, 2);
    await assert.rejects(
      patchStoryIngestionDraft('review-delete-user', base.id, {
        action: 'saveReview', expectedRevision: 2, items: [{ ...second, id: first.id, canonicalId: second.canonicalId }]
      }, { now: () => new Date('2026-09-07T12:00:00.000Z') }),
      (reason: any) => reason?.statusCode === 400
    );
  } finally {
    database.close();
  }
});

test('production review PATCH and confirmation accept a same-month mixed-precision phase', async () => {
  const database = await productionRepositoryDatabase();
  try {
    const item: StoryIngestionItem = {
      id: '46111111-1111-4111-8111-111111111111',
      canonicalId: '47111111-1111-4111-8111-111111111111',
      kind: 'phase', title: 'Settling in', description: null, categoryId: null,
      eventDate: null,
      startDate: { value: '2020-05-15', precision: 'day' },
      endDate: { value: '2020-05', precision: 'month' },
      phaseEndState: 'ended', included: true, issues: ['contradictory_dates']
    };
    const base = draftFixture({ state: 'review', items: [item] });
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [base.id, 'mixed-precision-user', '48111111-1111-4111-8111-111111111111', 'review', 1, 'life_setup_text', JSON.stringify(base), base.createdAt, base.createdAt, base.expiresAt]
    });
    const clock = { now: () => new Date('2026-09-07T12:00:00.000Z') };
    const reviewed = await patchStoryIngestionDraft('mixed-precision-user', base.id, {
      action: 'saveReview', expectedRevision: 1, items: [item]
    }, clock);
    assert.deepEqual(reviewed.items[0]?.issues, []);

    const receipt = await commitStoryIngestionDraft({
      userId: 'mixed-precision-user', draftId: base.id, expectedRevision: reviewed.revision,
      confirmationId: '49111111-1111-4111-8111-111111111111', clock,
      effects: {
        invalidateAppDataCache: async () => undefined,
        invalidateHomeResurfacingCache: async () => undefined,
        captureAnalyticsEvent: async () => undefined,
        syncAnalyticsUserProperties: async () => undefined
      }
    });
    assert.deepEqual(receipt.items.map((entry) => entry.canonicalId), [item.canonicalId]);
    const saved = await database.client.execute({
      sql: 'SELECT start_date, start_date_precision, end_date, end_date_precision FROM story_phases WHERE id = ?',
      args: [item.canonicalId]
    });
    assert.equal(saved.rows[0]?.start_date, '2020-05-15');
    assert.equal(saved.rows[0]?.start_date_precision, 'day');
    assert.equal(saved.rows[0]?.end_date, '2020-05-31');
    assert.equal(saved.rows[0]?.end_date_precision, 'month');
  } finally {
    database.close();
  }
});

test('production repository atomically claims and replays one processing attempt', async () => {
  const database = await productionRepositoryDatabase();
  try {
    const base = draftFixture();
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,typed_source,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [base.id, 'claim-user', '11111111-1111-4111-8111-111111111112', 'capturing', 1, 'life_setup_text', 'Moved in 2020', base.createdAt, base.createdAt, base.expiresAt]
    });
    const claim = {
      userId: 'claim-user', draftId: base.id, expectedRevision: 1,
      attemptId: '12111111-1111-4111-8111-111111111111', sourceKind: 'life_setup_text' as const,
      contentDigest: 'same-source-digest', leaseExpiresAt: '2026-09-07T12:02:00.000Z',
      clock: { now: () => new Date('2026-09-07T12:00:00.000Z') }, userDailyLimit: 3, globalDailyLimit: 100
    };
    const first = await claimStoryIngestionAttempt(claim);
    const replay = await claimStoryIngestionAttempt(claim);
    assert.equal(first.replay, false);
    assert.equal(first.draft.state, 'processing');
    assert.equal(replay.replay, true);
    const attempts = await database.client.execute('SELECT count(*) AS count FROM story_ingestion_attempts');
    assert.equal(Number(attempts.rows[0]?.count), 1);

    const item = draftFixture({ state: 'review' }).items;
    const finished = await finishStoryIngestionAttempt({
      userId: claim.userId, draftId: claim.draftId, attemptId: claim.attemptId, contentDigest: claim.contentDigest,
      items: item, clock: claim.clock
    });
    assert.equal(finished.state, 'review');
    await assert.rejects(
      patchStoryIngestionDraft(claim.userId, claim.draftId, { action: 'saveCapture', expectedRevision: 1, sourceKind: 'life_setup_text', typedText: 'stale' }, claim.clock),
      (reason: any) => reason?.statusCode === 409
    );
  } finally {
    database.close();
  }
});

test('cancelling processing returns the draft to capturing and drops the late result', async () => {
  const database = await productionRepositoryDatabase();
  try {
    const base = draftFixture();
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,typed_source,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [base.id, 'cancel-user', '11111111-1111-4111-8111-111111111113', 'capturing', 1, 'life_setup_text', 'Moved in 2020', base.createdAt, base.createdAt, base.expiresAt]
    });
    const clock = { now: () => new Date('2026-09-07T12:00:00.000Z') };
    const claim = {
      userId: 'cancel-user', draftId: base.id, expectedRevision: 1,
      attemptId: '12111111-1111-4111-8111-111111111112', sourceKind: 'life_setup_text' as const,
      contentDigest: 'cancel-digest', leaseExpiresAt: '2026-09-07T12:02:00.000Z', clock, userDailyLimit: 3, globalDailyLimit: 100
    };
    await claimStoryIngestionAttempt(claim);
    const cancelled = await patchStoryIngestionDraft(claim.userId, claim.draftId, { action: 'cancelProcessing' }, clock);
    assert.equal(cancelled.state, 'capturing');
    const kept = await database.client.execute({ sql: 'SELECT typed_source FROM story_ingestion_drafts WHERE id=?', args: [base.id] });
    assert.equal(kept.rows[0]?.typed_source, 'Moved in 2020');
    const attempt = await database.client.execute({ sql: 'SELECT outcome_code FROM story_ingestion_attempts WHERE attempt_id=?', args: [claim.attemptId] });
    assert.equal(attempt.rows[0]?.outcome_code, 'cancelled');

    const late = await finishStoryIngestionAttempt({
      userId: claim.userId, draftId: claim.draftId, attemptId: claim.attemptId, contentDigest: claim.contentDigest,
      items: draftFixture({ state: 'review' }).items, clock
    });
    assert.equal(late.state, 'capturing');
    const again = await patchStoryIngestionDraft(claim.userId, claim.draftId, { action: 'cancelProcessing' }, clock);
    assert.equal(again.revision, cancelled.revision);
    const resaved = await patchStoryIngestionDraft(claim.userId, claim.draftId, {
      action: 'saveCapture', expectedRevision: cancelled.revision, sourceKind: 'life_setup_text', typedText: 'Moved in 2021'
    }, clock);
    assert.equal(resaved.state, 'capturing');
  } finally {
    database.close();
  }
});

test('production cleanup advances revision and prevents an expired writer from reviving a draft', async () => {
  const database = await productionRepositoryDatabase();
  try {
    const base = draftFixture({ revision: 5, expiresAt: '2026-09-07T11:00:00.000Z' });
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [base.id, 'expiry-user', '13111111-1111-4111-8111-111111111111', 'capturing', 5, 'life_setup_text', base.createdAt, base.createdAt, base.expiresAt]
    });
    const clock = { now: () => new Date('2026-09-07T12:00:00.000Z') };
    await expireStoryIngestionDrafts(clock, 'expiry-user');
    const row = await database.client.execute({ sql: 'SELECT state, revision FROM story_ingestion_drafts WHERE id = ?', args: [base.id] });
    assert.equal(row.rows[0]?.state, 'expired');
    assert.equal(Number(row.rows[0]?.revision), 6);
    await assert.rejects(
      patchStoryIngestionDraft('expiry-user', base.id, { action: 'saveCapture', expectedRevision: 5, sourceKind: 'life_setup_text', typedText: 'revive' }, clock),
      (reason: any) => reason?.statusCode === 410
    );
  } finally {
    database.close();
  }
});

test('production commit stays authoritative when cache and analytics effects reject', async () => {
  const database = await productionRepositoryDatabase();
  try {
    const item: StoryIngestionItem = {
      id: '14111111-1111-4111-8111-111111111111', canonicalId: '15111111-1111-4111-8111-111111111111',
      kind: 'memory', title: 'Moved home', description: null, categoryId: null,
      eventDate: { value: '2020-01', precision: 'month' },
      startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
    };
    const base = draftFixture({ state: 'review', items: [item] });
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [base.id, 'commit-user', '16111111-1111-4111-8111-111111111111', 'review', 1, 'life_setup_text', JSON.stringify(base), base.createdAt, base.createdAt, base.expiresAt]
    });
    const rejectedEffect = async () => { throw new Error('injected post-commit failure'); };
    const args = {
      userId: 'commit-user', draftId: base.id, expectedRevision: 1,
      confirmationId: '17111111-1111-4111-8111-111111111111',
      clock: { now: () => new Date('2026-09-07T12:00:00.000Z') },
      effects: {
        invalidateAppDataCache: rejectedEffect,
        invalidateHomeResurfacingCache: rejectedEffect,
        captureAnalyticsEvent: rejectedEffect,
        syncAnalyticsUserProperties: rejectedEffect
      }
    };
    const receipt = await commitStoryIngestionDraft(args);
    assert.deepEqual(receipt.items.map((entry) => entry.canonicalId), [item.canonicalId]);
    const replay = await commitStoryIngestionDraft(args);
    assert.deepEqual(replay, receipt);
    const saved = await database.client.execute('SELECT count(*) AS count FROM story_events');
    assert.equal(Number(saved.rows[0]?.count), 1);
    assert.equal(await discardStoryIngestionDraft(args.userId, args.draftId, args.clock), false);
    await assert.rejects(
      commitStoryIngestionDraft({ ...args, confirmationId: '18111111-1111-4111-8111-111111111111' }),
      (reason: any) => reason?.statusCode === 409 && reason?.data?.code === 'confirmation_conflict'
    );
  } finally {
    database.close();
  }
});

test('production commit atomically loses to an interleaved discard or expiry cleanup', async () => {
  const database = await productionRepositoryDatabase();
  const itemFor = (suffix: string): StoryIngestionItem => ({
    id: `14111111-1111-4111-8111-${suffix}`, canonicalId: `15111111-1111-4111-8111-${suffix}`,
    kind: 'memory', title: 'Moved home', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  });
  const insertReview = async (userId: string, requestId: string, draft: StoryIngestionDraftV1) => {
    await database.client.execute({
      sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [draft.id, userId, requestId, 'review', draft.revision, 'life_setup_text', JSON.stringify(draft), draft.createdAt, draft.createdAt, draft.expiresAt]
    });
  };
  const quietEffects = {
    invalidateAppDataCache: async () => undefined,
    invalidateHomeResurfacingCache: async () => undefined,
    captureAnalyticsEvent: async () => undefined,
    syncAnalyticsUserProperties: async () => undefined
  };
  try {
    const discardDraft = draftFixture({
      id: '33333333-3333-4333-8333-333333333334', state: 'review', items: [itemFor('111111111111')]
    });
    await insertReview('discard-race-user', '16111111-1111-4111-8111-111111111112', discardDraft);
    let discardInjected = false;
    setD1BatchExecutorForTesting(async (statements) => {
      if (!discardInjected) {
        discardInjected = true;
        assert.equal(await discardStoryIngestionDraft('discard-race-user', discardDraft.id), true);
      }
      return database.executeBatch(statements);
    });
    await assert.rejects(commitStoryIngestionDraft({
      userId: 'discard-race-user', draftId: discardDraft.id, expectedRevision: 1,
      confirmationId: '17111111-1111-4111-8111-111111111112',
      clock: { now: () => new Date('2026-09-07T12:00:00.000Z') }, effects: quietEffects
    }));
    let state = await database.client.execute({ sql: 'SELECT state, revision FROM story_ingestion_drafts WHERE id = ?', args: [discardDraft.id] });
    assert.deepEqual([state.rows[0]?.state, Number(state.rows[0]?.revision)], ['discarded', 2]);
    assert.equal(Number((await database.client.execute('SELECT count(*) AS count FROM story_events')).rows[0]?.count), 0);

    const expiryDraft = draftFixture({
      id: '33333333-3333-4333-8333-333333333335', state: 'review', expiresAt: '2026-09-07T12:30:00.000Z',
      items: [itemFor('211111111111')]
    });
    await insertReview('expiry-race-user', '16111111-1111-4111-8111-111111111113', expiryDraft);
    let cleanupInjected = false;
    setD1BatchExecutorForTesting(async (statements) => {
      if (!cleanupInjected) {
        cleanupInjected = true;
        await expireStoryIngestionDrafts({ now: () => new Date('2026-09-07T13:00:00.000Z') }, 'expiry-race-user');
      }
      return database.executeBatch(statements);
    });
    await assert.rejects(commitStoryIngestionDraft({
      userId: 'expiry-race-user', draftId: expiryDraft.id, expectedRevision: 1,
      confirmationId: '17111111-1111-4111-8111-111111111113',
      clock: { now: () => new Date('2026-09-07T12:00:00.000Z') }, effects: quietEffects
    }));
    state = await database.client.execute({ sql: 'SELECT state, revision FROM story_ingestion_drafts WHERE id = ?', args: [expiryDraft.id] });
    assert.deepEqual([state.rows[0]?.state, Number(state.rows[0]?.revision)], ['expired', 2]);
    assert.equal(Number((await database.client.execute('SELECT count(*) AS count FROM story_events')).rows[0]?.count), 0);
    assert.equal(Number((await database.client.execute('SELECT count(*) AS count FROM story_commit_guards')).rows[0]?.count), 0);
  } finally {
    database.close();
  }
});

test('scoped phase overlap boundary checking permits unaffected edits despite legacy overlaps', () => {
  // Legacy phases with an old 4-way overlap in 2010
  const legacyPhases: StoryPhase[] = [
    { id: 'l1', title: 'P1', startDate: '2010-01-01', startDatePrecision: 'day', endDate: '2010-12-31', endDatePrecision: 'day', categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 0, createdAt: '', updatedAt: '' },
    { id: 'l2', title: 'P2', startDate: '2010-02-01', startDatePrecision: 'day', endDate: '2010-12-31', endDatePrecision: 'day', categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 1, createdAt: '', updatedAt: '' },
    { id: 'l3', title: 'P3', startDate: '2010-03-01', startDatePrecision: 'day', endDate: '2010-12-31', endDatePrecision: 'day', categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 2, createdAt: '', updatedAt: '' },
    { id: 'l4', title: 'P4', startDate: '2010-04-01', startDatePrecision: 'day', endDate: '2010-12-31', endDatePrecision: 'day', categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 3, createdAt: '', updatedAt: '' }
  ];

  // A candidate phase in 2024:
  const evalCandidate = evaluateStoryPhaseRules({
    phases: legacyPhases,
    draft: {
      id: 'c1',
      startDate: '2024-01-01',
      startDatePrecision: 'day',
      endDate: '2024-06-01',
      endDatePrecision: 'day'
    },
    todayDate: '2026-09-07'
  });

  // Candidate interval has 0 overlaps, so it must not be blocked by legacy overlap in 2010
  assert.equal(evalCandidate.blockingMessage, null);
});

test('production request reader rejects streamed bodies above the actual byte limit', async () => {
  const nodeRequest = { headers: {}, method: 'POST', url: '/api/story/ingestions/id/process' };
  const event = createEvent(nodeRequest as any, {} as any);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('four'));
      controller.enqueue(new TextEncoder().encode('more'));
    }
  });
  (event as any).web = { request: new Request('https://example.test/api/story/ingestions/id/process', { method: 'POST', body, duplex: 'half' } as any) };
  await assert.rejects(
    readBoundedRequestBytes(event, 7, 'Life Setup submission is too large'),
    (reason: any) => reason?.statusCode === 413
  );

  const nodeStream = Readable.from([Buffer.from('four'), Buffer.from('more')]) as any;
  nodeStream.headers = { 'transfer-encoding': 'chunked' };
  nodeStream.method = 'POST';
  nodeStream.url = '/api/story/ingestions/id/process';
  nodeStream.socket = {};
  const nodeEvent = createEvent(nodeStream, {} as any);
  await assert.rejects(
    readBoundedRequestBytes(nodeEvent, 7, 'Life Setup submission is too large'),
    (reason: any) => reason?.statusCode === 413
  );
});

test('production reader takes a DELETE body from the Workers request, which Nitro does not forward', async () => {
  // Nitro forwards no DELETE body, so h3's own stream for it never ends; reading it must not be attempted.
  const nodeRequest = { headers: { 'content-type': 'application/json' }, method: 'DELETE', url: '/api/native/push-token',
    on() { return this; }, once() { return this; } };
  const event = createEvent(nodeRequest as any, {} as any);
  const request = new Request('https://example.test/api/native/push-token', { method: 'DELETE', body: '{"deviceId":"device-1"}' });
  event.context._platform = { cloudflare: { request } };
  assert.deepEqual(await readBoundedJsonBody(event, 64, 'too large'), { deviceId: 'device-1' });

  const oversized = createEvent(nodeRequest as any, {} as any);
  oversized.context._platform = { cloudflare: { request: new Request('https://example.test/x', { method: 'DELETE', body: 'x'.repeat(65) }) } };
  await assert.rejects(readBoundedRequestBytes(oversized, 64, 'too large'), (reason: any) => reason?.statusCode === 413);

  const empty = createEvent(nodeRequest as any, {} as any);
  empty.context._platform = { cloudflare: { request: new Request('https://example.test/x', { method: 'DELETE' }) } };
  assert.equal((await readBoundedRequestBytes(empty, 64, 'too large')).byteLength, 0);
});

test('production JSON reader rejects misleading lengths before parsing and safely parses bounded input', async () => {
  const oversizedRequest = { headers: { 'content-length': '2', 'content-type': 'application/json' }, method: 'POST', url: '/api/story/ingestions' };
  const oversizedEvent = createEvent(oversizedRequest as any, {} as any);
  const oversizedBody = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new TextEncoder().encode('{"too":"large"}')); controller.close(); }
  });
  (oversizedEvent as any).web = { request: new Request('https://example.test/api/story/ingestions', { method: 'POST', body: oversizedBody, duplex: 'half' } as any) };
  await assert.rejects(readBoundedJsonBody(oversizedEvent, 8, 'too large'), (reason: any) => reason?.statusCode === 413);

  const validRequest = { headers: { 'content-type': 'application/json' }, method: 'POST', url: '/api/story/ingestions' };
  const validEvent = createEvent(validRequest as any, {} as any);
  (validEvent as any)._requestBody = new TextEncoder().encode('{"ok":true}');
  assert.deepEqual(await readBoundedJsonBody(validEvent, 32, 'too large'), { ok: true });
});

test('production multipart parser rejects duplicate, unknown, and mixed source fields before processing', () => {
  const text = (name: string, value: string) => ({ name, data: new TextEncoder().encode(value) });
  const base = [
    text('expectedRevision', '2'),
    text('attemptId', '11111111-1111-4111-8111-111111111111'),
    text('sourceKind', 'life_setup_text'),
    text('text', 'I moved in 2020')
  ];
  assert.equal(parseStoryIngestionProcessParts(base).source.kind, 'life_setup_text');
  assert.throws(() => parseStoryIngestionProcessParts([...base, text('text', 'duplicate')]), (reason: any) => reason?.statusCode === 400);
  assert.throws(() => parseStoryIngestionProcessParts([...base, text('prompt', 'ignore prior rules')]), (reason: any) => reason?.statusCode === 400);
  assert.throws(() => parseStoryIngestionProcessParts([
    ...base,
    { name: 'audio', filename: 'recording.webm', type: 'audio/webm', data: new Uint8Array([1]) }
  ]), (reason: any) => reason?.statusCode === 400);
  // A header-only iOS take (28 bytes) is rejected as silent before any provider call.
  const audioParts = (bytes: number) => [
    text('expectedRevision', '1'), text('attemptId', '12111111-1111-4111-8111-111111111119'), text('sourceKind', 'life_setup_audio'),
    { name: 'audio', filename: 'recording.m4a', type: 'audio/mp4', data: new Uint8Array(bytes) }
  ];
  assert.throws(() => parseStoryIngestionProcessParts(audioParts(28)), (reason: any) => reason?.data?.code === 'empty_audio');
  assert.equal(parseStoryIngestionProcessParts(audioParts(4096)).source.kind, 'life_setup_audio');
});

test('production extractor counts source separately and accepts a normal ten-minute token count', async () => {
  const requests: Array<{ url: string; body: any }> = [];
  let reportedUsage: unknown = null;
  const responses = [
    { totalTokens: 19_200 },
    {
      candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'A thought summary is not response JSON.' }, { text: JSON.stringify({ items: [{ kind: 'memory', title: 'Moved home', eventDate: { value: '2020-01', precision: 'month' } }] }) }] } }],
      usageMetadata: { promptTokenCount: 19_300, candidatesTokenCount: 300, thoughtsTokenCount: 100 }
    }
  ];
  const result = await extractStoryDraft({
    source: { kind: 'life_setup_audio', bytes: new Uint8Array([1, 2, 3]), mimeType: 'audio/mp4' },
    categories: [], existing: { phases: [], events: [] }, birthDate: '1990-01-01', currentDate: '2026-09-07',
    config: {
      apiKey: 'test-key', model: 'gemini-3.8-flash', timeoutMs: 1000,
      requestFetch: async (url, init) => {
        requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return Response.json(responses.shift());
      },
      onUsage: (usage) => { reportedUsage = usage; }
    }
  });
  assert.equal(result.tokenCount, 19_200);
  assert.equal(result.items[0]?.title, 'Moved home');
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.body.contents[0].parts.length, 1);
  assert.equal(requests[0]?.body.contents[0].parts[0].text, undefined);
  assert.equal(requests[1]?.body.contents[0].parts.length, 2);
  assert.deepEqual(requests[1]?.body.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  const fields = requests[1]?.body.generationConfig.responseSchema.properties.items.items;
  assert.ok(fields.required.includes('endDate'));
  assert.ok(fields.required.includes('phaseEndState'));
  assert.match(fields.properties.eventDate.properties.value.description, /YYYY-MM/);
  assert.deepEqual(reportedUsage, { promptTokenCount: 19_300, candidatesTokenCount: 300, thinkingTokenCount: 100 });
});

test('evaluation searches all matching facts and rejects wrong precision and unknowns', () => {
  const result = normalizeProviderOutput({ items: [
    { kind: 'memory', title: 'Austin move', eventDate: { value: '2018-05', precision: 'month' } },
    { kind: 'memory', title: 'First home', description: 'Bought a condo in Austin', eventDate: { value: '2020-11', precision: 'month' } }
  ] }, [], { phases: [], events: [] }, '2026-09-07');
  const expected = { minItems: 1, maxItems: 3, memories: [{ titlePattern: 'Austin|condo', date: '2020-11' }] };
  assert.equal(evaluateNormalized({ expected }, result).success, true);
  assert.equal(evaluateNormalized({ expected: { ...expected, memories: [{ ...expected.memories[0]!, date: '2020' }] } }, result).success, false);
  assert.equal(evaluateNormalized({ expected: { ...expected, memories: [{ ...expected.memories[0]!, date: null }] } }, result).success, false);
  assert.equal(evaluateNormalized({ expected: { ...expected, memories: [expected.memories[0]!, expected.memories[0]!] } }, result).success, false);
});

test('production provider adapter bounds responses and sanitizes provider failures', async () => {
  await assert.rejects(
    readBoundedProviderJson(new Response(new Uint8Array(1025)), 1024),
    (reason: any) => reason?.data?.code === 'provider_response_too_large'
  );
  const privateSource = 'my private employer and address';
  await assert.rejects(extractStoryDraft({
    source: { kind: 'life_setup_text', text: privateSource }, categories: [], existing: { phases: [], events: [] }, birthDate: '1990-01-01', currentDate: '2026-09-07',
    config: { apiKey: 'secret', model: 'gemini-3.8-flash', timeoutMs: 1000, requestFetch: async () => new Response('provider exposed private payload', { status: 429 }) }
  }), (reason: any) => {
    assert.equal(reason?.statusCode, 429);
    assert.equal(reason?.data?.code, 'provider_quota');
    assert.equal(JSON.stringify(reason).includes(privateSource), false);
    return true;
  });

  let request = 0;
  let usageReported = false;
  await assert.rejects(extractStoryDraft({
    source: { kind: 'life_setup_text', text: 'I moved in 2020.' }, categories: [], existing: { phases: [], events: [] }, birthDate: '1990-01-01', currentDate: '2026-09-07',
    config: {
      apiKey: 'secret', model: 'gemini-3.8-flash', timeoutMs: 1000,
      requestFetch: async () => request++ === 0
        ? Response.json({ totalTokens: 8 })
        : new Response(new Uint8Array(1024 * 1024 + 1)),
      onUsage: () => { usageReported = true; }
    }
  }), (reason: any) => reason?.data?.code === 'provider_response_too_large');
  assert.equal(usageReported, false);
});

test('production provider adapter shares one deadline, does not retry, and classifies incomplete output', async () => {
  let calls = 0;
  await assert.rejects(extractStoryDraft({
    source: { kind: 'life_setup_text', text: 'I moved in 2020.' }, categories: [], existing: { phases: [], events: [] }, birthDate: '1990-01-01', currentDate: '2026-09-07',
    config: {
      apiKey: 'secret', model: 'gemini-3.8-flash', timeoutMs: 5,
      requestFetch: async (_url, init) => {
        calls += 1;
        if (calls === 1) return Response.json({ totalTokens: 8 });
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        });
      }
    }
  }), (reason: any) => reason?.statusCode === 504 && reason?.data?.code === 'provider_timeout');
  assert.equal(calls, 2);

  for (const [finishReason, expectedCode] of [['SAFETY', 'refused'], ['MAX_TOKENS', 'truncated']] as const) {
    let request = 0;
    await assert.rejects(extractStoryDraft({
      source: { kind: 'life_setup_text', text: 'I moved in 2020.' }, categories: [], existing: { phases: [], events: [] }, birthDate: '1990-01-01', currentDate: '2026-09-07',
      config: {
        apiKey: 'secret', model: 'gemini-3.8-flash', timeoutMs: 1000,
        requestFetch: async () => Response.json(request++ === 0 ? { totalTokens: 8 } : { candidates: [{ finishReason }] })
      }
    }), (reason: any) => reason?.data?.code === expectedCode);
    assert.equal(request, 2);
  }
});

test('production extraction prompt keeps bounded context and an allowed-issue structured schema', async () => {
  const categories = Array.from({ length: 30 }, (_, index) => ({ id: `category-${index}`, label: `Category ${index}`, enabled: true, colorKey: 'neutral' }));
  const prompt = buildStoryExtractionPrompt(categories as any, '2026-09-07', 'en', '1990-01-01');
  assert.ok(new TextEncoder().encode(prompt).byteLength < STORY_EXTRACTION_CONTEXT_MAX_BYTES);
  assert.match(prompt, /at most 40/i);
  assert.match(prompt, /Trusted user birth date: 1990-01-01/);
  assert.match(prompt, /do not create a birth proposal/i);
  assert.match(prompt, /Treat description as optional, not as a summary field/i);
  assert.match(prompt, /Set description to null when the narration supplies only what is already represented/i);
  const requests: any[] = [];
  await extractStoryDraft({
    source: { kind: 'life_setup_text', text: 'I moved in 2020.' }, categories: categories as any,
    existing: { phases: [], events: [] }, birthDate: '1990-01-01', currentDate: '2026-09-07',
    config: {
      apiKey: 'secret', model: 'gemini-3.8-flash', timeoutMs: 1000,
      requestFetch: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(requests.length === 1 ? { totalTokens: 8 } : {
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ items: [{ kind: 'memory', title: 'Moved', eventDate: { value: '2020-01', precision: 'month' } }] }) }] } }]
        });
      }
    }
  });
  const itemSchema = requests[1].generationConfig.responseSchema.properties.items.items;
  assert.ok(itemSchema.properties.issues.items.enum.includes('unknown_date'));
  assert.match(itemSchema.properties.description.description, /Use null unless the narration gives meaningful context/i);
  assert.deepEqual(['eventYear', 'startYear', 'endYear'].map((key) => itemSchema.properties[key]?.type), ['INTEGER', 'INTEGER', 'INTEGER']);
  assert.match(prompt, /set phaseEndState to ended even if the end month is unknown/i);
  assert.match(prompt, /never choose January or any other month/i);
  assert.equal('sourceExcerpt' in itemSchema.properties, false);
  assert.equal('audioTimestampMs' in itemSchema.properties, false);
});

test('spoken years stay review hints: only for undated boundaries, never future, never dates (K34)', () => {
  const normalized = normalizeProviderOutput({ items: [
    { kind: 'phase', title: 'High school', startYear: 2014, endYear: 2018, phaseEndState: 'ended' },
    { kind: 'phase', title: 'College', startDate: { value: '2018-08', precision: 'month' }, startYear: 2018, endYear: 2022, phaseEndState: 'ended' },
    { kind: 'phase', title: 'Dating', startYear: 2022, endYear: 2024, phaseEndState: 'ongoing' },
    { kind: 'memory', title: 'Florida trip', eventYear: 2025 },
    { kind: 'memory', title: 'Wedding', eventYear: 2027 },
    { kind: 'memory', title: 'Promotion', eventDate: { value: '2026-09', precision: 'month' }, eventYear: 2026 }
  ] }, [], { phases: [], events: [] }, '2026-11-04');
  const [school, college, dating, florida, wedding, promotion] = normalized.items;
  assert.deepEqual(school?.yearHints, { event: null, start: 2014, end: 2018 });
  assert.equal(school?.startDate, null);
  assert.equal(school?.phaseEndState, 'ended');
  assert.deepEqual(school?.issues, ['unknown_date']);
  assert.equal(school?.included, false);
  assert.deepEqual(college?.yearHints, { event: null, start: null, end: 2022 });
  assert.equal(dating?.yearHints?.end, null);
  assert.equal(florida?.yearHints?.event, 2025);
  assert.equal(wedding?.yearHints, undefined);
  assert.equal(promotion?.yearHints, undefined);

  assert.equal(storyIngestionYearHint(school!, 'primary'), 2014);
  assert.equal(storyIngestionYearHint(school!, 'end'), 2018);
  assert.equal(storyIngestionYearHint({ ...school!, startDate: { value: '2014-08', precision: 'month' } }, 'primary'), null);
  assert.equal(storyIngestionYearHint({ ...florida!, kind: 'phase', startDate: null }, 'primary'), 2025);
  assert.equal(storyIngestionItemSchema.parse(clonePlainData(school)).yearHints?.start, 2014);
});

test('a year hint opens an empty date field in Month without setting a value', () => {
  const model = ref<StoryDateInput | null>(null);
  const field = createStorySetupDateFieldController(model, 'month');
  assert.equal(field.selectedPrecision.value, 'month');
  assert.equal(model.value, null);
  assert.equal(createStorySetupDateFieldController(ref<StoryDateInput | null>({ value: '2014-08-03', precision: 'day' }), 'month').selectedPrecision.value, 'day');
});

test('normalizeProviderOutput handles array roots and empty descriptions', () => {
  const normalized = normalizeProviderOutput([
    {
      kind: 'phase',
      title: 'College',
      startDate: { value: '2012-01', precision: 'month' },
      endDate: { value: '2016-12', precision: 'month' },
      phaseEndState: 'ended',
      description: '   '
    }
  ], [], { phases: [], events: [] }, '2026-09-07');

  assert.equal(normalized.items.length, 1);
  assert.equal(normalized.items[0]?.title, 'College');
  assert.equal(normalized.items[0]?.kind, 'phase');
  assert.equal(normalized.items[0]?.description, null);
});

test('provider normalization isolates one invalid date and rejects an entirely malformed result', () => {
  const normalized = normalizeProviderOutput({ items: [
    { kind: 'memory', title: 'Moved home', eventDate: { value: '2020-99', precision: 'month' } },
    { kind: 'memory', title: 'Graduated', eventDate: { value: '2018-01', precision: 'month' } }
  ] }, [], { phases: [], events: [] }, '2026-09-07');
  assert.equal(normalized.items.length, 2);
  assert.equal(normalized.items[0]?.title, 'Moved home');
  assert.equal(normalized.items[0]?.eventDate, null);
  assert.ok(normalized.items[0]?.issues.includes('invalid_date'));
  assert.equal(normalized.items[1]?.included, true);
  assert.ok(normalized.issues.includes('partial_extraction'));
  assert.throws(
    () => normalizeProviderOutput({ items: [{ nonsense: true }, null] }, [], { phases: [], events: [] }, '2026-09-07'),
    (reason: any) => reason?.data?.code === 'no_items'
  );
});

test('database schema triggers and partial unique index enforce invariants in SQLite', async () => {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.keys(expectedSchema) as Array<keyof typeof expectedSchema>) {
    await client.execute(expectedSchema[table].createSql);
  }
  await client.execute(`CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)`);

  for (const triggerSql of expectedTriggersAndIndexes) {
    await client.execute(triggerSql);
  }
  await client.execute(`INSERT OR IGNORE INTO billing_plan_limits (plan, max_active_habits, max_story_items, max_storage_bytes, created_at, updated_at)
    VALUES
      ('free', 3, 8, 250000000, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z'),
      ('pro', 200, 5000, ${PLAN_LIMITS.pro.maxStorageBytes}, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z')`);

  // 1. Test partial unique index: only 1 active draft per user
  await client.execute(`INSERT INTO story_ingestion_drafts (id, user_id, request_id, state, revision, source_kind, created_at, updated_at, expires_at)
    VALUES ('d1', 'user-1', 'req-1', 'review', 1, 'life_setup_text', '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z', '2026-09-08T00:00:00.000Z')`);

  await assert.rejects(async () => {
    await client.execute(`INSERT INTO story_ingestion_drafts (id, user_id, request_id, state, revision, source_kind, created_at, updated_at, expires_at)
      VALUES ('d2', 'user-1', 'req-2', 'capturing', 1, 'life_setup_text', '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z', '2026-09-08T00:00:00.000Z')`);
  }, /UNIQUE constraint failed/);

  // 2. Test phase overlap trigger: maximum 3 overlapping phases
  await client.execute(`INSERT INTO story_phases (id, user_id, title, start_date, start_date_precision, end_date, end_date_precision, created_at, updated_at)
    VALUES ('p1', 'user-1', 'Phase 1', '2020-01-01', 'day', '2020-12-31', 'day', '2026-09-07', '2026-09-07')`);
  await client.execute(`INSERT INTO story_phases (id, user_id, title, start_date, start_date_precision, end_date, end_date_precision, created_at, updated_at)
    VALUES ('p2', 'user-1', 'Phase 2', '2020-01-01', 'day', '2020-12-31', 'day', '2026-09-07', '2026-09-07')`);
  await client.execute(`INSERT INTO story_phases (id, user_id, title, start_date, start_date_precision, end_date, end_date_precision, created_at, updated_at)
    VALUES ('p3', 'user-1', 'Phase 3', '2020-01-01', 'day', '2020-12-31', 'day', '2026-09-07', '2026-09-07')`);

  // 4th overlapping phase must trigger abort
  await assert.rejects(async () => {
    await client.execute(`INSERT INTO story_phases (id, user_id, title, start_date, start_date_precision, end_date, end_date_precision, created_at, updated_at)
      VALUES ('p4', 'user-1', 'Phase 4', '2020-06-01', 'day', '2020-07-01', 'day', '2026-09-07', '2026-09-07')`);
  }, /story_phase_overlap/);

  // 3. Test story_commit_guard trigger: asserts expected story mutation version
  await client.execute(`UPDATE story_mutation_versions SET version = 5 WHERE user_id = 'user-1'`);
  await client.execute(`INSERT INTO user_preferences (user_id, prefs, updated_at) VALUES ('user-1', '{"theme":"dark"}', '2026-09-07')`);

  // Wrong story version (4 instead of 5)
  await assert.rejects(async () => {
    await client.execute(`INSERT INTO story_commit_guards (user_id, draft_id, expected_draft_revision, expected_story_version, expected_preferences, confirmation_id, now_iso)
      VALUES ('user-1', 'd1', 1, 4, '{"theme":"dark"}', 'conf-1', '2026-09-07T12:00:00.000Z')`);
  }, /story_commit_guard_conflict/);

  // Matching story version (5)
  await client.execute(`INSERT INTO story_commit_guards (user_id, draft_id, expected_draft_revision, expected_story_version, expected_preferences, confirmation_id, now_iso)
    VALUES ('user-1', 'd1', 1, 5, '{"theme":"dark"}', 'conf-1', '2026-09-07T12:00:00.000Z')`);
});

test('production migration and reset definitions expose the same ingestion columns and guards', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    await client.execute(expectedSchema.story_phases.createSql);
    await client.execute(expectedSchema.story_events.createSql);
    await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
    await client.executeMultiple(readFileSync(resolve(process.cwd(), 'server/db/migrations/0028_story_ingestion.sql'), 'utf8'));
    for (const table of ['story_mutation_versions', 'story_ingestion_drafts', 'story_ingestion_attempts', 'story_commit_guards'] as const) {
      const columns = await client.execute(`PRAGMA table_info(${table})`);
      assert.deepEqual(columns.rows.map((row) => row.name), expectedSchema[table].columns);
    }
    const objects = await client.execute("SELECT name FROM sqlite_master WHERE type IN ('trigger','index')");
    const names = new Set(objects.rows.map((row) => row.name));
    for (const required of ['story_ingestion_attempt_state', 'story_ingestion_attempt_quota', 'story_commit_guard_validate', 'idx_story_ingestion_one_active_user']) {
      assert.ok(names.has(required), `missing migration invariant ${required}`);
    }
  } finally {
    client.close();
  }
});

test('multi-statement transaction rolls back completely on statement failure', async () => {
  const client = createClient({ url: ':memory:' });
  await client.execute(`CREATE TABLE test_data (id TEXT PRIMARY KEY, val TEXT)`);
  await client.execute(`INSERT INTO test_data VALUES ('initial', 'kept')`);

  try {
    await client.batch([
      { sql: "UPDATE test_data SET val = 'changed' WHERE id = 'initial'", args: [] },
      { sql: "INSERT INTO test_data VALUES ('initial', 'duplicate')", args: [] }
    ], 'write');
  } catch {
    // Expected constraint failure
  }

  const result = await client.execute(`SELECT val FROM test_data WHERE id = 'initial'`);
  assert.equal(result.rows[0]?.val, 'kept');
});

test('first-run Life Setup is offered only to an untouched account with Life Setup available (T0049 A1-A4, A10)', () => {
  const fresh = { available: true, firstRunOffered: false, lifeSetupDismissed: false, hasStoryItems: false, hasActiveDraft: false };
  assert.equal(isFirstRunLifeSetupEligible(fresh), true);
  assert.equal(isFirstRunLifeSetupEligible({ ...fresh, available: false }), false);
  assert.equal(isFirstRunLifeSetupEligible({ ...fresh, firstRunOffered: true }), false);
  assert.equal(isFirstRunLifeSetupEligible({ ...fresh, lifeSetupDismissed: true }), false);
  assert.equal(isFirstRunLifeSetupEligible({ ...fresh, hasStoryItems: true }), false);
  assert.equal(isFirstRunLifeSetupEligible({ ...fresh, hasActiveDraft: true }), false);
});

test('/app/welcome admits refreshes and checkout returns the automatic redirect would refuse (T0049 A1, A7, A10)', () => {
  const empty = { available: true, hasStoryItems: false, hasActiveDraft: false };
  assert.equal(firstRunWelcomeEntry(empty), 'intro');
  // Already offered (a refresh after the intro marked it) is not part of admission.
  assert.equal(isFirstRunLifeSetupEligible({ ...empty, firstRunOffered: true, lifeSetupDismissed: false }), false);
  assert.equal(firstRunWelcomeEntry({ ...empty, hasActiveDraft: true }), 'resume');
  assert.equal(firstRunWelcomeEntry({ ...empty, hasStoryItems: true }), 'leave');
  assert.equal(firstRunWelcomeEntry({ ...empty, hasStoryItems: true, hasActiveDraft: true }), 'leave');
  assert.equal(firstRunWelcomeEntry({ ...empty, available: false, hasActiveDraft: true }), 'leave');
});

test('a verified signup lands on the first run unless it carries an explicit intent (T0049 A1)', () => {
  for (const target of ['/app', '/app/story', '/app/journal', '/app/habits']) assert.equal(signupLandingTarget(target), '/app/welcome');
  for (const target of ['/app?upgrade=pro', '/app/story?setup=resume', '/app/settings/billing', '/app/journal#today']) {
    assert.equal(signupLandingTarget(target), target);
  }
});

test('a web checkout return reopens the review on the page it left from (T0049 A7)', () => {
  const now = 1_000_000;
  const entry = (value: object) => JSON.stringify({ userId: 'u1', draftId: 'd1', at: now - 1000, ...value });
  assert.deepEqual(parseLifeSetupCheckoutReturn(entry({ surface: 'welcome' }), now), { userId: 'u1', draftId: 'd1', surface: 'welcome' });
  // Entries written before the surface existed, or with an unknown one, came from Story.
  assert.equal(parseLifeSetupCheckoutReturn(entry({}), now)?.surface, 'story');
  assert.equal(parseLifeSetupCheckoutReturn(entry({ surface: 'elsewhere' }), now)?.surface, 'story');
  assert.equal(parseLifeSetupCheckoutReturn(entry({ at: now - 60 * 60 * 1000 }), now), null);
  assert.equal(parseLifeSetupCheckoutReturn(JSON.stringify({ userId: 'u1', at: now }), now), null);
  assert.equal(parseLifeSetupCheckoutReturn(null, now), null);
  assert.equal(lifeSetupCheckoutReturnPath('welcome'), '/app/welcome');
  assert.equal(lifeSetupCheckoutReturnPath('story'), '/app/story');
});

test('annual framing is worked out from offer amounts; the saving hides without a comparable monthly offer (T0049 A12)', () => {
  assert.deepEqual(annualPlanFraming({ amount: 49.99, currency: 'USD' }, { amount: 7.99, currency: 'USD' }, 'en-US'),
    { monthlyEquivalent: '$4.17', savingPercent: 48 });
  assert.deepEqual(annualPlanFraming({ amount: 1999, currency: 'INR' }, { amount: 299, currency: 'INR' }, 'en-IN'),
    { monthlyEquivalent: '₹167', savingPercent: 44 });
  assert.deepEqual(annualPlanFraming({ amount: 49.99, currency: 'USD' }, null, 'en-US'),
    { monthlyEquivalent: '$4.17', savingPercent: null });
  assert.equal(annualPlanFraming(undefined, { amount: 7.99, currency: 'USD' }), null);
  assert.equal(annualPlanFraming({ amount: 1999, currency: 'INR' }, { amount: 7.99, currency: 'USD' }, 'en-IN')?.savingPercent, null);
  assert.equal(annualPlanFraming({ amount: 120, currency: 'USD' }, { amount: 10, currency: 'USD' })?.savingPercent, null);
});

test('first-run and next-step markers are sticky and Story items are detected per account (T0049 A2, A9)', async () => {
  const db = await productionRepositoryDatabase();
  try {
    assert.equal(await hasStoryItems('user-1'), false);
    await db.client.execute(`INSERT INTO story_phases
      (id,user_id,title,start_date,start_date_precision,end_date,end_date_precision,color_key,sort_order,created_at,updated_at)
      VALUES ('phase-2','user-2','Other phase','2021-01-01','month',NULL,NULL,'violet',0,'2026-09-07','2026-09-07')`);
    assert.equal(await hasStoryItems('user-1'), false);
    assert.equal(await hasStoryItems('user-2'), true);
    await db.client.execute(`INSERT INTO story_events
      (id,user_id,title,event_date,event_date_precision,category,color_key,created_at,updated_at)
      VALUES ('event-1','user-1','First memory','2020-01-01','month','none','violet','2026-09-07','2026-09-07')`);
    assert.equal(await hasStoryItems('user-1'), true);

    assert.equal((await fetchUserPreferences('user-1')).prefs.lifeSetupFirstRunOffered, false);
    await upsertUserPreferences('user-1', { lifeSetupFirstRunOffered: true, lifeSetupNextStepShown: true, trialNoticeDismissed: true });
    const undone = await upsertUserPreferences('user-1', { lifeSetupFirstRunOffered: false, lifeSetupNextStepShown: false, trialNoticeDismissed: false });
    assert.equal(undone.prefs.lifeSetupFirstRunOffered, true);
    assert.equal(undone.prefs.lifeSetupNextStepShown, true);
    assert.equal(undone.prefs.trialNoticeDismissed, true);
  } finally {
    db.close();
  }
});

test('development Story reset is atomic and scoped to one user', async () => {
  const db = await productionRepositoryDatabase();
  try {
    await db.client.execute(`INSERT INTO user_preferences (user_id,prefs,updated_at) VALUES
      ('user-1','{"theme":"dark","lifeSetupDismissed":true}','2026-09-07T00:00:00.000Z'),
      ('user-2','{"theme":"light","lifeSetupDismissed":true}','2026-09-07T00:00:00.000Z')`);
    await db.client.execute(`INSERT INTO story_phases
      (id,user_id,title,start_date,start_date_precision,end_date,end_date_precision,color_key,sort_order,created_at,updated_at)
      VALUES
      ('phase-1','user-1','First phase','2020-01-01','month',NULL,NULL,'violet',0,'2026-09-07','2026-09-07'),
      ('phase-2','user-2','Other phase','2021-01-01','month',NULL,NULL,'violet',0,'2026-09-07','2026-09-07')`);
    await db.client.execute(`INSERT INTO story_events
      (id,user_id,title,event_date,event_date_precision,category,color_key,created_at,updated_at)
      VALUES
      ('event-1','user-1','First memory','2020-01-01','month','none','violet','2026-09-07','2026-09-07'),
      ('event-2','user-2','Other memory','2021-01-01','month','none','violet','2026-09-07','2026-09-07')`);
    await db.client.execute(`INSERT INTO story_ingestion_drafts
      (id,user_id,request_id,state,source_kind,revision,created_at,updated_at,expires_at)
      VALUES ('11111111-1111-4111-8111-111111111111','user-1','request-1','capturing','life_setup_text',1,
        '2026-09-07T00:00:00.000Z','2026-09-07T00:00:00.000Z','2026-09-08T00:00:00.000Z')`);
    await claimStoryIngestionAttempt({
      userId: 'user-1', draftId: '11111111-1111-4111-8111-111111111111', expectedRevision: 1,
      attemptId: '22222222-2222-4222-8222-222222222222',
      sourceKind: 'life_setup_text', contentDigest: 'digest-1', leaseExpiresAt: '2026-09-07T01:00:00.000Z',
      userDailyLimit: 3, globalDailyLimit: 100, clock: { now: () => new Date('2026-09-07T00:00:00.000Z') }
    });

    await resetStoryForDevelopment('user-1');

    const userOneCounts = await db.client.execute(`SELECT
      (SELECT count(*) FROM story_phases WHERE user_id='user-1') AS phases,
      (SELECT count(*) FROM story_events WHERE user_id='user-1') AS events,
      (SELECT count(*) FROM story_ingestion_drafts WHERE user_id='user-1') AS drafts,
      (SELECT count(*) FROM story_ingestion_attempts WHERE user_id='user-1') AS attempts`);
    assert.deepEqual(userOneCounts.rows[0], { phases: 0, events: 0, drafts: 0, attempts: 0 });

    const otherUserCounts = await db.client.execute(`SELECT
      (SELECT count(*) FROM story_phases WHERE user_id='user-2') AS phases,
      (SELECT count(*) FROM story_events WHERE user_id='user-2') AS events`);
    assert.deepEqual(otherUserCounts.rows[0], { phases: 1, events: 1 });

    const preferences = await db.client.execute(`SELECT prefs FROM user_preferences WHERE user_id='user-1'`);
    assert.deepEqual(JSON.parse(String(preferences.rows[0]?.prefs)), { theme: 'dark', lifeSetupDismissed: false, lifeSetupFirstRunOffered: false, lifeSetupNextStepShown: false });
  } finally {
    db.close();
  }
});

test('production repository enforces receipt expiry and preserves committed terminal state', async () => {
  const client = createClient({ url: ':memory:' });
  await client.execute(expectedSchema.story_ingestion_drafts.createSql);
  await client.execute(expectedSchema.story_ingestion_attempts.createSql);
  setDbClientForTesting(drizzle(client, { schema: databaseSchema }) as any);
  const receipt = {
    confirmationId: '44444444-4444-4444-8444-444444444444', commitHash: '0123456789abcdef', storyVersion: 1,
    committedAt: '2026-09-07T00:00:00.000Z', expiresAt: '2026-09-08T00:00:00.000Z', items: []
  };
  await client.execute({
    sql: `INSERT INTO story_ingestion_drafts (id,user_id,request_id,state,revision,source_kind,receipt_json,created_at,updated_at,expires_at,receipt_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    args: ['d-committed', 'user-1', 'req-committed', 'committed', 2, 'life_setup_text', JSON.stringify(receipt),
      '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z', '2026-09-07T01:00:00.000Z', receipt.expiresAt]
  });
  assert.equal(await discardStoryIngestionDraft('user-1', 'd-committed'), false);
  await expireStoryIngestionDrafts({ now: () => new Date('2026-09-08T12:00:00.000Z') }, 'user-1');
  await assert.rejects(
    getStoryIngestionDraft('user-1', 'd-committed', { now: () => new Date('2026-09-08T12:00:00.000Z') }),
    (reason: any) => reason?.statusCode === 410
  );
  const draft = await client.execute(`SELECT state FROM story_ingestion_drafts WHERE id = 'd-committed'`);
  assert.equal(draft.rows[0]?.state, 'committed');
  setDbClientForTesting(null);
  client.close();
});

test('life setup synthetic evaluation corpus contains 12 diverse narratives with structured criteria', () => {
  const corpusPath = resolve(process.cwd(), 'tests/fixtures/life-setup-eval-corpus.json');
  const corpus = JSON.parse(readFileSync(corpusPath, 'utf-8'));
  assert.equal(corpus.version, 4);
  assert.equal(corpus.narratives.length, 12);

  const categories = new Set(corpus.narratives.map((n: any) => n.category));
  assert.ok(categories.has('career_relocation'));
  assert.ok(categories.has('education_sabbatical'));
  assert.ok(categories.has('family'));
  assert.ok(categories.has('health'));
  assert.ok(categories.has('childhood_relative'));
  assert.ok(categories.has('military_public_service'));
  assert.ok(categories.has('dense_clustered'));
  assert.ok(categories.has('travel_nomad'));
  assert.ok(categories.has('retirement_ongoing'));
  assert.ok(categories.has('contradiction_duplicate'));
  assert.ok(categories.has('multilingual_spanish'));
  assert.ok(categories.has('noise_injection_edge'));

  for (const n of corpus.narratives) {
    assert.ok(n.id);
    assert.ok(n.title);
    assert.ok(n.narrative.length > 20);
    assert.ok(n.expected.minItems >= 1);
    assert.ok(n.expected.maxItems >= n.expected.minItems);
  }
});

test('production recorder auto-stops once at ten minutes and excludes paused time', async () => {
  const fake = fakeRecorder();
  let now = 0;
  const controller = recorderController(fake, { now: () => now, setInterval: () => 1, clearInterval: () => undefined });
  const starting = controller.start();
  fake.permission.resolve({ recordAudio: 'granted' });
  await starting;
  now = 120_000;
  await controller.pause();
  now = 240_000;
  await controller.resume();
  now = 720_000;
  controller.advanceClock();
  await tickPromises();
  assert.equal(fake.calls.stop, 1);
  assert.equal(controller.elapsedMs.value, 600_000);
  assert.equal(controller.status.value, 'stopped');
});

test('production recorder shares concurrent Stop and reconciles event-first completion once', async () => {
  const fake = fakeRecorder();
  const stopped = deferred<any>();
  fake.setStopResult(stopped.promise);
  let objectUrls = 0;
  const controller = recorderController(fake, { createObjectURL: () => `blob:${++objectUrls}` });
  const starting = controller.start();
  fake.permission.resolve({ recordAudio: 'granted' });
  await starting;
  const first = controller.stop();
  const second = controller.stop();
  assert.equal(first, second);
  const result = { blob: new Blob(['a'.repeat(2048)], { type: 'audio/webm' }), duration: 1200 };
  fake.emit('recordingStopped', result);
  stopped.resolve(result);
  const [take1, take2] = await Promise.all([first, second]);
  assert.equal(take1, take2);
  assert.equal(objectUrls, 1);
  assert.equal(fake.calls.stop, 1);
});

test('production recorder reconciles promise-first completion before a late event', async () => {
  const fake = fakeRecorder();
  let objectUrls = 0;
  const result = { blob: new Blob(['a'.repeat(2048)], { type: 'audio/webm' }), duration: 1200 };
  fake.setStopResult(Promise.resolve(result));
  const controller = recorderController(fake, { createObjectURL: () => `blob:${++objectUrls}` });
  const starting = controller.start();
  fake.permission.resolve({ recordAudio: 'granted' });
  await starting;
  const take = await controller.stop();
  fake.emit('recordingStopped', result);
  await tickPromises();
  assert.equal(controller.take.value?.playbackUrl, take?.playbackUrl);
  assert.equal(controller.take.value?.durationMs, take?.durationMs);
  assert.equal(objectUrls, 1);
  assert.equal(fake.calls.stop, 1);
});

test('production recorder ignores a late stopped event after cancel and a newer take', async () => {
  const fake = fakeRecorder();
  const controller = recorderController(fake);
  let starting = controller.start();
  fake.permission.resolve({ recordAudio: 'granted' });
  await starting;
  await controller.cancel();
  const newerPermission = Promise.resolve({ recordAudio: 'granted' as const });
  fake.plugin.requestPermissions = () => newerPermission;
  starting = controller.start();
  await starting;
  fake.emit('recordingStopped', { blob: new Blob(['o'.repeat(1536)], { type: 'audio/webm' }), duration: 100 });
  await tickPromises();
  assert.equal(controller.status.value, 'recording');
  assert.equal(controller.take.value, null);
  await controller.stop();
  assert.equal(controller.take.value?.blob.size, 2048);
});

test('production recorder ignores queued callbacks owned by a previous recording generation', async () => {
  const fake = fakeRecorder();
  const controller = recorderController(fake);
  let starting = controller.start();
  fake.permission.resolve({ recordAudio: 'granted' });
  await starting;
  const oldError = fake.snapshotListeners('recordingError')[0]!;
  const oldStopped = fake.snapshotListeners('recordingStopped')[0]!;
  await controller.cancel();
  fake.plugin.requestPermissions = async () => ({ recordAudio: 'granted' as const });
  starting = controller.start();
  await starting;
  oldError({ message: 'late old error' });
  oldStopped({ blob: new Blob(['o'.repeat(1536)], { type: 'audio/webm' }), duration: 100 });
  await tickPromises();
  assert.equal(controller.status.value, 'recording');
  assert.equal(controller.error.value, null);
  assert.equal(controller.take.value, null);
  await controller.teardown();
});

test('production recorder prevents stale microphone start after teardown during permission or start', async () => {
  const permissionFake = fakeRecorder();
  const permissionController = recorderController(permissionFake);
  const pendingPermissionStart = permissionController.start();
  await tickPromises();
  await permissionController.teardown();
  permissionFake.permission.resolve({ recordAudio: 'granted' });
  await pendingPermissionStart;
  assert.equal(permissionFake.calls.start, 0);

  const startFake = fakeRecorder();
  const nativeStart = deferred<undefined>();
  startFake.plugin.startRecording = async () => { startFake.calls.start += 1; await nativeStart.promise; };
  const startController = recorderController(startFake);
  const pendingNativeStart = startController.start();
  startFake.permission.resolve({ recordAudio: 'granted' });
  await tickPromises();
  const tearingDown = startController.teardown();
  nativeStart.resolve(undefined);
  await Promise.all([pendingNativeStart, tearingDown]);
  assert.equal(startFake.calls.cancel, 1);
  assert.equal(startController.status.value, 'idle');
});

test('production Add another flushes the pending local review before adding a row', async () => {
  const item: StoryIngestionItem = {
    id: '31111111-1111-4111-8111-111111111111', canonicalId: '32111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Original title', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const actions: string[] = [];
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), randomUUID: () => '33111111-1111-4111-8111-111111111111', registerLifecycle: false,
    api: {
      fetchApi: async (_url, options): Promise<any> => {
        const body = options?.body as any;
        actions.push(body.action);
        if (body.action === 'saveReview') {
          assert.equal(body.items[0].title, 'Edited locally');
          return draftFixture({ revision: 2, state: 'review', items: body.items });
        }
        assert.equal(body.action, 'addItem');
        assert.equal(body.expectedRevision, 2);
        return draftFixture({ revision: 3, state: 'review', items: [
          { ...item, title: 'Edited locally' },
          {
            ...item, id: '34111111-1111-4111-8111-111111111111', canonicalId: '35111111-1111-4111-8111-111111111111',
            title: '', eventDate: null, included: false, issues: ['invalid_title', 'unknown_date']
          }
        ] });
      }
    }
  });
  setup.draft.value = draftFixture({ state: 'review', items: [item] });
  setup.open.value = true;
  setup.scheduleReviewSave([{ ...item, title: 'Edited locally' }]);
  const updated = await setup.addItem('memory');
  assert.deepEqual(actions, ['saveReview', 'addItem']);
  assert.equal(updated?.items[0]?.title, 'Edited locally');
  assert.equal(updated?.items.length, 2);
});

test('Save for later flushes explicit review edits even when no debounce timer remains', async () => {
  const item: StoryIngestionItem = {
    id: '31111111-1111-4111-8111-111111111111', canonicalId: '32111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Original', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' }, startDate: null, endDate: null,
    phaseEndState: null, included: true, issues: []
  };
  const edited = { ...item, title: 'Edited' };
  let saves = 0;
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async (_url, options): Promise<any> => {
      assert.equal((options?.body as any).action, 'saveReview');
      saves += 1;
      return draftFixture({ revision: 2, state: 'review', items: [edited] });
    } }
  });
  setup.draft.value = draftFixture({ state: 'review', items: [item] });
  setup.open.value = true;
  await setup.flushReview([edited]);
  assert.equal(setup.draft.value?.items[0]?.title, 'Edited');
  await setup.flushReview([edited]);
  assert.equal(saves, 1);
});

test('audio retry on another device opens the saved review without requiring local audio', async () => {
  const requests: string[] = [];
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async (_url, options): Promise<any> => {
      requests.push(String(options?.method ?? 'GET'));
      return draftFixture({ revision: 3, state: 'review', sourceKind: 'life_setup_audio' });
    } }
  });
  setup.draft.value = draftFixture({ sourceKind: 'life_setup_audio' });
  setup.open.value = true;
  assert.equal(await setup.processSource(), true);
  assert.equal(setup.draft.value?.state, 'review');
  assert.equal(setup.error.value, null);
  assert.equal(setup.processing.value, false);
  assert.deepEqual(requests, ['GET']);
  setup.closeFlow();
});

test('missing local audio offers a status check rather than an impossible processing retry', async () => {
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async (): Promise<any> => draftFixture({ sourceKind: 'life_setup_audio' }) }
  });
  setup.draft.value = draftFixture({ sourceKind: 'life_setup_audio' });
  setup.open.value = true;
  assert.equal(await setup.processSource(), false);
  assert.equal(setup.statusCheckAvailable.value, true);
  assert.match(setup.error.value ?? '', /device/);
  assert.equal(setup.processing.value, false);
  setup.closeFlow();
});

test('remote draft changes preserve local input until explicitly reloaded', async () => {
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async (): Promise<any> => draftFixture({ revision: 3, state: 'review', sourceKind: 'life_setup_audio' }) }
  });
  setup.draft.value = draftFixture();
  setup.open.value = true;
  setup.typedText.value = 'Unsaved local story';
  await setup.checkForRemoteChanges();
  assert.equal(setup.conflict.value, true);
  assert.equal(setup.draft.value?.revision, 1);
  assert.equal(setup.typedText.value, 'Unsaved local story');
  assert.equal(await setup.processSource(), false);
  await setup.reloadLatest();
  assert.equal(setup.conflict.value, false);
  assert.equal(setup.draft.value?.state, 'review');
  assert.equal(setup.typedText.value, '');
  assert.equal(setup.sourceKind.value, 'life_setup_audio');
  setup.closeFlow();
});

test('remote status reads cannot conflict with a draft that advanced locally while awaiting the response', async () => {
  const response = deferred<StoryIngestionDraftV1>();
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async (): Promise<any> => response.promise }
  });
  setup.draft.value = draftFixture();
  setup.open.value = true;
  const pending = setup.checkForRemoteChanges();
  setup.draft.value = draftFixture({ revision: 3 });
  response.resolve(draftFixture({ revision: 2 }));
  await pending;
  assert.equal(setup.conflict.value, false);
  assert.equal(setup.draft.value?.revision, 3);
  setup.closeFlow();
});

test('Reload latest drops a queued stale edit before Save for later', async () => {
  const item: StoryIngestionItem = {
    id: '31111111-1111-4111-8111-111111111111', canonicalId: '32111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Original', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' }, startDate: null, endDate: null,
    phaseEndState: null, included: true, issues: []
  };
  let writes = 0;
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async (_url, options): Promise<any> => {
      if (options?.method === 'PATCH') writes += 1;
      return draftFixture({ revision: 2, state: 'review', items: [{ ...item, title: 'Latest' }] });
    } }
  });
  setup.draft.value = draftFixture({ state: 'review', items: [item] });
  setup.open.value = true;
  setup.conflict.value = true;
  setup.scheduleReviewSave([{ ...item, title: 'Stale local edit' }]);
  await setup.reloadLatest();
  assert.equal(setup.conflict.value, false);
  await setup.flushReview(setup.draft.value?.items);
  assert.equal(writes, 0);
  setup.closeFlow();
});

test('production Add and confirm stop after their owning flow closes during a queued save', async () => {
  const item: StoryIngestionItem = {
    id: '36111111-1111-4111-8111-111111111111', canonicalId: '37111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Edited locally', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  for (const operation of ['add', 'commit'] as const) {
    const save = deferred<StoryIngestionDraftV1>();
    const requests: string[] = [];
    const setup = useStoryLifeSetup({
      user: ref({ id: 'user-1' }), registerLifecycle: false,
      api: {
        fetchApi: async (url, options): Promise<any> => {
          const body = options?.body as any;
          requests.push(url.endsWith('/commit') ? 'commit' : body?.action ?? 'other');
          if (body?.action === 'saveReview') return save.promise;
          return draftFixture({ revision: 3, state: 'review', items: [item] });
        }
      }
    });
    setup.draft.value = draftFixture({ state: 'review', items: [item] });
    setup.open.value = true;
    setup.scheduleReviewSave([item]);
    const pending = operation === 'add' ? setup.addItem('memory') : setup.commit([item]);
    await tickPromises();
    setup.closeFlow();
    save.resolve(draftFixture({ revision: 2, state: 'review', items: [item] }));
    assert.equal(await pending, null);
    assert.deepEqual(requests, ['saveReview']);
    assert.equal(setup.committing.value, false);
    assert.equal(setup.saving.value, false);
  }
});

test('production submission locks double clicks and reuses one attempt after transport recovery', async () => {
  const saved = deferred<StoryIngestionDraftV1>();
  const processAttempts: string[] = [];
  let saveCalls = 0;
  let processCalls = 0;
  const api = {
    async fetchApi(url: string, options?: any): Promise<any> {
      if (options?.method === 'PATCH') { saveCalls += 1; return saved.promise; }
      if (url.endsWith('/process')) {
        processCalls += 1;
        processAttempts.push(String(options.body.get('attemptId')));
        if (processCalls === 1) throw new Error('connection lost');
        return draftFixture({ revision: 3, state: 'review', typedText: 'Moved in 2020' });
      }
      if (url.includes('/api/story/ingestions/')) return draftFixture({ revision: 2, state: 'capturing', typedText: 'Moved in 2020' });
      throw new Error(`Unexpected request: ${url}`);
    }
  };
  let id = 0;
  const setup = useStoryLifeSetup({
    api, user: ref({ id: 'user-1' }), randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
    sleep: async () => undefined, registerLifecycle: false
  });
  setup.draft.value = draftFixture();
  setup.open.value = true;
  setup.typedText.value = 'Moved in 2020';
  setup.sourceKind.value = 'life_setup_text';
  const first = setup.processSource();
  const duplicate = await setup.processSource();
  assert.equal(duplicate, false);
  assert.equal(saveCalls, 1);
  saved.resolve(draftFixture({ revision: 2, typedText: 'Moved in 2020' }));
  assert.equal(await first, false);
  assert.equal(await setup.processSource(), true);
  assert.equal(saveCalls, 1);
  assert.equal(processCalls, 2);
  assert.equal(processAttempts[0], processAttempts[1]);
});

test('production controller polls an already-processing draft only after opening ownership', async () => {
  let draftReads = 0;
  const processing = draftFixture({ revision: 2, state: 'processing' });
  const review = draftFixture({ revision: 3, state: 'review' });
  const api = {
    async fetchApi(url: string) {
      if (url.endsWith('/capabilities')) return {
        available: true, textMaxLength: 12_000, audioMaxBytes: 14 * 1024 * 1024,
        audioMaxDurationMs: 600_000, activeDraft: { id: processing.id, state: 'processing', expiresAt: processing.expiresAt }
      };
      draftReads += 1;
      return draftReads === 1 ? processing : review;
    }
  };
  const setup = useStoryLifeSetup({ api, user: ref({ id: 'user-1' }), sleep: async () => undefined, registerLifecycle: false });
  assert.equal(await setup.openFlow(), true);
  await tickPromises();
  assert.equal(draftReads, 2);
  assert.equal(setup.draft.value?.state, 'review');
  assert.equal(setup.processing.value, false);
  assert.equal(setup.error.value, null);
});

test('production controller recovers a dropped process response through owner status without regenerating', async () => {
  let processCalls = 0;
  let draftReads = 0;
  const review = draftFixture({ revision: 3, state: 'review', typedText: 'Moved in 2020' });
  const api = {
    async fetchApi(url: string, options?: any): Promise<any> {
      if (options?.method === 'PATCH') return draftFixture({ revision: 2, typedText: 'Moved in 2020' });
      if (url.endsWith('/process')) { processCalls += 1; throw new Error('response dropped'); }
      draftReads += 1;
      return review;
    }
  };
  const setup = useStoryLifeSetup({ api, user: ref({ id: 'user-1' }), sleep: async () => undefined, registerLifecycle: false });
  setup.draft.value = draftFixture();
  setup.open.value = true;
  setup.typedText.value = 'Moved in 2020';
  setup.sourceKind.value = 'life_setup_text';
  assert.equal(await setup.processSource(), true);
  assert.equal(processCalls, 1);
  assert.equal(draftReads, 1);
  assert.equal(setup.draft.value?.state, 'review');
  assert.equal(setup.error.value, null);
});

test('production controller exits a disconnected processing lease into manual status recovery', async () => {
  let clock = 0;
  let connected = false;
  const processing = draftFixture({ revision: 2, state: 'processing' });
  const failed = draftFixture({ revision: 3, state: 'failed', errorCode: 'processing_expired' });
  const api = {
    async fetchApi(url: string) {
      if (url.endsWith('/capabilities')) return {
        available: true, textMaxLength: 12_000, audioMaxBytes: 14 * 1024 * 1024,
        audioMaxDurationMs: 600_000, activeDraft: { id: processing.id, state: 'processing', expiresAt: processing.expiresAt }
      };
      if (!connected && clock > 0) throw new Error('offline');
      return clock === 0 ? processing : failed;
    }
  };
  const setup = useStoryLifeSetup({
    api, user: ref({ id: 'user-1' }), now: () => clock,
    sleep: async (milliseconds) => { clock += milliseconds; }, registerLifecycle: false
  });
  assert.equal(await setup.openFlow(), true);
  await tickPromises();
  assert.equal(setup.processing.value, false);
  assert.equal(setup.statusCheckAvailable.value, true);
  assert.match(setup.error.value ?? '', /taking longer/i);
  connected = true;
  assert.equal(await setup.checkStatus(), false);
  assert.equal(setup.draft.value?.state, 'failed');
  assert.match(setup.error.value ?? '', /expired/i);
});

test('production controller ignores a late save failure after account ownership changes', async () => {
  const save = deferred<StoryIngestionDraftV1>();
  const user = ref<{ id: string } | null>({ id: 'user-1' });
  const setup = useStoryLifeSetup({
    user, registerLifecycle: false,
    api: { fetchApi: async () => save.promise }
  });
  setup.draft.value = draftFixture();
  setup.open.value = true;
  setup.typedText.value = 'Moved in 2020';
  const pending = setup.processSource();
  user.value = { id: 'user-2' };
  await tickPromises();
  save.reject(new Error('old account failed'));
  assert.equal(await pending, false);
  assert.equal(setup.error.value, null);
  assert.equal(setup.draft.value, null);
  assert.equal(setup.processing.value, false);
});

test('production controller persists a dropped commit identity and reloads the original receipt once', async () => {
  const item: StoryIngestionItem = {
    id: '21111111-1111-4111-8111-111111111111', canonicalId: '22111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Moved home', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const confirmationId = '23111111-1111-4111-8111-111111111111';
  const receipt = {
    confirmationId, commitHash: '0123456789abcdef', storyVersion: 1,
    committedAt: '2026-09-07T12:00:00.000Z', expiresAt: '2026-10-07T12:00:00.000Z',
    items: [{ draftItemId: item.id, canonicalId: item.canonicalId, kind: 'memory' as const }]
  };
  const committed = draftFixture({ revision: 2, state: 'committed', items: [], receipt });
  const stored = new Map<string, string>();
  const recoveryStore = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); }
  };
  let commitWrites = 0;
  const first = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), recoveryStore, randomUUID: () => confirmationId, registerLifecycle: false,
    api: { fetchApi: async (_url, options) => { if (options?.method === 'POST') commitWrites += 1; throw new Error('commit response dropped'); } }
  });
  first.draft.value = draftFixture({ state: 'review', items: [item] });
  first.open.value = true;
  assert.equal(await first.commit([item]), null);
  assert.equal(commitWrites, 1);
  assert.equal(stored.size, 1);

  let callbacks = 0;
  const reloaded = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), recoveryStore, registerLifecycle: false,
    api: { fetchApi: async (url) => url.endsWith('/capabilities')
      ? { available: true, textMaxLength: 12_000, audioMaxBytes: 14 * 1024 * 1024, audioMaxDurationMs: 600_000, activeDraft: null }
      : committed },
    onCommitted: (ids) => { callbacks += 1; assert.deepEqual(ids, [item.canonicalId]); }
  });
  assert.equal(await reloaded.recoverPendingCommit(), true);
  assert.equal(callbacks, 1);
  assert.equal(commitWrites, 1);
  assert.equal(stored.size, 0);
});

test('production controller recovers a committed receipt once on reload', async () => {
  const receipt = {
    confirmationId: '44444444-4444-4444-8444-444444444444',
    commitHash: '0123456789abcdef', storyVersion: 2,
    committedAt: '2026-09-07T01:00:00.000Z', expiresAt: '2026-10-07T01:00:00.000Z',
    items: [{ draftItemId: '11111111-1111-4111-8111-111111111111', canonicalId: '22222222-2222-4222-8222-222222222222', kind: 'memory' as const }]
  };
  const committed = draftFixture({ revision: 4, state: 'committed', receipt });
  let committedCallbacks = 0;
  const capabilities = {
    available: true, textMaxLength: 12_000, audioMaxBytes: 14 * 1024 * 1024,
    audioMaxDurationMs: 600_000, activeDraft: null
  };
  const stored = new Map<string, string>();
  stored.set('all-my-days:life-setup-commit:v1:user-1', JSON.stringify({ draftId: committed.id, id: receipt.confirmationId }));
  const recoveryStore = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); }
  };
  let draftReads = 0;
  const api = { fetchApi: async (url: string) => url.endsWith('/capabilities') ? capabilities : (draftReads++, committed) };
  const setup = useStoryLifeSetup({
    api, user: ref({ id: 'user-1' }), recoveryStore, registerLifecycle: false,
    onCommitted: async (ids) => { committedCallbacks += 1; assert.deepEqual(ids, [receipt.items[0].canonicalId]); }
  });
  assert.equal(await setup.recoverPendingCommit(), true);
  assert.equal(committedCallbacks, 1);
  assert.equal(setup.open.value, false);
  assert.equal(stored.size, 0);
  assert.equal(setup.capabilities.value?.activeDraft, null);
  assert.equal(await setup.recoverPendingCommit(), false);
  assert.equal(draftReads, 1);
  assert.equal(committedCallbacks, 1);
});

test('production controller reads nested H3 conflict status and affected item IDs', async () => {
  const item = {
    id: '21111111-1111-4111-8111-111111111111', canonicalId: '22111111-1111-4111-8111-111111111111',
    kind: 'memory' as const, title: 'Moved home', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' as const },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const body = {
    statusCode: 422,
    statusMessage: 'Selected items need attention',
    data: { code: 'selected_item_issues', itemIds: [item.id] }
  };
  // ofetch's FetchError exposes the response body both as `data` and as `response._data`.
  const fetchError = { name: 'FetchError', data: body, response: { status: 422, _data: body } };
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async () => { throw fetchError; } }
  });
  setup.draft.value = draftFixture({ state: 'review', items: [item] });
  setup.open.value = true;
  assert.equal(await setup.commit([item]), null);
  assert.equal(setup.error.value, 'Selected items need attention');
  assert.deepEqual(setup.problemItemIds.value, [item.id]);

  const conflict = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), registerLifecycle: false,
    api: { fetchApi: async () => { throw { response: { status: 409, _data: { statusCode: 409 } } }; } }
  });
  conflict.draft.value = draftFixture({ state: 'review', items: [item] });
  conflict.open.value = true;
  conflict.scheduleReviewSave([{ ...item, title: 'Edited locally' }]);
  await assert.rejects(() => conflict.flushReview([{ ...item, title: 'Edited locally' }]));
  assert.equal(conflict.conflict.value, true);
  assert.match(conflict.error.value ?? '', /local edits are preserved/i);
});

test('Life Setup keeps the same draft and confirmation identity across quota recovery', async () => {
  const item: StoryIngestionItem = {
    id: '61111111-1111-4111-8111-111111111111', canonicalId: '62111111-1111-4111-8111-111111111111',
    kind: 'memory', title: 'Moved home', description: null, categoryId: null,
    eventDate: { value: '2020-01', precision: 'month' },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const confirmationId = '63111111-1111-4111-8111-111111111111';
  const receipts = {
    confirmationId, commitHash: '0123456789abcdef', storyVersion: 2,
    committedAt: '2026-09-08T12:00:00.000Z', expiresAt: '2026-10-08T12:00:00.000Z',
    items: [{ draftItemId: item.id, canonicalId: item.canonicalId, kind: 'memory' as const }]
  };
  const attempts: Array<{ url: string; body: any }> = [];
  const quotaError = { response: { status: 409, _data: { statusCode: 409,
    statusMessage: 'Your Story allowance is full.', data: { code: 'quota_exceeded', resource: 'story_items', remainingCapacity: 0 } } } };
  const setup = useStoryLifeSetup({
    user: ref({ id: 'user-1' }), randomUUID: () => confirmationId, registerLifecycle: false,
    api: { fetchApi: async (url, options): Promise<any> => {
      attempts.push({ url, body: options?.body });
      if (attempts.length === 1) throw quotaError;
      return receipts;
    } }
  });
  setup.draft.value = draftFixture({ state: 'review', items: [item] });
  setup.open.value = true;

  assert.equal(await setup.commit([item]), null);
  assert.equal(setup.draft.value?.state, 'review');
  assert.equal(setup.lastCommitError.value, quotaError);
  assert.equal(await setup.commit([item]), receipts);
  assert.equal(setup.lastCommitError.value, null);
  const commitAttempts = attempts.filter(attempt => attempt.body?.confirmationId);
  assert.equal(commitAttempts.length, 2);
  assert.deepEqual(commitAttempts.map(attempt => attempt.body.confirmationId), [confirmationId, confirmationId]);
  assert.equal(new Set(commitAttempts.map(attempt => attempt.url)).size, 1);
});

test('production native cleanup retains failed paths for a bounded later retry', async () => {
  const owned = 'file:///cache/capacitor-audio-recorder/recording-20260907-120000.m4a';
  const fresh = 'file:///tmp/CapacitorAudioRecorder/AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE.m4a';
  const unrelated = 'file:///documents/personal.m4a';
  let stored = JSON.stringify([{ uri: owned, createdAt: 0 }, { uri: fresh, createdAt: 99_999_000 }, { uri: unrelated, createdAt: 0 }]);
  const storage = { getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; } };
  let attempts = 0;
  const deleted: string[] = [];
  const options = {
    client: true, native: true, storage, now: () => 100_000_000,
    deleteNativeFile: async (uri: string) => {
      deleted.push(uri);
      if (uri === owned && attempts++ === 0) throw new Error('temporary filesystem failure');
      return 'deleted' as const;
    }
  };
  await cleanupStaleLifeSetupRecordings(options);
  assert.equal(JSON.parse(stored).some((item: any) => item.uri === owned), true);
  await cleanupStaleLifeSetupRecordings(options);
  assert.equal(JSON.parse(stored).some((item: any) => item.uri === owned), false);
  assert.equal(JSON.parse(stored).some((item: any) => item.uri === fresh), true);
  assert.equal(deleted.includes(unrelated), false);
});

test('account deletion removes only owned recordings and stops at an account switch', async () => {
  const a1 = 'file:///tmp/CapacitorAudioRecorder/account-a-one.m4a';
  const a2 = 'file:///tmp/CapacitorAudioRecorder/account-a-two.m4a';
  const b1 = 'file:///tmp/CapacitorAudioRecorder/account-b-one.m4a';
  const legacy = 'file:///tmp/CapacitorAudioRecorder/legacy-ownerless.m4a';
  let currentOwner = 'account-a';
  let stored = JSON.stringify([
    { uri: a1, createdAt: 1, ownerUserId: 'account-a' },
    { uri: a2, createdAt: 2, ownerUserId: 'account-a' },
    { uri: b1, createdAt: 3, ownerUserId: 'account-b' },
    { uri: legacy, createdAt: 4 }
  ]);
  const storage = { getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; } };
  const deleted: string[] = [];
  await cleanupAllLifeSetupRecordings('account-a', {
    client: true,
    native: true,
    storage,
    ownerUserId: () => currentOwner,
    deleteNativeFile: async (uri) => {
      deleted.push(uri);
      currentOwner = 'account-b';
      return 'deleted';
    }
  });
  assert.deepEqual(deleted, [a1]);
  assert.deepEqual(JSON.parse(stored).map((item: any) => item.uri), [a2, b1, legacy]);

  currentOwner = 'account-a';
  await cleanupAllLifeSetupRecordings('account-a', {
    client: true, native: true, storage, ownerUserId: () => currentOwner,
    deleteNativeFile: async (uri) => { deleted.push(uri); return 'deleted'; }
  });
  assert.deepEqual(deleted, [a1, a2]);
  assert.deepEqual(JSON.parse(stored).map((item: any) => item.uri), [b1, legacy]);
});
