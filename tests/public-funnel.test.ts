import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import {
  classifyPublicSource, encodeSignupAttribution, isLikelyAutomatedRequest, parseSignupAttribution,
  UNATTRIBUTED_SIGNUP
} from '../lib/domain/publicFunnel';
import { recordPublicEntry, recordPublicSignup } from '../server/db/repositories/publicFunnel';

const policy = {
  sources: new Set(['creator-asha', 'google']),
  media: new Set(['creator', 'paid']),
  campaigns: new Set(['launch-2026'])
};
const referrerMap = JSON.stringify({ 'www.google.com': 'google' });
const NOW = new Date('2026-11-13T10:00:00.000Z');

async function setup() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  // Only this feature's guards: the full set also targets tables (user_preferences, days_fts) built elsewhere.
  for (const statement of expectedTriggersAndIndexes.filter(sql => sql.includes('public_signup_receipts'))) {
    await client.execute(statement);
  }
  setDbClientForTesting(drizzle(client, { schema }) as any);
  const binding = {
    prepare(sql: string) {
      return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) };
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write');
      return results.map(result => ({ success: true, results: result.rows }));
    }
  };
  setD1BatchExecutorForTesting(statements => runNativeD1Batch(binding, statements));
  return client;
}

async function counts(client: Awaited<ReturnType<typeof setup>>) {
  const rows = await client.execute('SELECT * FROM public_funnel_counts ORDER BY kind, entry_page, cta_placement');
  return rows.rows.map(row => ({ ...row }));
}

test('classifies entries like the consented first-touch classifier', () => {
  const own = 'allmydays.co';
  assert.deepEqual(classifyPublicSource({ utmSource: 'creator-asha', utmMedium: 'creator', utmCampaign: 'launch-2026', ownHost: own }, policy, referrerMap),
    { source: 'creator-asha', medium: 'creator', campaign: 'launch-2026' });
  assert.deepEqual(classifyPublicSource({ utmSource: 'someone', utmMedium: 'tv', ownHost: own }, policy, referrerMap),
    { source: 'other', medium: 'unknown', campaign: 'unknown' });
  assert.deepEqual(classifyPublicSource({ referrer: 'https://www.google.com/', ownHost: own }, policy, referrerMap),
    { source: 'google', medium: 'unknown', campaign: 'unknown' });
  assert.deepEqual(classifyPublicSource({ referrer: 'https://news.example/', ownHost: own }, policy, referrerMap),
    { source: 'other', medium: 'unknown', campaign: 'unknown' });
  assert.deepEqual(classifyPublicSource({ ownHost: own }, policy, referrerMap),
    { source: 'direct', medium: 'unknown', campaign: 'unknown' });
  // A reload or same-site hop is not an entry.
  assert.equal(classifyPublicSource({ referrer: 'https://allmydays.co/pricing', ownHost: own }, policy, referrerMap), null);
  // ...even when the internal link still carries campaign codes.
  assert.equal(classifyPublicSource({ utmSource: 'creator-asha', referrer: 'https://allmydays.co/', ownHost: own }, policy, referrerMap), null);
  assert.deepEqual(classifyPublicSource({ referrer: 'not a url', ownHost: own }, policy, referrerMap),
    { source: 'other', medium: 'unknown', campaign: 'unknown' });
});

test('filters obvious automated fetches only', () => {
  assert.equal(isLikelyAutomatedRequest({ userAgent: 'Mozilla/5.0 (iPhone) Safari/605.1' }), false);
  assert.equal(isLikelyAutomatedRequest({ userAgent: 'Googlebot/2.1' }), true);
  assert.equal(isLikelyAutomatedRequest({ userAgent: 'Mozilla/5.0', purpose: 'prefetch' }), true);
  assert.equal(isLikelyAutomatedRequest({ userAgent: '' }), true);
});

