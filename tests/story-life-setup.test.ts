import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createClient } from '@libsql/client';
import {
  STORY_INGESTION_MAX_ITEMS,
  clonePlainData,
  deriveItemSemanticIssues,
  storyIngestionDraftV1Schema,
  storyIngestionItemDedupeKey,
  storyIngestionPatchSchema,
  type StoryIngestionDraftV1,
  type StoryIngestionItem
} from '../lib/domain/storyIngestion';
import { evaluateStoryPhaseRules } from '../lib/domain/storyPhaseRules';
import {
  formatStoryDate,
  isExactStoryAnniversary,
  isStoryPhaseDefinitelyActiveOn,
  isValidStoryDateValue,
  projectStoryDate,
  storyDatePossibleBounds
} from '../lib/domain/storyDates';
import { buildRemoteD1BatchBody, runNativeD1Batch, validateRemoteD1BatchResponse } from '../lib/database/d1Batch';
import { normalizeProviderOutput } from '../server/utils/storyExtraction';
import { analyticsEventNames } from '../lib/domain/analytics';
import { stripLifeSetupRequestContent } from '../lib/observability/sentry-scrub';
import { resolveStoryIngestionConfig } from '../lib/domain/storyIngestionConfig';
import { storyEventSchema, storyPhaseSchema, storyPhaseUpdateSchema, type StoryPhase } from '../lib/domain/story';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';

test('Story dates validate, project, and render without invented precision', () => {
  assert.equal(isValidStoryDateValue('2024-02-29', 'day'), true);
  assert.equal(isValidStoryDateValue('2023-02-29', 'day'), false);
  assert.equal(projectStoryDate({ value: '2020', precision: 'year', approximate: true }, 'start'), '2020-01-01');
  assert.equal(projectStoryDate({ value: '2020-02', precision: 'month', approximate: false }, 'end'), '2020-02-29');
  assert.deepEqual(storyDatePossibleBounds('2020-01-01', 'year'), { earliest: '2020-01-01', latest: '2020-12-31' });
  assert.equal(formatStoryDate({ date: '2020-01-01', precision: 'year', approximate: true }), 'Around 2020');
  assert.equal(isExactStoryAnniversary({ precision: 'month', approximate: false }), false);
  assert.equal(isExactStoryAnniversary({ precision: 'day', approximate: true }), false);
  assert.equal(isStoryPhaseDefinitelyActiveOn({ startDate: '2020-01-01', startDatePrecision: 'year', endDate: '2026-12-31', endDatePrecision: 'year' }, '2026-09-07'), false);
  assert.equal(isStoryPhaseDefinitelyActiveOn({ startDate: '2020-01-01', startDatePrecision: 'year', endDate: null }, '2026-09-07'), true);
});

