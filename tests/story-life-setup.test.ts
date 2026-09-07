import assert from 'node:assert/strict';
import test from 'node:test';
import { storyIngestionDraftV1Schema, storyIngestionItemDedupeKey } from '../lib/domain/storyIngestion';
import { evaluateStoryPhaseRules } from '../lib/domain/storyPhaseRules';
import { formatStoryDate, isExactStoryAnniversary, isStoryPhaseDefinitelyActiveOn, isValidStoryDateValue, projectStoryDate, storyDatePossibleBounds } from '../lib/domain/storyDates';
import { buildRemoteD1BatchBody, runNativeD1Batch, validateRemoteD1BatchResponse } from '../lib/database/d1Batch';
import { normalizeProviderOutput } from '../server/utils/storyExtraction';
import { analyticsEventNames } from '../lib/domain/analytics';
import { stripLifeSetupRequestContent } from '../lib/observability/sentry-scrub';
import { resolveStoryIngestionConfig } from '../lib/domain/storyIngestionConfig';
import { storyEventSchema, storyPhaseSchema, storyPhaseUpdateSchema } from '../lib/domain/story';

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

test('provider enablement is fail-closed and requires paid/logging attestations', () => {
  assert.equal(resolveStoryIngestionConfig({ enabled: true, geminiApiKey: 'secret' }).enabled, false);
  assert.equal(resolveStoryIngestionConfig({ enabled: true, paidServiceConfirmed: true, providerLoggingDisabledConfirmed: true, geminiApiKey: 'secret', model: 'gemini-2.5-flash' }).enabled, true);
  assert.equal(resolveStoryIngestionConfig({ enabled: true, paidServiceConfirmed: true, providerLoggingDisabledConfirmed: true, geminiApiKey: 'secret', model: 'gemini-latest' }).enabled, false);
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
});