test('signup attribution round-trips and never trusts unknown values', () => {
  const value = {
    entryPage: 'landing', entryVersion: '2026-11-11', source: 'creator-asha', medium: 'creator', campaign: 'launch-2026',
    ctaPage: 'pricing', ctaPlacement: 'plan'
  };
  assert.deepEqual(parseSignupAttribution(encodeSignupAttribution(value), policy), value);
  // Missing or malformed is unattributed, never 'direct'.
  assert.deepEqual(parseSignupAttribution(undefined, policy), UNATTRIBUTED_SIGNUP);
  assert.deepEqual(parseSignupAttribution('landing~2026-11-11', policy), UNATTRIBUTED_SIGNUP);
  // An unlisted source, an unknown version and an unknown placement fall back to sentinels.
  assert.deepEqual(parseSignupAttribution('landing~2026-11-11~evil~creator~launch-2026~landing~hero', policy).source, 'unknown');
  assert.deepEqual(parseSignupAttribution('landing~1999-01-01~google~unknown~unknown~landing~hero', policy).entryPage, 'unknown');
  assert.equal(parseSignupAttribution('landing~2026-11-11~google~unknown~unknown~landing~footer', policy).ctaPlacement, 'none');
  assert.equal(parseSignupAttribution('landing~2026-11-11~google~unknown~unknown~terms~nav', policy).ctaPage, 'none');
});

test('entries add up per day and dimensions', async () => {
  const client = await setup();
  const entry = { page: 'landing' as const, version: '2026-11-11', source: 'google', medium: 'unknown', campaign: 'unknown' };
  await recordPublicEntry(entry, NOW);
  await recordPublicEntry(entry, NOW);
  await recordPublicEntry({ ...entry, page: 'pricing', version: '2026-11-03' }, NOW);
  const rows = await counts(client);
  assert.deepEqual(rows.map(row => [row.kind, row.entry_page, row.count]), [['entry', 'landing', 2], ['entry', 'pricing', 1]]);
  assert.equal(rows[0]?.day, '2026-11-13');
  assert.equal(rows[0]?.cta_page, 'none');
});

test('a signup counts once per account, and a failed increment leaves no receipt', async () => {
  const client = await setup();
  const attribution = parseSignupAttribution('landing~2026-11-11~creator-asha~creator~launch-2026~pricing~plan', policy);
  assert.equal(await recordPublicSignup('u1', attribution, NOW), true);
  // A duplicate delivery (second completion path, retry, other tab) is not counted again.
  assert.equal(await recordPublicSignup('u1', attribution, NOW), false);
  const [both] = await Promise.all([recordPublicSignup('u2', attribution, NOW), recordPublicSignup('u2', attribution, NOW)]);
  assert.equal(typeof both, 'boolean');
  let rows = await counts(client);
  assert.deepEqual(rows.map(row => [row.kind, row.source, row.cta_page, row.cta_placement, row.count]),
    [['signup', 'creator-asha', 'pricing', 'plan', 2]]);

  // The increment fails: the batch rolls back, so the receipt is not left behind and a retry still counts.
  await client.execute('ALTER TABLE public_funnel_counts RENAME TO public_funnel_counts_away');
  await assert.rejects(recordPublicSignup('u3', attribution, NOW), /no such table/);
  await client.execute('ALTER TABLE public_funnel_counts_away RENAME TO public_funnel_counts');
  const receipt = await client.execute("SELECT 1 FROM public_signup_receipts WHERE user_id='u3'");
  assert.equal(receipt.rows.length, 0);
  assert.equal(await recordPublicSignup('u3', attribution, NOW), true);
  rows = await counts(client);
  assert.equal(rows[0]?.count, 3);
  // The receipt holds no attribution.
  const receiptColumns = (await client.execute('SELECT * FROM public_signup_receipts LIMIT 1')).columns;
  assert.deepEqual([...receiptColumns].sort(), ['counted_on', 'user_id']);
});

test('an account being deleted is never counted', async () => {
  const client = await setup();
  const now = NOW.toISOString();
  await client.execute({ sql: "INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,'deleting',0,?,?)", args: ['gone', now, now] });
  assert.equal(await recordPublicSignup('gone', UNATTRIBUTED_SIGNUP, NOW), false);
  assert.deepEqual(await counts(client), []);
});