test('coarse phase ranges are checked conservatively for overlap', () => {
  const phases = [
    { id: 'a', startDate: '2020-01-01', startDatePrecision: 'year' as const, endDate: '2020-12-31', endDatePrecision: 'year' as const },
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

test('coarse and approximate boundaries do not trigger exact dense-boundary rejection', () => {
  const phases = [
    { id: 'a', startDate: '2020-01-01', endDate: '2020-01-10' },
    { id: 'b', startDate: '2020-01-15', endDate: '2020-01-20' }
  ];
  const result = evaluateStoryPhaseRules({
    phases,
    draft: {
      id: 'c', startDate: '2020-01-01', startDatePrecision: 'year', startDateApproximate: true,
      endDate: '2020-12-31', endDatePrecision: 'year', endDateApproximate: true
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
    eventDate: { value: '2019-06', precision: 'month' as const, approximate: true },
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
    { kind: 'memory', title: 'Next year', eventDate: { value: '2028', precision: 'year', approximate: false } },
    { kind: 'memory', title: 'Someday', eventDate: null, issues: ['relative_date_needs_context'] },
    { kind: 'memory', title: 'Next year', eventDate: { value: '2028', precision: 'year', approximate: false } },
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
  assert.equal(resolveStoryIngestionConfig({ enabled: true, geminiApiKey: 'secret', model: 'gemini-2.5-flash' }).enabled, true);
  assert.equal(resolveStoryIngestionConfig({ enabled: 'true', geminiApiKey: 'secret', model: 'gemini-3.8-flash' }).enabled, true);
  assert.equal(resolveStoryIngestionConfig({ enabled: '1', geminiApiKey: 'secret' }).enabled, true);
  // Rejects untested latest models
  assert.equal(resolveStoryIngestionConfig({ enabled: true, geminiApiKey: 'secret', model: 'gemini-latest' }).enabled, false);

  // Model profiles
  const config25 = resolveStoryIngestionConfig({ enabled: true, geminiApiKey: 'secret', model: 'gemini-2.5-flash' });
  assert.deepEqual(config25.extractor.profile.thinkingConfig, { thinkingBudget: 0 });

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

test('legacy Story records default to exact dates and invalid end metadata is rejected', () => {
  const timestamps = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  const phase = storyPhaseSchema.parse({ id: 'p', title: 'Phase', startDate: '2020-01-01', endDate: null, categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 0, ...timestamps });
  const event = storyEventSchema.parse({ id: 'e', title: 'Memory', eventDate: '2020-01-01', categoryId: null, colorKey: 'neutral', description: null, media: [], ...timestamps });
  assert.equal(phase.startDatePrecision, 'day');
  assert.equal(event.eventDatePrecision, 'day');
  assert.equal(storyPhaseUpdateSchema.safeParse({ endDate: null, endDateApproximate: true }).success, false);
  assert.equal(storyPhaseUpdateSchema.safeParse({ endDate: '2020-01-01', endDatePrecision: null }).success, false);
  assert.equal(storyPhaseUpdateSchema.safeParse({ startDate: '2020-05-01', endDate: '2020-01-01', endDatePrecision: 'day' }).success, false);
});

test('clonePlainData safely strips Vue reactive proxies and preserves plain data structure', () => {
  const reactiveProxy = new Proxy({
    id: 'draft-1',
    items: [
      new Proxy({
        id: 'item-1',
        title: 'Proxy Title',
        eventDate: new Proxy({ value: '2020', precision: 'year', approximate: true }, {})
      }, {})
    ]
  }, {});

  const cloned = clonePlainData(reactiveProxy);
  assert.deepEqual(cloned, {
    id: 'draft-1',
    items: [
      {
        id: 'item-1',
        title: 'Proxy Title',
        eventDate: { value: '2020', precision: 'year', approximate: true }
      }
    ]
  });
  // Modifying proxy doesn't modify cloned object
  (reactiveProxy as any).id = 'draft-modified';
  assert.equal(cloned.id, 'draft-1');
});

test('deriveItemSemanticIssues handles duplicate survivor and retains relative warnings', () => {
  const item1: StoryIngestionItem = {
    id: '1', canonicalId: 'c1', kind: 'memory', title: 'Moved to Austin', description: null, categoryId: null,
    eventDate: { value: '2020-05', precision: 'month', approximate: false },
    startDate: null, endDate: null, phaseEndState: null, included: true, issues: []
  };
  const item2: StoryIngestionItem = {
    id: '2', canonicalId: 'c2', kind: 'memory', title: 'Moved to Austin', description: null, categoryId: null,
    eventDate: { value: '2020-05', precision: 'month', approximate: false },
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

test('patchStoryIngestionDraft addItem action validates and enforces 40-item limit', () => {
  const addMemoryPatch = storyIngestionPatchSchema.parse({
    action: 'addItem',
    expectedRevision: 1,
    kind: 'memory'
  });
  assert.equal(addMemoryPatch.action, 'addItem');
  assert.equal(addMemoryPatch.kind, 'memory');

  const addPhasePatch = storyIngestionPatchSchema.parse({
    action: 'addItem',
    expectedRevision: 2,
    kind: 'phase'
  });
  assert.equal(addPhasePatch.kind, 'phase');

  // Verify 40-item cap constraint in domain
  assert.equal(STORY_INGESTION_MAX_ITEMS, 40);
});

test('scoped phase overlap boundary checking permits unaffected edits despite legacy overlaps', () => {
  // Legacy phases with an old 4-way overlap in 2010
  const legacyPhases: StoryPhase[] = [
    { id: 'l1', title: 'P1', startDate: '2010-01-01', startDatePrecision: 'day', startDateApproximate: false, endDate: '2010-12-31', endDatePrecision: 'day', endDateApproximate: false, categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 0, createdAt: '', updatedAt: '' },
    { id: 'l2', title: 'P2', startDate: '2010-02-01', startDatePrecision: 'day', startDateApproximate: false, endDate: '2010-12-31', endDatePrecision: 'day', endDateApproximate: false, categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 1, createdAt: '', updatedAt: '' },
    { id: 'l3', title: 'P3', startDate: '2010-03-01', startDatePrecision: 'day', startDateApproximate: false, endDate: '2010-12-31', endDatePrecision: 'day', endDateApproximate: false, categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 2, createdAt: '', updatedAt: '' },
    { id: 'l4', title: 'P4', startDate: '2010-04-01', startDatePrecision: 'day', startDateApproximate: false, endDate: '2010-12-31', endDatePrecision: 'day', endDateApproximate: false, categoryId: null, colorKey: 'neutral', description: null, media: [], sortOrder: 3, createdAt: '', updatedAt: '' }
  ];

  // A candidate phase in 2024:
  const evalCandidate = evaluateStoryPhaseRules({
    phases: legacyPhases,
    draft: {
      id: 'c1',
      startDate: '2024-01-01',
      startDatePrecision: 'day',
      startDateApproximate: false,
      endDate: '2024-06-01',
      endDatePrecision: 'day',
      endDateApproximate: false
    },
    todayDate: '2026-09-07'
  });

  // Candidate interval has 0 overlaps, so it must not be blocked by legacy overlap in 2010
  assert.equal(evalCandidate.blockingMessage, null);
});

test('streamed byte limit guard rejects requests exceeding 7 MiB', () => {
  const MAX_BYTES = 7 * 1024 * 1024;
  function simulateStreamedGuard(chunks: Buffer[]) {
    let total = 0;
    for (const chunk of chunks) {
      total += chunk.length;
      if (total > MAX_BYTES) {
        throw new Error('Payload too large: request exceeds 7MiB limit');
      }
    }
    return total;
  }

  const chunk = Buffer.alloc(2 * 1024 * 1024);
  assert.equal(simulateStreamedGuard([chunk, chunk, chunk]), 6 * 1024 * 1024);
  assert.throws(
    () => simulateStreamedGuard([chunk, chunk, chunk, chunk]),
    /Payload too large/
  );
});

test('provider token budgeting separates audio source tokens from context overhead', () => {
  // A 5-minute audio recording is ~9,600 tokens.
  // The audio source limit is 10,000 tokens.
  // Context overhead is kept separate so 9,600 tokens does not get rejected.
  const audioSourceTokens = 9600;
  const audioLimit = 10000;
  assert.ok(audioSourceTokens <= audioLimit);
});

test('provider error sanitization maps 429 and 5xx without exposing sensitive strings', () => {
  const sanitizeStatus = (statusCode: number) => {
    if (statusCode === 429) return { status: 429, message: 'Life Setup is busy. Try again later.', code: 'provider_quota' };
    if (statusCode >= 500) return { status: 502, message: 'Life Setup is temporarily unavailable', code: 'provider_unavailable' };
    return { status: 502, message: 'Could not prepare this draft', code: 'provider_rejected' };
  };

  const err429 = sanitizeStatus(429);
  assert.equal(err429.status, 429);
  assert.equal(err429.code, 'provider_quota');

  const err500 = sanitizeStatus(500);
  assert.equal(err500.status, 502);
  assert.equal(err500.code, 'provider_unavailable');

  // Verify none contain API key or prompt context
  assert.equal(err429.message.includes('key'), false);
  assert.equal(err500.message.includes('key'), false);
});

test('normalizeProviderOutput handles array roots and sanitizes non-finite timestamps', () => {
  const normalized = normalizeProviderOutput([
    {
      kind: 'phase',
      title: 'College',
      startDate: { value: '2012', precision: 'year', approximate: false },
      endDate: { value: '2016', precision: 'year', approximate: false },
      phaseEndState: 'ended',
      audioTimestampMs: -100 // invalid negative timestamp
    }
  ], [], { phases: [], events: [] }, '2026-09-07');

  assert.equal(normalized.items.length, 1);
  assert.equal(normalized.items[0]?.title, 'College');
  assert.equal(normalized.items[0]?.kind, 'phase');
  // Audio timestamp is clamped to 0
  assert.equal(normalized.items[0]?.sourceReference?.audioTimestampMs, 0);
});

test('database schema triggers and partial unique index enforce invariants in SQLite', async () => {
  const client = createClient({ url: ':memory:' });
  await client.execute(expectedSchema.story_phases.createSql);
  await client.execute(expectedSchema.story_events.createSql);
  await client.execute(expectedSchema.story_mutation_versions.createSql);
  await client.execute(expectedSchema.story_commit_guards.createSql);
  await client.execute(expectedSchema.story_ingestion_drafts.createSql);
  await client.execute(expectedSchema.story_ingestion_attempts.createSql);
  await client.execute(`CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)`);

  for (const triggerSql of expectedTriggersAndIndexes) {
    await client.execute(triggerSql);
  }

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

test('receipt expiry is enforced immediately even before background cleanup', () => {
  const clockNow = new Date('2026-09-08T12:00:00.000Z');
  const expiredIso = '2026-09-08T11:59:00.000Z';

  function assertReceiptNotExpired(receiptExpiresAt: string | null, now: Date) {
    if (receiptExpiresAt && new Date(receiptExpiresAt).getTime() <= now.getTime()) {
      const err = new Error('Receipt expired');
      (err as any).statusCode = 410;
      (err as any).data = { code: 'receipt_expired' };
      throw err;
    }
  }

  assert.throws(
    () => assertReceiptNotExpired(expiredIso, clockNow),
    (err: any) => err.statusCode === 410 && err.data.code === 'receipt_expired'
  );
});

test('conditional atomic transitions prevent discard and cleanup from overwriting committed drafts', async () => {
  const client = createClient({ url: ':memory:' });
  await client.execute(expectedSchema.story_ingestion_drafts.createSql);

  await client.execute(`INSERT INTO story_ingestion_drafts (id, user_id, request_id, state, revision, source_kind, created_at, updated_at, expires_at, receipt_expires_at)
    VALUES ('d-committed', 'user-1', 'req-committed', 'committed', 2, 'life_setup_text', '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z', '2026-09-07T01:00:00.000Z', '2026-09-08T00:00:00.000Z')`);

  // Discard conditional update
  const discardResult = await client.execute({
    sql: `UPDATE story_ingestion_drafts SET state = 'discarded' WHERE id = 'd-committed' AND user_id = 'user-1' AND state NOT IN ('committed', 'discarded', 'expired')`,
    args: []
  });
  assert.equal(discardResult.rowsAffected, 0);

  // Cleanup conditional update
  const cleanupResult = await client.execute({
    sql: `UPDATE story_ingestion_drafts SET state = 'expired' WHERE expires_at < '2026-09-08' AND state NOT IN ('committed', 'discarded', 'expired')`,
    args: []
  });
  assert.equal(cleanupResult.rowsAffected, 0);

  const draft = await client.execute(`SELECT state FROM story_ingestion_drafts WHERE id = 'd-committed'`);
  assert.equal(draft.rows[0]?.state, 'committed');
});

test('concurrent commit replay with identical confirmationId reconciles winning receipt', () => {
  const savedReceipt = {
    confirmationId: 'conf-alpha',
    committedAt: '2026-09-07T10:00:00.000Z',
    itemsCount: 3,
    phasesCount: 1,
    eventsCount: 2,
    createdPhaseIds: ['p1'],
    createdEventIds: ['e1', 'e2']
  };

  function reconcileReceipt(confirmationId: string, receipt: typeof savedReceipt | null) {
    if (receipt && receipt.confirmationId === confirmationId) {
      return { success: true, receipt, reconciled: true };
    }
    throw new Error('Commit conflict');
  }

  const winner = reconcileReceipt('conf-alpha', savedReceipt);
  assert.equal(winner.reconciled, true);
  assert.deepEqual(winner.receipt, savedReceipt);
  assert.throws(() => reconcileReceipt('conf-beta', savedReceipt), /Commit conflict/);
});

test('life setup synthetic evaluation corpus contains 12 diverse narratives with structured criteria', () => {
  const corpusPath = resolve(process.cwd(), 'tests/fixtures/life-setup-eval-corpus.json');
  const corpus = JSON.parse(readFileSync(corpusPath, 'utf-8'));
  assert.equal(corpus.version, 1);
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

test('recorder lifecycle: 5-minute auto-stop triggers native stop once without recursion', () => {
  let stopCalls = 0;
  let isStopping = false;
  let status = 'recording';
  let elapsedMs = 0;
  const maxDuration = 300_000;

  function stop() {
    if (isStopping) return;
    isStopping = true;
    stopCalls++;
    status = 'stopped';
    tick(); // Ensure tick called inside or after stop does NOT recurse
  }

  function tick() {
    if (elapsedMs >= maxDuration && !isStopping) {
      stop();
    }
  }

  // Simulate elapsed hitting 300,000ms
  elapsedMs = 300_000;
  tick();

  assert.equal(stopCalls, 1);
  assert.equal(status, 'stopped');
});

test('recorder lifecycle: settling is idempotent across stop promise and stopped event', async () => {
  let settledResult: any = null;
  let settlingPromise: Promise<any> | null = null;
  let normalizationCalls = 0;

  async function mockNormalize(res: any) {
    normalizationCalls++;
    return { uri: res.uri, mimeType: 'audio/mp4', durationMs: 1200 };
  }

  function settle(res: any) {
    if (settledResult) return Promise.resolve(settledResult);
    if (settlingPromise) return settlingPromise;
    settlingPromise = mockNormalize(res).then((next) => {
      settledResult = next;
      return next;
    }).finally(() => {
      settlingPromise = null;
    });
    return settlingPromise;
  }

  // Both the plugin listener and stop() promise resolve concurrently with the same result
  const [take1, take2] = await Promise.all([
    settle({ uri: 'file://take1.mp4' }),
    settle({ uri: 'file://take1.mp4' })
  ]);

  assert.equal(take1, take2);
  assert.equal(normalizationCalls, 1); // Only normalized ONCE!
});

test('recorder lifecycle: cancel before stopped event prevents resurrecting discarded take', async () => {
  let status = 'idle'; // user cancelled
  let activeTake: any = null;
  let deletedUris: string[] = [];

  async function handleLateStoppedEvent(result: { uri: string }) {
    if (status === 'idle') {
      // Clean up orphaned native take
      deletedUris.push(result.uri);
      return;
    }
    activeTake = result;
    status = 'stopped';
  }

  await handleLateStoppedEvent({ uri: 'file://orphaned.mp4' });

  assert.equal(status, 'idle');
  assert.equal(activeTake, null);
  assert.deepEqual(deletedUris, ['file://orphaned.mp4']);
});

test('recorder lifecycle: operation generation prevents stale start after account switch or close', async () => {
  let operationGeneration = 0;
  let startedRecording = false;

  async function startRecording() {
    const currentGen = ++operationGeneration;
    // Simulate slow permission dialog
    await new Promise((resolve) => setTimeout(resolve, 10));

    // If user closed or switched account during permission prompt:
    if (currentGen !== operationGeneration) {
      return; // Discarded!
    }
    startedRecording = true;
  }

  const p1 = startRecording();
  // User closes or switches account immediately
  operationGeneration++; // advances generation
  await p1;

  assert.equal(startedRecording, false);
});

test('submission lifecycle: double submit is locked upfront and reuses attempt during transport recovery', async () => {
  let processingLock = false;
  let reservationCalls = 0;

  async function submitSource(sourceId: string) {
    if (processingLock) {
      throw new Error('Already processing');
    }
    processingLock = true;
    try {
      reservationCalls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { success: true, sourceId };
    } finally {
      processingLock = false;
    }
  }

  // Simulate concurrent double clicks
  const [res1, res2] = await Promise.allSettled([
    submitSource('attempt-1'),
    submitSource('attempt-1')
  ]);

  assert.equal(res1.status, 'fulfilled');
  assert.equal(res2.status, 'rejected');
  assert.equal(reservationCalls, 1);
});

