import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createHmac, generateKeyPairSync, randomBytes, verify as verifySignature } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import { createEvent as createH3Event } from 'h3';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import { getDb, setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { userPreferencesSchema } from '../lib/domain/userPreferences';
import { upsertUserPreferences } from '../server/db/repositories/userPreferences';
import { createMediaAccessToken, requireMediaReaderAccess, revokeMediaAccessSession } from '../server/utils/mediaAccess';
import { accountExportDataSchema, safeExportMediaPath } from '../lib/domain/accountExport';
import {
  accountExportDataChunks, createManifest, acquireExportPins, nextAccountExportDataFragment, nextAccountJournalMarkdownFragment, releaseExportPins, renewExportPins,
  type AccountExportDataCursor
} from '../server/db/repositories/accountExports';
import { markOrphanMediaForDeletion, reconcileUnreferencedMedia } from '../server/db/repositories/usage';
import { detachMediaFromDay } from '../server/db/repositories/media';
import { expireAbandonedEventMediaDrafts } from '../server/db/repositories/story';
import { insertActiveMappedWebhookInboxEvent } from '../server/db/repositories/billing';
import {
  acceptAccountDeletion, billingIdentityIsDeletionSuppressed, createDeletionChallenge, ensureVerifiedAccountLifecycle, replayAccountDeletion,
  deletionSuppressedBillingIdentities, claimDeletionVerificationAttempt, verifyDeletionChallenge
} from '../server/db/repositories/accountLifecycle';
import {
  ACCOUNT_DELETION_DATABASE_TABLES, processOneAccountDeletionJob, replayRecordedDeletions,
  resolveSharedDeletionProviderIdentity, retryAccountDeletionJob, setAccountDeletionAppleRevokerForTesting,
  setAccountDeletionRevenueCatDeleterForTesting
} from '../server/utils/accountDeletionJobs';
import { appleSignInConfig, openAppleToken, sealAppleToken, AppleRequestError } from '../server/utils/appleSignIn';
import { createAppleClientSecret } from '../lib/auth/appleClientSecret';
import { saveAppleCredential } from '../server/db/repositories/appleSignIn';
import { chooseMultipartPartSize, processAccountExportJobs, processOneAccountExportJob } from '../server/utils/accountExportJobs';
import { runScheduledMinute } from '../server/utils/scheduledWork';
import { scheduledWorkFailureDiagnostic } from '../server/utils/scheduledWorkFailure';
import {
  getAccountArchiveStorage, setAccountArchiveStorageForTesting, type AccountArchiveStorage
} from '../server/utils/accountArchiveStorage';
import { hasRecentOAuthSignIn, setAccountDeletionClientFactoryForTesting } from '../server/utils/accountDeletionSecurity';
import { combineCrc32, crc32, planZipEntries, zipCentralRecord, zipFooter, zipLocalHeader } from '../lib/archive/zipStore';
import { mediaHeaderMatchesContentType } from '../server/utils/mediaFormatValidation';
import { parseSingleByteRange } from '../lib/http/singleByteRange';
import { assertTrustedMutationOrigin, assertTrustedPublicMutationOrigin } from '../server/utils/mutationOrigin';
import { requireUserId } from '../server/utils/auth';
import { sanitizeSentryEvent, sentryRouteTemplate } from '../lib/observability/sentry-scrub';
import {
  accountClientOperationIsCurrent, currentAccountClientEpoch, invalidateCurrentAccountClientOperations,
  isAuthoritativeMissingAccountError,
  purgeCurrentAccountClientData, redactPrivateNuxtState, shouldPurgeAccountStateKey,
  shouldPurgeAccountStorageKey
} from '../app/utils/accountDeletionClient';
import { parseOwnedOfflineCaptureQueue } from '../app/composables/useMobileNativeContracts';
import {
  ACCOUNT_DATA_DELETION_ENV, ACCOUNT_DATA_EXPORTS_ENV, resolveAccountDataCodeGates
} from '../lib/config/accountDataRuntime';
import accountExportDownloadHandler from '../server/api/account/exports/[id]/download.get';
import { setSupabaseServerAuthForTesting } from './support/supabase-server';
import { setStorageFailureForTesting, storageItemsForTesting } from './support/nuxt-imports';
import { listRecordedDeletions } from '../server/utils/accountDeletionLedger';
import { setBlobUploadPartForTesting } from './support/hub-blob';
import { runOwnedStorageProducer } from '../server/utils/accountStorageProducers';

const ACCOUNT_TABLES = new Set([
  'account_runtime_state', 'account_lifecycle', 'account_export_jobs', 'account_export_artifacts',
  'account_export_entries', 'account_export_generations', 'account_export_parts',
  'account_export_media_pins', 'account_deletion_challenges', 'account_deletion_jobs', 'account_storage_producers'
]);

async function setup() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  await client.execute(`CREATE VIRTUAL TABLE days_fts USING fts5(
    summary, journal_entry, content='days', content_rowid='rowid'
  )`);
  await client.execute(`CREATE TRIGGER account_test_days_fts_insert AFTER INSERT ON days BEGIN
    INSERT INTO days_fts(rowid,summary,journal_entry) VALUES (new.rowid,new.summary,coalesce(new.journal_entry,''));
  END`);
  await client.execute(`CREATE TRIGGER account_test_days_fts_delete AFTER DELETE ON days BEGIN
    INSERT INTO days_fts(days_fts,rowid,summary,journal_entry)
      VALUES ('delete',old.rowid,old.summary,coalesce(old.journal_entry,''));
  END`);
  await client.execute(`CREATE TRIGGER account_test_days_fts_update AFTER UPDATE ON days BEGIN
    INSERT INTO days_fts(days_fts,rowid,summary,journal_entry)
      VALUES ('delete',old.rowid,old.summary,coalesce(old.journal_entry,''));
    INSERT INTO days_fts(rowid,summary,journal_entry) VALUES (new.rowid,new.summary,coalesce(new.journal_entry,''));
  END`);
  await client.execute("INSERT INTO account_runtime_state VALUES (1,1,1,'2026-09-08T00:00:00.000Z')");
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement);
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
  return {
    client,
    close() {
      setDbClientForTesting(null);
      setD1BatchExecutorForTesting(null);
      setAccountArchiveStorageForTesting(null);
      setAccountDeletionClientFactoryForTesting(null);
      setAccountDeletionRevenueCatDeleterForTesting(null);
      setAccountDeletionAppleRevokerForTesting(null);
      setSupabaseServerAuthForTesting(null);
      setBlobUploadPartForTesting(null);
      client.close();
    }
  };
}

async function collectText(chunks: AsyncIterable<string | Uint8Array>) {
  let result = '';
  for await (const chunk of chunks) result += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
  return result;
}

function byteConcat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const value = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    value.set(part, offset);
    offset += part.byteLength;
  }
  return value;
}

function memoryArchiveStorage(initial: Array<[string, Uint8Array]> = [], options: { loseFirstCompletionResponse?: boolean } = {}) {
  const objects = new Map(initial.map(([path, bytes]) => [path, bytes.slice()]));
  const uploads = new Map<string, { pathname: string; parts: Map<number, Uint8Array> }>();
  const writtenPaths: string[] = [];
  let uploadSequence = 0;
  let loseCompletionResponse = Boolean(options.loseFirstCompletionResponse);
  let largestRead = 0;
  const storage: AccountArchiveStorage = {
    async put(pathname, chunks) {
      writtenPaths.push(pathname);
      const parts: Uint8Array[] = [];
      for await (const chunk of chunks) parts.push(chunk.slice());
      const bytes = byteConcat(parts);
      objects.set(pathname, bytes);
      return { size: bytes.byteLength, contentType: 'application/octet-stream' };
    },
    async head(pathname) {
      const value = objects.get(pathname);
      return value ? { size: value.byteLength, contentType: 'application/octet-stream' } : null;
    },
    async readRange(pathname, offset, length) {
      largestRead = Math.max(largestRead, length);
      const value = objects.get(pathname);
      return value && offset + length <= value.byteLength ? value.slice(offset, offset + length) : null;
    },
    async delete(pathname) { objects.delete(pathname); },
    async listPrefix(prefix, _cursor, limit = 100) {
      return { paths: [...objects.keys()].filter(path => path.startsWith(prefix)).slice(0, limit), cursor: null };
    },
    async createMultipart(pathname) {
      const uploadId = `upload-${++uploadSequence}`;
      uploads.set(uploadId, { pathname, parts: new Map() });
      return uploadId;
    },
    async uploadPart(pathname, uploadId, partNumber, chunks, byteSize) {
      const upload = uploads.get(uploadId);
      assert.equal(upload?.pathname, pathname);
      const parts: Uint8Array[] = [];
      for await (const chunk of chunks) parts.push(chunk.slice());
      const bytes = byteConcat(parts);
      assert.equal(bytes.byteLength, byteSize);
      upload!.parts.set(partNumber, bytes);
      return { partNumber, etag: `${uploadId}-${partNumber}` };
    },
    async completeMultipart(pathname, uploadId, parts) {
      const upload = uploads.get(uploadId);
      assert.equal(upload?.pathname, pathname);
      objects.set(pathname, byteConcat(parts.map(part => upload!.parts.get(part.partNumber)!)));
      uploads.delete(uploadId);
      if (loseCompletionResponse) {
        loseCompletionResponse = false;
        throw new Error('simulated lost completion response');
      }
    },
    async abortMultipart(_pathname, uploadId) { uploads.delete(uploadId); }
  };
  return { storage, objects, uploads, writtenPaths, largestRead: () => largestRead };
}

test('account-data migrations match reset columns and install lifecycle invariants', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    for (const [name, definition] of Object.entries(expectedSchema)) {
      if (ACCOUNT_TABLES.has(name) || name === 'media') continue;
      await client.execute(definition.createSql);
    }
    await client.execute(`CREATE TABLE user_preferences (
      user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL
    )`);
    await client.execute("INSERT INTO user_preferences VALUES ('legacy-pref','{}','2026-09-07T00:00:00.000Z')");
    await client.execute(`INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
      VALUES ('legacy-day','2026-09-07','history',NULL,'neutral','2026-09-07T00:00:00.000Z','2026-09-07T00:00:00.000Z')`);
    await client.execute(`CREATE TABLE media (
      user_id TEXT NOT NULL,id TEXT NOT NULL,media_kind TEXT NOT NULL DEFAULT 'image',
      original_pathname TEXT NOT NULL,thumb_pathname TEXT NOT NULL,original_content_type TEXT NOT NULL,
      thumb_content_type TEXT NOT NULL,original_bytes INTEGER,thumb_bytes INTEGER,original_width INTEGER,
      original_height INTEGER,thumb_width INTEGER,thumb_height INTEGER,duration_ms INTEGER,poster_time_ms INTEGER,
      source TEXT NOT NULL,original_filename TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id,id)
    )`);
    await client.executeMultiple(readFileSync(
      resolve(process.cwd(), 'server/db/migrations/0030_account_data_lifecycle.sql'), 'utf8'
    ));
    await client.executeMultiple(readFileSync(
      resolve(process.cwd(), 'server/db/migrations/0031_export_reliability.sql'), 'utf8'
    ));
    await client.executeMultiple(readFileSync(
      resolve(process.cwd(), 'server/db/migrations/0032_storage_producers.sql'), 'utf8'
    ));
    await client.executeMultiple(readFileSync(
      resolve(process.cwd(), 'server/db/migrations/0060_media_original_normalization.sql'), 'utf8'
    ));
    for (const name of ACCOUNT_TABLES) {
      const columns = await client.execute(`PRAGMA table_info(${name})`);
      assert.deepEqual(columns.rows.map(row => row.name), expectedSchema[name as keyof typeof expectedSchema].columns);
    }
    const mediaColumns = await client.execute('PRAGMA table_info(media)');
    assert.deepEqual(mediaColumns.rows.map(row => row.name), expectedSchema.media.columns);
    const roles = await client.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='media_storage_objects'");
    assert.match(String(roles.rows[0]?.sql), /'original','display','preview'/);
    const runtime = await client.execute('SELECT * FROM account_runtime_state WHERE id=1');
    assert.equal(runtime.rows[0]?.export_requests_enabled, 0);
    const initialized = await client.execute("SELECT user_id FROM account_lifecycle ORDER BY user_id");
    assert.deepEqual(initialized.rows.map(row => row.user_id), ['legacy-day', 'legacy-pref']);

    const now = '2026-09-08T00:00:00.000Z';
    await client.execute({ sql: 'INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,\'active\',0,?,?)', args: ['u1', now, now] });
    await client.execute({ sql: 'INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at) VALUES (?,\'2026-09-08\',\'x\',NULL,\'neutral\',?,?)', args: ['u1', now, now] });
    const revision = await client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='u1'");
    assert.equal(revision.rows[0]?.content_revision, 1);
    await client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,created_at,updated_at)
        VALUES ('schema-export','u1','schema-request','preparing','snapshot',1,0,?,0,0,0,?,?)`,
      args: [now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO account_export_generations(job_id,generation,progress_at,scratch_expires_at,created_at)
        VALUES ('schema-export',1,?,?,?)`, args: [now, now, now]
    });
    await assert.rejects(client.execute({
      sql: `INSERT INTO account_export_entries(job_id,generation,entry_index,path,byte_size,crc32,
        local_offset,central_offset,source_kind,source_ref,created_at)
        VALUES ('schema-export',1,0,'bad',-1,0,0,0,'artifact','bad',?)`, args: [now]
    }), /CHECK constraint failed/);
    await client.execute({
      sql: `INSERT INTO account_export_entries(job_id,generation,entry_index,path,byte_size,crc32,
        local_offset,central_offset,source_kind,source_ref,created_at)
        VALUES ('schema-export',1,0,'data.json',1,0,0,0,'artifact','data.json',?)`, args: [now]
    });
    await client.execute("DELETE FROM account_export_generations WHERE job_id='schema-export' AND generation=1");
    assert.equal((await client.execute(
      "SELECT count(*) AS n FROM account_export_entries WHERE job_id='schema-export'"
    )).rows[0]?.n, 0);
    await client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='u1'");
    await assert.rejects(
      client.execute({ sql: 'UPDATE days SET summary=\'late\' WHERE user_id=?', args: ['u1'] }),
      /account_inactive/
    );
    await assert.rejects(
      client.execute("INSERT INTO story_mutation_versions(user_id,version) VALUES ('u1',1)"),
      /account_inactive/
    );
  } finally {
    client.close();
  }
});

test('v5 migration resets only in-flight exports and preserves historical archives and recovery identities', async () => {
  const state = await setup();
  try {
    const now = '2026-09-08T01:02:03.000Z';
    const cases = [
      ['snapshot', 'preparing', 'snapshot'], ['archive', 'preparing', 'archive'],
      ['ready', 'ready', 'finalize'], ['queued', 'queued', 'snapshot'],
      ['failed', 'failed', 'cleanup'], ['expired', 'expired', 'cleanup']
    ];
    for (const [id, status, phase] of cases) {
      await state.client.execute({
        sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
          snapshot_cursor_json,archive_pathname,multipart_upload_id,lease_token,lease_expires_at,generated_at,created_at,updated_at)
          VALUES (?,?,?, ?,?,2,2,'{"document":"data","state":{"section":"plans"}}',?,?,'old-lease',?,?,?,?)`,
        args: [id!, id!, id!, status!, phase!, `archives/${id}.zip`, `upload-${id}`, now, now, now, now]
      });
    }
    const before = (await state.client.execute('SELECT * FROM account_export_jobs ORDER BY id')).rows;
    const migration = readFileSync(resolve(process.cwd(), 'server/db/migrations/0044_account_export_v5_reset.sql'), 'utf8');
    await state.client.executeMultiple(migration);
    const after = (await state.client.execute('SELECT * FROM account_export_jobs ORDER BY id')).rows;
    for (let i = 0; i < before.length; i++) {
      const original = before[i]!, current = after[i]!;
      if (original.state !== 'preparing') {
        assert.deepEqual(current, original);
        continue;
      }
      assert.equal(current.phase, 'snapshot');
      assert.equal(current.snapshot_cursor_json, '{"document":"reset"}');
      assert.equal(current.capture_attempts, 0);
      assert.equal(current.lease_token, null);
      assert.equal(current.lease_expires_at, null);
      for (const key of ['generation', 'archive_pathname', 'multipart_upload_id', 'generated_at']) {
        assert.equal(current[key], original[key], `${key} is needed for exact cleanup`);
      }
    }
    await state.client.executeMultiple(migration);
    assert.equal((await state.client.execute({
      sql: 'SELECT count(*) AS n FROM account_export_jobs WHERE snapshot_cursor_json=?',
      args: ['{"document":"reset"}']
    })).rows[0]!.n, 2);
  } finally { state.close(); }
});

test('canonical export maps explicit DTOs, originals, unresolved references, pins and revisions', async () => {
  const state = await setup();
  try {
    const { client } = state;
    const now = '2026-09-08T01:02:03.000Z';
    const prefs = userPreferencesSchema.parse({
      displayName: 'A <User>', journalFont: 'georgia', journalFontSizeWeb: 20, journalFontSizeMobile: 18,
      mobileJournalCardStatusColoringMode: 'dots', storyCardAccentMode: 'none', mobileStoryProgressMode: 'year'
    });
    await client.execute({ sql: 'INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,\'active\',0,?,?)', args: ['u1', now, now] });
    await client.execute({ sql: 'INSERT INTO user_preferences(user_id,prefs,updated_at) VALUES (?,?,?)', args: ['u1', JSON.stringify(prefs), now] });
    await client.execute({
      sql: `INSERT INTO analytics_consent(user_id,state,revision,decided_at,source,created_at,updated_at)
        VALUES ('u1','denied',2,?,'account',?,?)`, args: [now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO account_analytics_measurement(user_id,consent_revision,observed_from_at,acquisition_source,created_at,updated_at)
        VALUES ('u1',2,?,'private-acquisition-code',?,?)`, args: [now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,status_selections_json,tag_ids_json,created_at,updated_at)
        VALUES ('u1','2026-09-07','Résumé','<script>never</script>','green','{"missing":"option"}','["missing-tag"]',?,?)`,
      args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('o','u1','users/u1/media/m1/original.jpg','m1','original',3,'stored',?,?),
               ('p','u1','users/u1/media/m1/thumb.jpg','m1','preview',3,'stored',?,?)`,
      args: [now, now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
        original_content_type,thumb_content_type,original_bytes,thumb_bytes,source,original_filename,created_at,updated_at)
        VALUES ('u1','m1','image','source-preserved','users/u1/media/m1/original.jpg','users/u1/media/m1/thumb.jpg',
          'image/jpeg','image/jpeg',3,3,'desktop','résumé.jpg',?,?)`, args: [now, now]
    });
    await client.execute({ sql: "INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at) VALUES ('u1','2026-09-07','m1',0,?)", args: [now] });
    // A video stored faststart is labelled container-normalized (export v9).
    await client.execute({
      sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('o2','u1','users/u1/media/m2/original.mp4','m2','original',3,'stored',?,?),
               ('p2','u1','users/u1/media/m2/thumb.jpg','m2','preview',3,'stored',?,?)`,
      args: [now, now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_normalization,original_pathname,thumb_pathname,
        original_content_type,thumb_content_type,original_bytes,thumb_bytes,duration_ms,source,created_at,updated_at)
        VALUES ('u1','m2','video','source-preserved','mp4-faststart','users/u1/media/m2/original.mp4','users/u1/media/m2/thumb.jpg',
          'video/mp4','image/jpeg',3,3,1000,'phone',?,?)`, args: [now, now]
    });
    await client.execute({ sql: "INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at) VALUES ('u1','2026-09-07','m2',1,?)", args: [now] });
    await client.execute({
      sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('draft-o','u1','users/u1/media/draft-only/original.jpg','draft-only','original',3,'stored',?,?),
               ('draft-p','u1','users/u1/media/draft-only/thumb.jpg','draft-only','preview',3,'stored',?,?)`,
      args: [now, now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
        original_content_type,thumb_content_type,original_bytes,thumb_bytes,source,created_at,updated_at)
        VALUES ('u1','draft-only','image','source-preserved','users/u1/media/draft-only/original.jpg',
          'users/u1/media/draft-only/thumb.jpg','image/jpeg','image/jpeg',3,3,'phone',?,?)`,
      args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO story_event_media_drafts(user_id,draft_id,media_id,sort_order,created_at)
        VALUES ('u1','draft-1','draft-only',0,?)`, args: [now]
    });
    await client.execute({
      sql: `INSERT INTO habits(id,title,start_date,description,missed_entry_mode,sort_order,created_at,updated_at,user_id,current_config_id)
        VALUES ('h1','Count carefully','2026-01-01','Pagination fixture','neutral',0,?,?,'u1','c100')`,
      args: [now, now]
    });
    await client.batch(Array.from({ length: 101 }, (_, index) => ({
      sql: `INSERT INTO habit_config_versions(id,user_id,habit_id,effective_from,tracking_mode,direction,
        boolean_once_per_day,custom_count_label,created_at,updated_at)
        VALUES (?,'u1','h1','2026-01-01','boolean','at-least',0,0,?,?)`,
      args: [`c${String(index).padStart(3, '0')}`, now, now]
    })) as any, 'write');
    await client.execute({
      sql: 'UPDATE habits SET archive_periods_json = ? WHERE user_id = ? AND id = ?',
      args: [JSON.stringify([{
        startedAt: '2026-05-01T12:00:00.000Z', startDate: '2026-05-01',
        endedAt: '2026-05-09T12:00:00.000Z', endDate: '2026-05-09'
      }]), 'u1', 'h1']
    });
    await client.batch(Array.from({ length: 101 }, (_, index) => ({
      sql: `INSERT INTO habit_entries(id,user_id,habit_id,entry_date,value_count,note,created_at,updated_at)
        VALUES (?,'u1','h1',?,?,?,?,?)`,
      args: [`e${String(index).padStart(3, '0')}`, new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
        index === 0 ? 0 : null, index === 0 ? '' : null, now, now]
    })) as any, 'write');
    await client.execute({
      sql: `INSERT INTO story_phases(id,user_id,title,start_date,start_date_precision,
        end_date,end_date_precision,category_id,color_key,description,sort_order,created_at,updated_at)
        VALUES ('phase-1','u1','Open chapter','2001-01-01','month',NULL,NULL,'missing-category','violet',NULL,0,?,?)`,
      args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,
        category,category_id,color_key,description,phase_id,created_at,updated_at)
        VALUES ('event-1','u1','Milestone','2005-06-01','month','legacy','missing-category',NULL,NULL,'phase-1',?,?)`,
      args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO story_plans(id,user_id,title,target_date,status,color_key,description,created_at,updated_at)
        VALUES ('plan-1','u1','Someday',NULL,'planned',NULL,NULL,?,?)`, args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO reminder_account_settings(user_id,delivery_opt_in,timezone,photo_previews_enabled,created_at,updated_at)
        VALUES ('u1',1,'Asia/Kolkata',1,?,?)`, args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO reminder_schedules(id,user_id,kind,title,destination,time,days_of_week,timezone,enabled,
        paused_due_to_downgrade,revision,next_due_utc,created_at,updated_at)
        VALUES ('schedule-1','u1','checkin','Reflect','home','20:00','[1,3]','Asia/Kolkata',0,1,1,?, ?,?)`,
      args: [now, now, now]
    });

    await client.execute({
      sql: `INSERT INTO reminder_schedules(id,user_id,kind,habit_id,destination,time,days_of_week,habit_reminder_mode,timezone,enabled,
        revision,next_due_utc,created_at,updated_at)
        VALUES ('schedule-2','u1','habit','h1','habits','20:30','[1]','when_due','Asia/Kolkata',0,1,?,?,?)`,
      args: [now, now, now]
    });
    const text = await collectText(accountExportDataChunks('u1', now));
    const data = accountExportDataSchema.parse(JSON.parse(text));
    assert.equal(data.profile.displayName, 'A <User>');
    assert.deepEqual(data.journalEntries[0]?.unresolvedStatusReferences, ['missing:option']);
    assert.deepEqual(data.journalEntries[0]?.unresolvedTagIds, ['missing-tag']);
    assert.equal(data.media[0]?.path, safeExportMediaPath('m1', 'image/jpeg'));
    assert.equal(data.media[0]?.path.endsWith('.jpg'), true);
    assert.equal(data.media[0]?.originalFidelity, 'source-preserved');
    assert.equal(data.media[1]?.originalFidelity, 'container-normalized');
    assert.deepEqual(data.media.map(item => item.id), ['m1', 'm2']);
    assert.equal(data.habits[0]?.configurations.length, 101);
    assert.equal(data.habits[0]?.entries.length, 101);
    assert.equal(data.habits[0]?.entries[0]?.valueCount, 0);
    assert.equal(data.habits[0]?.entries[1]?.valueCount, null);
    assert.deepEqual(data.habits[0]?.archivePeriods, [{
      startedAt: '2026-05-01T12:00:00.000Z', startDate: '2026-05-01',
      endedAt: '2026-05-09T12:00:00.000Z', endDate: '2026-05-09'
    }]);
    assert.equal(data.story.phases[0]?.endDate, null);
    assert.equal(data.story.phases[0]?.categoryUnresolved, true);
    assert.equal(data.story.events[0]?.datePrecision, 'month');
    assert.equal('plans' in data.story, false);
    assert.equal(data.settings.journal.font, 'georgia');
    assert.equal(data.settings.journal.fontSizeWeb, 20);
    assert.equal(data.settings.journal.fontSizeMobile, 18);
    assert.equal(data.settings.journal.mobileStatusColoringMode, 'dots');
    assert.equal(data.settings.story.cardAccentMode, 'none');
    assert.equal(data.settings.story.mobileProgressMode, 'year');
    assert.equal('activationMeasurement' in data.privacy!, false);
    assert.equal(text.includes('private-acquisition-code'), false);
    assert.equal(data.privacy!.optionalUsageAnalytics.state, 'denied');
    assert.equal('contextualOfferState' in data.settings.reminders.account!, false);
    assert.equal(data.settings.reminders.account!.photoPreviewsEnabled, true);
    let cursor: AccountExportDataCursor | null = { section: 'header' };
    let resumedText = '';
    while (cursor) {
      const result = await nextAccountExportDataFragment('u1', now, cursor);
      resumedText += result.fragment;
      cursor = result.next;
    }
    assert.deepEqual(accountExportDataSchema.parse(JSON.parse(resumedText)), data);
    const manifest = await createManifest('u1', { exportId: 'example', generatedAt: now, snapshotAt: now });
    assert.deepEqual(manifest.counts, {
      journalEntries: data.journalEntries.length, habits: data.habits.length,
      habitConfigurations: data.habits.reduce((n, habit) => n + habit.configurations.length, 0),
      habitEntries: data.habits.reduce((n, habit) => n + habit.entries.length, 0),
      phases: data.story.phases.length, events: data.story.events.length, media: data.media.length,
      journalStatusGroups: data.metadata.journalStatusGroups.length, journalTags: data.metadata.journalTags.length,
      storyCategories: data.metadata.storyCategories.length, reminderSchedules: data.settings.reminders.schedules.length
    });
    assert.equal(manifest.mediaFiles, data.media.length);
    assert.equal(data.settings.reminders.schedules[0]?.pausedDueToDowngrade, true);
    assert.equal(data.settings.reminders.schedules[0]?.habitReminderMode, 'selected_days');
    assert.equal(data.settings.reminders.schedules[1]?.habitReminderMode, 'when_due');
    assert.deepEqual(data.settings.reminders.schedules[1]?.daysOfWeek, [1]);
    assert.equal('prefs' in data.settings, false);
    const configPage = await nextAccountExportDataFragment('u1', now, {
      section: 'habit-configurations', habitId: 'h1', habitCursor: 'h1', cursor: null, first: true
    });
    assert.equal(JSON.parse(`[${configPage.fragment}]`).length, 25);
    assert.deepEqual(configPage.next, {
      section: 'habit-configurations', habitId: 'h1', habitCursor: 'h1',
      cursor: { first: '2026-01-01', id: 'c024' }, first: false
    });
    const historyPage = await nextAccountExportDataFragment('u1', now, {
      section: 'habit-entries', habitId: 'h1', habitCursor: 'h1', cursor: null, first: true
    });
    assert.equal(JSON.parse(`[${historyPage.fragment}]`).length, 25);
    assert.deepEqual(historyPage.next, {
      section: 'habit-entries', habitId: 'h1', habitCursor: 'h1',
      cursor: { first: '2026-01-25', id: 'e024' }, first: false
    });
    await assert.rejects(client.execute({
      sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('duplicate-role','u1','users/u1/media/m1/other.jpg','m1','original',3,'stored',?,?)`,
      args: [now, now]
    }), /media_role_already_allocated/);

    await client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,generated_at,
        progress_entries,progress_bytes,attempts,created_at,updated_at)
        VALUES ('e1','u1','r1','preparing','snapshot',1,0,?,0,0,0,?,?)`, args: [now, now, now]
    });
    const job = (await client.execute("SELECT * FROM account_export_jobs WHERE id='e1'")).rows[0] as any;
    const drizzleJob = { ...job, userId: 'u1', generation: 1, id: 'e1' } as any;
    const pinExpiry = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();
    const renewedPinExpiry = new Date(Date.now() + 8 * 24 * 60 * 60_000).toISOString();
    await acquireExportPins(drizzleJob, pinExpiry);
    assert.equal((await client.execute("SELECT count(*) AS n FROM account_export_media_pins")).rows[0]?.n, 2, 'both exported media (m1, m2)');
    await renewExportPins('e1', 1, renewedPinExpiry);
    assert.equal((await client.execute(
      "SELECT expires_at FROM account_export_media_pins WHERE job_id='e1' AND generation=1"
    )).rows[0]?.expires_at, renewedPinExpiry);
    await assert.rejects(
      client.execute("UPDATE media_storage_objects SET status='pending_delete' WHERE pathname='users/u1/media/m1/original.jpg'"),
      /export_media_pinned/
    );
    await client.execute("DELETE FROM day_media WHERE user_id='u1' AND media_id='m1'");
    assert.equal(await markOrphanMediaForDeletion('u1', 'm1'), null);
    await releaseExportPins('e1', 1);
    const released = await client.execute("SELECT role,status FROM media_storage_objects WHERE media_id='m1' ORDER BY role");
    assert.deepEqual(released.rows.map(row => [row.role, row.status]), [
      ['original', 'pending_delete'], ['preview', 'pending_delete']
    ]);
    assert.equal((await client.execute("SELECT count(*) AS n FROM media WHERE id='m1'")).rows[0]?.n, 0);
    const revision = await client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='u1'");
    assert.ok(Number(revision.rows[0]?.content_revision) >= 4);
  } finally {
    state.close();
  }
});

test('snapshot fragments cap every page at 25 rows and preserve cursor order', async () => {
  const state = await setup();
  try {
    const now = '2026-09-08T00:00:00.000Z';
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now]
    });
    await state.client.batch(Array.from({ length: 101 }, (_, index) => ({
      sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,category,created_at,updated_at)
        VALUES (?,'u1',?,'2026-09-08','day','none',?,?)`,
      args: [`event-${String(index).padStart(3, '0')}`, `Event ${index}`, now, now]
    })) as any, 'write');

    let cursor: AccountExportDataCursor | null = { section: 'events', cursor: null, first: true };
    const ids: string[] = [];
    while (cursor?.section === 'events') {
      const result = await nextAccountExportDataFragment('u1', now, cursor);
      assert.ok(new TextEncoder().encode(result.fragment).byteLength <= 2 * 1024 * 1024);
      const suffix = result.next?.section === 'media' ? ']},"media":[' : '';
      const values = suffix ? result.fragment.slice(0, -suffix.length) : result.fragment;
      const page = JSON.parse(`[${values.replace(/^,/, '')}]`) as Array<{ id: string }>;
      assert.ok(page.length <= 25);
      ids.push(...page.map(item => item.id));
      cursor = result.next;
    }
    assert.deepEqual(ids, Array.from({ length: 101 }, (_, index) => `event-${String(index).padStart(3, '0')}`));

    await state.client.execute({
      sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,category,description,created_at,updated_at)
        VALUES ('event-oversized','u1','Oversized','2026-09-08','day','none',?, ?,?)`,
      args: ['x'.repeat(2 * 1024 * 1024), now, now]
    });
    await assert.rejects(
      nextAccountExportDataFragment('u1', now, {
        section: 'events', cursor: 'event-100', first: false
      }),
      /export_row_too_large/
    );
  } finally {
    state.close();
  }
});

test('journal capture reads relationships per page rather than per entry', async () => {
  const state = await setup();
  try {
    const now = new Date().toISOString();
    await state.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES ('u1','active',0,?,?)`, args: [now, now] });
    await state.client.batch(Array.from({ length: 26 }, (_, index) => ({
      sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
        VALUES ('u1',?,'Saved day','Journal text','neutral',?,?)`,
      args: [`2026-09-${String(index + 1).padStart(2, '0')}`, now, now]
    })), 'write');
    const queries: string[] = [];
    setDbClientForTesting(drizzle(state.client, { schema, logger: { logQuery: query => { queries.push(query); } } }) as any);
    const data = await nextAccountExportDataFragment('u1', now, { section: 'journal', cursor: null, first: true });
    assert.equal(JSON.parse(`[${data.fragment}]`).length, 25);
    assert.equal(queries.length, 4); // preferences + days + both relationship pages
    assert.equal(queries.filter(query => query.includes('from "day_media"')).length, 1);
    assert.equal(queries.filter(query => query.includes('from "day_habits"')).length, 1);
    queries.length = 0;
    const markdown = await nextAccountJournalMarkdownFragment('u1', null, true);
    assert.equal(markdown.nextCursor, '2026-09-25');
    assert.equal(markdown.done, false);
    assert.equal(queries.length, 4);
    assert.equal((markdown.fragment.match(/^## /gm) ?? []).length, 25);
  } finally { state.close(); }
});

test('scheduled export run yields at its deadline and resumes committed progress on the next run', async (context) => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  const originalNow = Date.now;
  let elapsed = 0;
  context.mock.method(Date, 'now', () => originalNow() + elapsed);
  setAccountArchiveStorageForTesting({
    ...memory.storage,
    async put(...args) {
      const result = await memory.storage.put(...args);
      elapsed = 21_000;
      return result;
    }
  });
  try {
    const now = new Date().toISOString();
    await state.client.batch([
      { sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
          VALUES ('u1','active',0,?,?)`, args: [now, now] },
      { sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generated_at,created_at,updated_at)
          VALUES ('budget','u1','budget','queued','snapshot',?,?,?)`, args: [now, now, now] }
    ], 'write');
    assert.deepEqual(await processAccountExportJobs(), { processed: 1 });
    const paused = (await state.client.execute("SELECT state,lease_token,progress_entries FROM account_export_jobs WHERE id='budget'")).rows[0]!;
    assert.equal(paused.state, 'preparing');
    assert.equal(paused.lease_token, null);
    assert.equal(paused.progress_entries, 1);
    context.mock.restoreAll();
    setAccountArchiveStorageForTesting(memory.storage);
    await processAccountExportJobs();
    assert.equal((await state.client.execute("SELECT state FROM account_export_jobs WHERE id='budget'")).rows[0]?.state, 'ready');
  } finally { context.mock.restoreAll(); state.close(); }
});

test('export claim failures report a safe database cause and resume on the next cron', async (context) => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  setAccountArchiveStorageForTesting(memory.storage);
  const logged: unknown[][] = [];
  const db = getDb() as any;
  const originalSelect = db.select;
  try {
    const now = new Date().toISOString();
    await state.client.batch([
      { sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
          VALUES ('u1','active',0,?,?)`, args: [now, now] },
      { sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generated_at,created_at,updated_at)
          VALUES ('claim-failure','u1','claim-failure','queued','snapshot',?,?,?)`, args: [now, now, now] }
    ], 'write');
    context.mock.method(console, 'error', (...args: unknown[]) => { logged.push(args); });
    context.mock.method(db, 'select', (...args: unknown[]) => {
      const builder = originalSelect.apply(db, args);
      const originalFrom = builder.from.bind(builder);
      builder.from = (table: unknown) => {
        if (table === schema.accountExportJobs) {
          throw new Error('Failed query SELECT private_content WHERE user=private-canary', {
            cause: new Error('D1_ERROR: transient provider failure private-canary')
          });
        }
        return originalFrom(table);
      };
      return builder;
    });
    await runScheduledMinute();
    const exportLogs = logged.filter(args => (args[1] as any)?.task === 'exports');
    assert.deepEqual(exportLogs, [[
      '[scheduled-work] task_failed', { task: 'exports', stage: 'claim', reason: 'database_failure' }
    ]]);
    assert.doesNotMatch(JSON.stringify(logged), /private-canary|SELECT|private_content/);
    const pending = (await state.client.execute(
      "SELECT state,attempts,lease_token FROM account_export_jobs WHERE id='claim-failure'"
    )).rows[0]!;
    assert.deepEqual([pending.state, pending.attempts, pending.lease_token], ['queued', 0, null]);
    context.mock.restoreAll();
    await runScheduledMinute();
    assert.equal((await state.client.execute(
      "SELECT state FROM account_export_jobs WHERE id='claim-failure'"
    )).rows[0]?.state, 'ready');
  } finally { context.mock.restoreAll(); state.close(); }
});

test('a failed export failure-checkpoint preserves both safe causes and lease recovery', async (context) => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  const db = getDb() as any;
  const originalUpdate = db.update;
  setAccountArchiveStorageForTesting({
    ...memory.storage,
    async put() { throw new Error('archive_storage_timeout:put private-canary'); }
  });
  try {
    const now = new Date().toISOString();
    await state.client.batch([
      { sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
          VALUES ('u1','active',0,?,?)`, args: [now, now] },
      { sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generated_at,created_at,updated_at)
          VALUES ('checkpoint-failure','u1','checkpoint-failure','queued','snapshot',?,?,?)`, args: [now, now, now] }
    ], 'write');
    context.mock.method(db, 'update', (...args: unknown[]) => {
      const builder = originalUpdate.apply(db, args);
      if (args[0] !== schema.accountExportJobs) return builder;
      const originalSet = builder.set.bind(builder);
      builder.set = (values: Record<string, unknown>) => {
        const query = originalSet(values);
        if ('attempts' in values) {
          query.run = async () => { throw new Error('D1_ERROR: checkpoint failure private-canary'); };
        }
        return query;
      };
      return builder;
    });
    await assert.rejects(processOneAccountExportJob(), (error: unknown) => {
      const diagnostic = scheduledWorkFailureDiagnostic(error);
      assert.deepEqual(diagnostic, {
        stage: 'failure_checkpoint', reason: 'database_failure', workStage: 'process', workReason: 'storage_timeout'
      });
      assert.doesNotMatch(JSON.stringify(diagnostic), /private-canary/);
      return true;
    });
    const pending = (await state.client.execute(
      "SELECT state,attempts,lease_token FROM account_export_jobs WHERE id='checkpoint-failure'"
    )).rows[0]!;
    assert.equal(pending.state, 'preparing');
    assert.equal(pending.attempts, 0);
    assert.ok(pending.lease_token, 'failed checkpoint must not pretend that its lease was released');
    context.mock.restoreAll();
    setAccountArchiveStorageForTesting(memory.storage);
    await state.client.execute("UPDATE account_export_jobs SET lease_expires_at='2026-01-01' WHERE id='checkpoint-failure'");
    await processAccountExportJobs();
    assert.equal((await state.client.execute(
      "SELECT state FROM account_export_jobs WHERE id='checkpoint-failure'"
    )).rows[0]?.state, 'ready');
  } finally { context.mock.restoreAll(); state.close(); }
});

test('scheduled failure diagnostics omit unknown private errors and bound cyclic causes', () => {
  const privateError = new Error('private-canary: journal text and token');
  (privateError as any).cause = privateError;
  assert.deepEqual(scheduledWorkFailureDiagnostic(privateError), { reason: 'unexpected_failure' });
  assert.deepEqual(scheduledWorkFailureDiagnostic('private-canary'), { reason: 'unexpected_failure' });
});

test('native R2 multipart upload uses a fixed-length stream without staging the part', async () => {
  const state = await setup();
  await state.client.execute("INSERT INTO account_lifecycle VALUES ('u1','active',0,NULL,NULL,'now','now')");
  const scope = globalThis as any;
  const previousBucket = scope.BLOB;
  const previousFixedLengthStream = scope.FixedLengthStream;
  let expectedLength: number | null = null;
  let fixedReadable: ReadableStream<Uint8Array> | null = null;
  let uploaded = new Uint8Array();
  class TestFixedLengthStream {
    readable: ReadableStream<Uint8Array>;
    writable: WritableStream<Uint8Array>;
    constructor(length: number) {
      expectedLength = length;
      const stream = new TransformStream<Uint8Array, Uint8Array>();
      this.readable = stream.readable;
      this.writable = stream.writable;
      fixedReadable = this.readable;
    }
  }
  scope.FixedLengthStream = TestFixedLengthStream;
  scope.BLOB = {
    resumeMultipartUpload() {
      return {
        async uploadPart(_partNumber: number, body: ReadableStream<Uint8Array>) {
          assert.equal(body, fixedReadable);
          uploaded = new Uint8Array(await new Response(body).arrayBuffer());
          return { etag: 'fixed-etag' };
        }
      };
    }
  };
  setAccountArchiveStorageForTesting(null);
  try {
    async function* chunks() {
      yield new Uint8Array([1, 2]);
      yield new Uint8Array([3, 4, 5]);
    }
    const part = await getAccountArchiveStorage().uploadPart('account-exports/users/u1/archive.zip', 'upload', 1, chunks(), 5);
    assert.equal(expectedLength, 5);
    assert.deepEqual([...uploaded], [1, 2, 3, 4, 5]);
    assert.deepEqual(part, { partNumber: 1, etag: 'fixed-etag' });
  } finally {
    if (previousBucket === undefined) delete scope.BLOB;
    else scope.BLOB = previousBucket;
    if (previousFixedLengthStream === undefined) delete scope.FixedLengthStream;
    else scope.FixedLengthStream = previousFixedLengthStream;
    state.close();
  }
});

test('installed workerd R2 accepts a fixed-length streamed multipart upload', () => {
  const script = String.raw`
    const { createRequire } = require('node:module');
    const nestedRequire = createRequire(require.resolve('wrangler'));
    const miniflare = nestedRequire('miniflare');
    const { Miniflare } = miniflare;
    // Miniflare 5 (Wrangler >= 4.118) takes a new options shape; convert the v4 one.
    const toOptions = miniflare.convertV4MiniflareOptions ?? ((options) => options);
    (async () => {
      const runtime = new Miniflare(toOptions({
        modules: true,
        r2Buckets: ['BLOB'],
        script: 'export default { async fetch(request, env) {' +
          'const upload = await env.BLOB.createMultipartUpload("smoke");' +
          'const stream = new FixedLengthStream(3);' +
          'const writer = stream.writable.getWriter();' +
          'const writing = (async () => {' +
            'await writer.write(new Uint8Array([1, 2, 3]));' +
            'await writer.close();' +
          '})();' +
          'const part = await upload.uploadPart(1, stream.readable);' +
          'await writing;' +
          'await upload.complete([part]);' +
          'const object = await env.BLOB.get("smoke");' +
          'return new Response(object.body);' +
        '} }'
      }));
      const response = await runtime.dispatchFetch('https://test.invalid');
      const bytes = new Uint8Array(await response.arrayBuffer());
      process.stdout.write(Buffer.from(bytes).toString('hex'));
      await runtime.dispose();
    })().catch((error) => { console.error(error); process.exit(1); });
  `;
  assert.equal(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }), '010203');
});

test('remote multipart adapter rejects streamed part underflow and overrun', async () => {
  const state = await setup();
  await state.client.execute("INSERT INTO account_lifecycle VALUES ('u1','active',0,NULL,NULL,'now','now')");
  const scope = globalThis as any;
  const previousBucket = scope.BLOB;
  delete scope.BLOB;
  setAccountArchiveStorageForTesting(null);
  setBlobUploadPartForTesting(async (_partNumber, value: any) => {
    await new Response(value).arrayBuffer();
    return { etag: 'remote-etag' };
  });
  try {
    async function* underflow() { yield new Uint8Array([1, 2]); }
    await assert.rejects(
      getAccountArchiveStorage().uploadPart('account-exports/users/u1/archive.zip', 'upload', 1, underflow(), 3),
      /archive_source_size_mismatch/
    );
    async function* overrun() { yield new Uint8Array([1, 2, 3, 4]); }
    await assert.rejects(
      getAccountArchiveStorage().uploadPart('account-exports/users/u1/archive.zip', 'upload', 1, overrun(), 3),
      /archive_source_size_mismatch/
    );
  } finally {
    setBlobUploadPartForTesting(null);
    if (previousBucket === undefined) delete scope.BLOB;
    else scope.BLOB = previousBucket;
    state.close();
  }
});

test('archive range reads enforce exact bounded bodies and cancellation', async () => {
  const scope = globalThis as any;
  const previousBucket = scope.BLOB;
  setAccountArchiveStorageForTesting(null);
  try {
    scope.BLOB = {
      async get() {
        return {
          body: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array([1, 2, 3]));
              controller.close();
            }
          }),
          httpMetadata: { contentType: 'application/octet-stream' }
        };
      }
    };
    assert.deepEqual(
      await getAccountArchiveStorage().readRange('bounded', 0, 3),
      new Uint8Array([1, 2, 3])
    );
    scope.BLOB.get = async () => ({
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3, 4]));
          controller.close();
        }
      })
    });
    await assert.rejects(getAccountArchiveStorage().readRange('overrun', 0, 3), /range_mismatch/);
    const cancelled = new AbortController();
    cancelled.abort(new Error('caller_cancelled'));
    await assert.rejects(
      getAccountArchiveStorage().readRange('cancelled', 0, 3, cancelled.signal),
      /caller_cancelled/
    );
    let bodyCancelled = false;
    scope.BLOB.get = async () => ({
      body: new ReadableStream<Uint8Array>({
        start(controller) { controller.enqueue(new Uint8Array([1])); },
        cancel() { bodyCancelled = true; }
      })
    });
    const inFlight = new AbortController();
    const pending = getAccountArchiveStorage().readRange('stalled', 0, 3, inFlight.signal);
    await new Promise(resolve => setTimeout(resolve, 0));
    inFlight.abort(new Error('transfer_revoked'));
    await assert.rejects(pending, /transfer_revoked/);
    assert.equal(bodyCancelled, true);
  } finally {
    scope.BLOB = previousBucket;
  }
});

test('export claim CAS cannot overwrite a concurrent cleanup transition', async () => {
  const state = await setup();
  const db = getDb() as any;
  const originalSelect = db.select;
  try {
    const now = new Date().toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('claim-race','u1','claim-request','queued','snapshot',1,0,?,0,0,0,?,?,?)`,
      args: [now, now, now, now]
    });
    let transitioned = false;
    const wrapQuery = (query: any): any => new Proxy(query, {
      get(target, property) {
        const value = Reflect.get(target, property, target);
        if (property === 'get' && typeof value === 'function') {
          return async (...methodArgs: unknown[]) => {
            const row = await value.apply(target, methodArgs);
            if (!transitioned && row?.id === 'claim-race') {
              transitioned = true;
              await state.client.execute({
                sql: `UPDATE account_export_jobs SET state='cleanup',phase='cleanup',updated_at=?
                  WHERE id='claim-race'`,
                args: [new Date(Date.now() + 1).toISOString()]
              });
            }
            return row;
          };
        }
        if (typeof value === 'function') {
          return (...methodArgs: unknown[]) => wrapQuery(value.apply(target, methodArgs));
        }
        return value;
      }
    });
    db.select = (...args: unknown[]) => {
      return wrapQuery(originalSelect.apply(db, args));
    };

    assert.deepEqual(await processOneAccountExportJob(), { processed: false });
    const row = (await state.client.execute(
      "SELECT state,phase,lease_token FROM account_export_jobs WHERE id='claim-race'"
    )).rows[0];
    assert.deepEqual([row?.state, row?.phase, row?.lease_token], ['cleanup', 'cleanup', null]);
  } finally {
    db.select = originalSelect;
    state.close();
  }
});

test('a worker losing its lease during fragment upload cannot commit or delete winner state', async () => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  let leaseTaken = false;
  setAccountArchiveStorageForTesting({
    ...memory.storage,
    async put(pathname, chunks, contentType) {
      const result = await memory.storage.put(pathname, chunks, contentType);
      if (!leaseTaken) {
        leaseTaken = true;
        await state.client.execute({
          sql: `UPDATE account_export_jobs SET lease_token='winner-lease',lease_expires_at=?
            WHERE id='fragment-race'`,
          args: [new Date(Date.now() + 60_000).toISOString()]
        });
      }
      return result;
    }
  });
  try {
    const now = new Date().toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('fragment-race','u1','fragment-request','queued','snapshot',1,0,?,0,0,0,?,?,?)`,
      args: [now, now, now, now]
    });
    assert.deepEqual(await processOneAccountExportJob(), {
      processed: true, jobId: 'fragment-race', failed: true
    });
    const job = (await state.client.execute(
      "SELECT state,lease_token,snapshot_cursor_json,attempts FROM account_export_jobs WHERE id='fragment-race'"
    )).rows[0]!;
    assert.deepEqual([job.state, job.lease_token, job.snapshot_cursor_json, job.attempts], [
      'preparing', 'winner-lease', null, 0
    ]);
    assert.equal((await state.client.execute(
      "SELECT count(*) AS n FROM account_export_artifacts WHERE job_id='fragment-race'"
    )).rows[0]?.n, 0);
    // Abandoned immutable objects stay discoverable for generation cleanup.
    assert.equal([...memory.objects.keys()].some(path => path.includes('/fragment-race/')), true);
  } finally {
    state.close();
  }
});

test('a successor advancing a committed fragment cannot make its old worker delete the source', async () => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  setAccountArchiveStorageForTesting(memory.storage);
  let interleaved = false;
  let committedPath = '';
  setD1BatchExecutorForTesting(async statements => {
    const results = await state.client.batch(statements.map(item => ({ sql: item.sql, args: item.params ?? [] })) as any, 'write');
    if (!interleaved && statements.some(item => item.sql.includes('INSERT INTO account_export_artifacts'))) {
      interleaved = true;
      committedPath = String((await state.client.execute('SELECT pathname FROM account_export_artifacts LIMIT 1')).rows[0]!.pathname);
      await state.client.execute("UPDATE account_export_jobs SET lease_expires_at='2000-01-01' WHERE id='committed-race'");
      await processOneAccountExportJob();
    }
    return results;
  });
  try {
    const now = new Date().toISOString();
    await state.client.execute({ sql: "INSERT INTO account_lifecycle VALUES ('u1','active',0,NULL,NULL,?,?)", args: [now, now] });
    await state.client.execute({ sql: `INSERT INTO account_export_jobs
      (id,user_id,request_key,state,phase,generated_at,created_at,updated_at)
      VALUES ('committed-race','u1','committed-race','queued','snapshot',?,?,?)`, args: [now, now, now] });
    await processOneAccountExportJob();
    assert.equal(interleaved, true);
    assert.equal(memory.objects.has(committedPath), true);
    for (let i = 0; i < 40; i++) {
      await processOneAccountExportJob();
      const row = (await state.client.execute("SELECT state,phase,archive_pathname FROM account_export_jobs WHERE id='committed-race'")).rows[0]!;
      if (row.state !== 'ready' || row.phase !== 'finalize') continue;
      const path = resolve(tmpdir(), `committed-race-${process.pid}.zip`);
      try {
        writeFileSync(path, memory.objects.get(String(row.archive_pathname))!);
        assert.match(execFileSync('unzip', ['-t', path], { encoding: 'utf8' }), /No errors detected/);
    } finally { rmSync(path, { force: true }); }
      return;
    }
    assert.fail('successor did not complete its archive');
  } finally { state.close(); }
});

test('deletion waits for late storage completion and cleans its result before completing', async () => {
  for (const operation of ['put', 'create', 'complete'] as const) {
    const state = await setup();
    const memory = memoryArchiveStorage();
    setAccountArchiveStorageForTesting(memory.storage);
    let finish!: (value: string) => void;
    let started!: () => void;
    const began = new Promise<void>(resolve => { started = resolve; });
    const path = 'account-exports/users/u1/late/1/AllMyDays-Export.zip';
    try {
      const now = new Date(Date.now() - 60 * 60_000).toISOString();
      await state.client.execute({ sql: "INSERT INTO account_lifecycle VALUES ('u1','active',0,NULL,NULL,?,?)", args: [now, now] });
      await state.client.execute({ sql: "INSERT INTO days(user_id,date,summary,color,created_at,updated_at) VALUES ('u1','2026-09-08','private','neutral',?,?)", args: [now, now] });
      const pending = runOwnedStorageProducer(path, operation, () => {
        started();
        return new Promise<string>(resolve => { finish = resolve; });
      }, { timeoutMs: 10, uploadId: 'late-upload', createdUploadId: value => value });
      const timedOut = assert.rejects(pending, /storage_producer_timeout/);
      await began;
      await state.client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='u1'");
      await state.client.execute({ sql: `INSERT INTO account_deletion_jobs
        (id,user_id,request_key,state,phase,auth_user_deleted,revenuecat_deleted,accepted_at,created_at,updated_at)
        VALUES ('late-delete','u1','late-delete','queued','storage',1,1,?,?,?)`, args: [now, now, now] });
      await timedOut;
      await processOneAccountDeletionJob();
      assert.equal((await state.client.execute("SELECT state FROM account_deletion_jobs")).rows[0]?.state, 'needs_attention');
      assert.equal((await state.client.execute("SELECT count(*) AS n FROM days")).rows[0]?.n, 0);
      assert.equal((await state.client.execute("SELECT count(*) AS n FROM account_storage_producers")).rows[0]?.n, 1);
      let invoked = false;
      await assert.rejects(runOwnedStorageProducer(path, 'put', async () => { invoked = true; }), /account_inactive/);
      assert.equal(invoked, false);
      if (operation === 'create') memory.uploads.set('late-upload', { pathname: path, parts: new Map() });
      else memory.objects.set(path, new Uint8Array([1, 2, 3]));
      finish('late-upload');
      // Await the real SQL settlement after the timed-out caller has returned.
      for (let i = 0; i < 30; i++) {
        const row = (await state.client.execute('SELECT state FROM account_storage_producers')).rows[0];
        if (!row || row.state === 'multipart') break;
        await new Promise(resolve => setImmediate(resolve));
      }
      await retryAccountDeletionJob('late-delete');
      for (let i = 0; i < 20; i++) {
        await state.client.execute("UPDATE account_deletion_jobs SET next_attempt_at=NULL WHERE state!='complete'");
        await processOneAccountDeletionJob();
      }
      assert.equal((await state.client.execute('SELECT state FROM account_deletion_jobs')).rows[0]?.state, 'complete');
      assert.equal(memory.objects.size, 0);
      assert.equal(memory.uploads.size, 0);
      assert.equal((await state.client.execute('SELECT count(*) AS n FROM account_storage_producers')).rows[0]?.n, 0);
    } finally { state.close(); }
  }
});

test('lost multipart create responses retain an unresolved obligation even with an empty object listing', async () => {
  const state = await setup();
  try {
    await state.client.execute("INSERT INTO account_lifecycle VALUES ('u1','active',0,NULL,NULL,'now','now')");
    await assert.rejects(runOwnedStorageProducer('users/u1/media/m1/original.jpg', 'create', async () => {
      throw new Error('response_lost');
    }, { createdUploadId: value => String(value) }), /response_lost/);
    const row = (await state.client.execute('SELECT operation,state,upload_id FROM account_storage_producers')).rows[0]!;
    assert.deepEqual([row.operation, row.state, row.upload_id], ['create', 'uncertain', null]);
  } finally { state.close(); }
});

test('pre-0031 active export work is cleaned before a fresh generation starts', async () => {
  const state = await setup();
  const scratch = 'account-export-scratch/users/u1/legacy-export/1/old-lease/data.json/000000000000';
  const archive = 'account-exports/users/u1/legacy-export/1/AllMyDays-Export.zip';
  const memory = memoryArchiveStorage([[scratch, new Uint8Array([1])], [archive, new Uint8Array([2])]]);
  memory.uploads.set('legacy-upload', { pathname: archive, parts: new Map() });
  setAccountArchiveStorageForTesting(memory.storage);
  try {
    const now = new Date().toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',1,?,?)`, args: [now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        snapshot_revision,snapshot_at,snapshot_cursor_json,generated_at,progress_entries,progress_bytes,
        archive_pathname,multipart_upload_id,multipart_part_size,archive_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('legacy-export','u1','legacy-request','preparing','archive',1,0,1,?,? ,?,1,1,
          ?,'legacy-upload',16777216,1,0,?,?,?)`,
      args: [now, JSON.stringify({ document: 'checksum' }), now, archive, now, now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_artifacts(job_id,generation,artifact_key,document_path,sequence,
        pathname,byte_size,crc32,created_at) VALUES ('legacy-export',1,'old','data.json',0,?,1,1,?)`,
      args: [scratch, now]
    });
    await processOneAccountExportJob();
    let job = (await state.client.execute(
      "SELECT generation,phase,snapshot_cursor_json FROM account_export_jobs WHERE id='legacy-export'"
    )).rows[0]!;
    assert.equal(job.generation, 1);
    assert.equal(job.phase, 'snapshot');
    assert.equal(JSON.parse(String(job.snapshot_cursor_json)).document, 'reset');
    await processOneAccountExportJob();
    job = (await state.client.execute(
      "SELECT generation,phase,snapshot_cursor_json FROM account_export_jobs WHERE id='legacy-export'"
    )).rows[0]!;
    assert.equal(job.generation, 2);
    assert.equal(job.phase, 'snapshot');
    assert.equal(job.snapshot_cursor_json, null);
    assert.equal(memory.objects.has(scratch), false);
    assert.equal(memory.objects.has(archive), false);
    assert.equal(memory.uploads.has('legacy-upload'), false);
  } finally {
    state.close();
  }
});

test('export stall detection uses durable progress rather than claim heartbeats', async () => {
  const state = await setup();
  try {
    const now = new Date();
    const old = new Date(now.getTime() - 25 * 60 * 60 * 1000).toISOString();
    const future = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const current = now.toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [old, current]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('stalled-export','u1','stalled-request','preparing','snapshot',1,0,?,1,1,0,?,?,?)`,
      args: [old, old, old, current]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_generations(job_id,generation,progress_at,scratch_expires_at,created_at)
        VALUES ('stalled-export',1,?,?,?)`, args: [old, future, old]
    });
    assert.deepEqual(await processOneAccountExportJob(), { processed: false });
    const row = (await state.client.execute(
      "SELECT state,phase,error_code FROM account_export_jobs WHERE id='stalled-export'"
    )).rows[0]!;
    assert.equal(row.state, 'failed');
    assert.equal(row.phase, 'cleanup');
    assert.equal(row.error_code, 'stalled');
  } finally {
    state.close();
  }
});

test('export generation expires at its fixed scratch deadline despite recent activity', async () => {
  const state = await setup();
  try {
    const now = new Date();
    const expired = new Date(now.getTime() - 1_000).toISOString();
    const current = now.toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [current, current]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('expired-export','u1','expired-request','preparing','snapshot',1,0,?,1,1,0,?,?,?)`,
      args: [current, current, current, current]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_generations(job_id,generation,progress_at,scratch_expires_at,created_at)
        VALUES ('expired-export',1,?,?,?)`, args: [current, expired, current]
    });
    assert.deepEqual(await processOneAccountExportJob(), { processed: false });
    const row = (await state.client.execute(
      "SELECT state,phase,error_code FROM account_export_jobs WHERE id='expired-export'"
    )).rows[0]!;
    assert.deepEqual([row.state, row.phase, row.error_code], ['failed', 'cleanup', 'generation_expired']);
  } finally {
    state.close();
  }
});

test('ZIP64 STORE output opens in an independent ZIP reader and preserves bytes', () => {
  const source = [
    { path: 'manifest.json', bytes: new TextEncoder().encode('{"ok":true}\n') },
    { path: 'journal.md', bytes: new TextEncoder().encode('# Héllo\n') },
    { path: 'media/abc.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) }
  ];
  const plan = planZipEntries(source.map(item => ({ path: item.path, byteSize: item.bytes.byteLength, crc32: crc32(item.bytes) })));
  const parts: Uint8Array[] = [];
  for (let index = 0; index < source.length; index += 1) {
    parts.push(zipLocalHeader(plan.entries[index]!), source[index]!.bytes);
  }
  for (const entry of plan.entries) parts.push(zipCentralRecord(entry));
  parts.push(zipFooter(plan.entries.length, plan.centralOffset, plan.centralSize));
  const archive = byteConcat(parts);
  assert.equal(archive.byteLength, plan.totalSize);
  const path = resolve(tmpdir(), `all-my-days-account-export-${process.pid}.zip`);
  try {
    writeFileSync(path, archive);
    const checked = execFileSync('unzip', ['-t', path], { encoding: 'utf8' });
    assert.match(checked, /No errors detected/);
    assert.equal(execFileSync('unzip', ['-p', path, 'journal.md'], { encoding: 'utf8' }), '# Héllo\n');
  } finally {
    rmSync(path, { force: true });
  }
});

test('fragment CRC checkpoints combine to the exact document CRC', () => {
  const first = new TextEncoder().encode('{"first":"Héllo",');
  const second = new TextEncoder().encode('"second":[1,2,3]}');
  assert.equal(combineCrc32(crc32(first), crc32(second), second.byteLength), crc32(byteConcat([first, second])));
  assert.equal(combineCrc32(crc32(first), crc32(new Uint8Array()), 0), crc32(first));
});

test('ZIP64 metadata preserves offsets above 4 GiB and saturated legacy counts without allocating payloads', () => {
  const hugeSize = 0x1_0000_0000 + 123;
  const plan = planZipEntries([
    { path: 'large.bin', byteSize: hugeSize, crc32: 0 },
    { path: 'tail.txt', byteSize: 1, crc32: 0 }
  ]);
  assert.ok(plan.entries[1]!.localOffset > 0xffffffff);
  const central = zipCentralRecord(plan.entries[1]!);
  const centralView = new DataView(central.buffer, central.byteOffset, central.byteLength);
  const nameLength = centralView.getUint16(28, true);
  const extraOffset = 46 + nameLength;
  assert.equal(Number(centralView.getBigUint64(extraOffset + 20, true)), plan.entries[1]!.localOffset);

  const count = 70_000;
  const footer = zipFooter(count, plan.centralOffset, plan.centralSize);
  const footerView = new DataView(footer.buffer, footer.byteOffset, footer.byteLength);
  assert.equal(Number(footerView.getBigUint64(24, true)), count);
  assert.equal(footerView.getUint16(84, true), 0xffff);
  assert.equal(footerView.getUint16(86, true), 0xffff);
  assert.equal(Number(footerView.getBigUint64(64, true)), plan.centralOffset + plan.centralSize);
});

test('multipart sizing stays streamed and below the R2 part-count ceiling', () => {
  assert.equal(chooseMultipartPartSize(16 * 1024 * 1024), 16 * 1024 * 1024);
  const largeArchive = 200 * 1024 * 1024 * 1024;
  const partSize = chooseMultipartPartSize(largeArchive);
  assert.ok(partSize > 16 * 1024 * 1024);
  assert.ok(Math.ceil(largeArchive / partSize) <= 10_000);
  assert.doesNotThrow(() => chooseMultipartPartSize(5 * 1024 * 1024 * 1024 * 1024));
  assert.throws(() => chooseMultipartPartSize(5 * 1024 * 1024 * 1024 * 1024 + 1), /archive_platform_limit/);
  assert.throws(() => chooseMultipartPartSize(Number.MAX_SAFE_INTEGER), /archive_platform_limit/);
});

test('single byte ranges support resume forms and reject ambiguous requests', () => {
  assert.deepEqual(parseSingleByteRange('', 100), { start: 0, end: 99, partial: false });
  assert.deepEqual(parseSingleByteRange('bytes=10-19', 100), { start: 10, end: 19, partial: true });
  assert.deepEqual(parseSingleByteRange('bytes=90-', 100), { start: 90, end: 99, partial: true });
  assert.deepEqual(parseSingleByteRange('bytes=-10', 100), { start: 90, end: 99, partial: true });
  assert.deepEqual(parseSingleByteRange('bytes=100-', 100), { unsatisfiable: true });
  assert.equal(parseSingleByteRange('bytes=0-1,4-5', 100), null);
  assert.equal(parseSingleByteRange('items=0-1', 100), null);
  assert.equal(parseSingleByteRange('bytes=5-4', 100), null);
  assert.equal(parseSingleByteRange('', 0), null);
});

test('authenticated export downloads enforce ownership, ranges and revocation after a slow read', async () => {
  const state = await setup();
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const memory = memoryArchiveStorage([['account-exports/users/u1/download/1/AllMyDays-Export.zip', bytes]]);
  setAccountArchiveStorageForTesting(memory.storage);
  const createDownloadEvent = (id: string, init: { method?: string; headers?: Record<string, string>; signal?: AbortSignal } = {}) => {
    const request = new EventEmitter() as any;
    request.method = init.method ?? 'GET';
    request.url = `/api/account/exports/${id}/download`;
    request.headers = init.headers ?? {};
    const response = new EventEmitter() as any;
    const responseHeaders = new Map<string, unknown>();
    response.setHeader = (name: string, value: unknown) => responseHeaders.set(name.toLowerCase(), value);
    response.getHeader = (name: string) => responseHeaders.get(name.toLowerCase());
    response.removeHeader = (name: string) => responseHeaders.delete(name.toLowerCase());
    const event = createH3Event(request, response);
    event.context.params = { id };
    (event as any).web = { request: new Request(`https://app.test${request.url}`, {
      method: request.method,
      headers: init.headers,
      signal: init.signal
    }) };
    return event;
  };
  try {
    const now = new Date();
    const future = new Date(now.getTime() + 60_000).toISOString();
    for (const userId of ['u1', 'u2']) {
      await state.client.execute({
        sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
          VALUES (?,'active',0,?,?)`, args: [userId, now.toISOString(), now.toISOString()]
      });
    }
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,total_entries,total_bytes,archive_pathname,archive_bytes,
        ready_at,expires_at,attempts,created_at,updated_at)
        VALUES ('download','u1','download-request','ready','finalize',1,0,?,1,4,1,4,?,4,?,?,0,?,?)`,
      args: [now.toISOString(), 'account-exports/users/u1/download/1/AllMyDays-Export.zip',
        now.toISOString(), future, now.toISOString(), now.toISOString()]
    });

    setSupabaseServerAuthForTesting({ user: { id: 'u1' } });
    const partial = await accountExportDownloadHandler(createDownloadEvent('download', {
      headers: { range: 'bytes=1-2' }
    }) as any) as Response;
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), 'bytes 1-2/4');
    assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), new Uint8Array([2, 3]));

    setSupabaseServerAuthForTesting({ user: { id: 'u2' } });
    await assert.rejects(
      accountExportDownloadHandler(createDownloadEvent('download', { method: 'HEAD' }) as any),
      (error: any) => error?.statusCode === 404
    );

    setSupabaseServerAuthForTesting(null);
    await assert.rejects(
      accountExportDownloadHandler(createDownloadEvent('download', { method: 'HEAD' }) as any),
      (error: any) => error?.statusCode === 401
    );

    setSupabaseServerAuthForTesting({
      client: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } }
    });
    const bearerHead = await accountExportDownloadHandler(createDownloadEvent('download', {
      method: 'HEAD', headers: { authorization: 'Bearer native-token' }
    }) as any) as Response;
    assert.equal(bearerHead.status, 200);

    setSupabaseServerAuthForTesting({ user: { id: 'u1' } });
    await state.client.execute({
      sql: "UPDATE account_export_jobs SET expires_at=? WHERE id='download'",
      args: [new Date(now.getTime() - 1_000).toISOString()]
    });
    await assert.rejects(
      accountExportDownloadHandler(createDownloadEvent('download', { method: 'HEAD' }) as any),
      (error: any) => error?.statusCode === 410
    );
    await state.client.execute({
      sql: "UPDATE account_export_jobs SET expires_at=? WHERE id='download'", args: [future]
    });
    const realDateNow = Date.now;
    let fakeNow = realDateNow();
    Date.now = () => fakeNow;
    setAccountArchiveStorageForTesting({
      ...memory.storage,
      async readRange(pathname, offset, length, signal) {
        assert.equal(signal?.aborted, false);
        fakeNow += 6_000;
        await state.client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='u1'");
        return memory.objects.get(pathname)?.slice(offset, offset + length) ?? null;
      }
    });
    try {
      const revoked = await accountExportDownloadHandler(createDownloadEvent('download') as any) as Response;
      await assert.rejects(revoked.arrayBuffer(), /export_access_revoked/);
    } finally {
      Date.now = realDateNow;
    }
  } finally {
    state.close();
  }
});

test('account mutations require same-origin cookies while allowing bearer-authenticated native calls', () => {
  const event = (headers: Record<string, string>) => createH3Event({
    headers: { host: 'app.example.test', ...headers }, method: 'POST', url: '/api/account/exports'
  } as any, {} as any);
  assert.doesNotThrow(() => assertTrustedMutationOrigin(event({ origin: 'http://app.example.test' })));
  assert.doesNotThrow(() => assertTrustedMutationOrigin(event({ referer: 'http://app.example.test/app' })));
  assert.doesNotThrow(() => assertTrustedMutationOrigin(event({
    origin: 'capacitor://localhost', authorization: 'Bearer signed-token'
  })));
  assert.throws(
    () => assertTrustedMutationOrigin(event({ origin: 'https://evil.example' })),
    (reason: any) => reason?.statusCode === 403
  );
  for (const origin of ['null', 'not-an-origin', 'http://app.example.test/path', 'http://app.example.test/']) {
    assert.throws(
      () => assertTrustedMutationOrigin(event({ origin, referer: 'http://app.example.test/app' })),
      (reason: any) => reason?.statusCode === 403
    );
  }
  assert.throws(
    () => assertTrustedMutationOrigin(event({})),
    (reason: any) => reason?.statusCode === 403
  );
  assert.doesNotThrow(() => assertTrustedPublicMutationOrigin(event({ origin: 'capacitor://localhost' })));
  assert.doesNotThrow(() => assertTrustedPublicMutationOrigin(event({ origin: 'http://app.example.test' })));
  assert.throws(
    () => assertTrustedPublicMutationOrigin(event({
      origin: 'https://evil.example', authorization: 'Bearer attacker-controlled'
    })),
    (reason: any) => reason?.statusCode === 403
  );
  assert.throws(
    () => assertTrustedPublicMutationOrigin(event({
      origin: 'null', referer: 'http://app.example.test/app'
    })),
    (reason: any) => reason?.statusCode === 403
  );
});

test('explicit bearer auth survives stale SSR refresh cookies and invalid cookies fail as unauthorized', async () => {
  const state = await setup();
  const requestEvent = (headers: Record<string, string> = {}, method = 'POST') => {
    const request = new EventEmitter() as any;
    request.method = method;
    request.url = '/api/media/upload-session';
    request.headers = { host: 'app.example.test', ...headers };
    const response = new EventEmitter() as any;
    const responseHeaders = new Map<string, unknown>();
    response.setHeader = (name: string, value: unknown) => responseHeaders.set(name.toLowerCase(), value);
    response.getHeader = (name: string) => responseHeaders.get(name.toLowerCase());
    response.removeHeader = (name: string) => responseHeaders.delete(name.toLowerCase());
    return createH3Event(request, response);
  };
  try {
    const now = new Date().toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now]
    });
    setSupabaseServerAuthForTesting({
      userError: Object.assign(new Error('Invalid Refresh Token: Already Used'), {
        code: 'refresh_token_already_used'
      }),
      client: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } }
    });
    assert.equal(await requireUserId(requestEvent({ authorization: 'Bearer current-token' })), 'u1');

    setSupabaseServerAuthForTesting({
      user: { id: 'u1' },
      client: { auth: { getUser: async () => ({ data: { user: null }, error: new Error('invalid bearer') }) } }
    });
    await assert.rejects(
      requireUserId(requestEvent({ authorization: 'Bearer invalid-token' })),
      (error: any) => error?.statusCode === 401
    );
    await assert.rejects(
      requireUserId(requestEvent({ authorization: 'Basic malformed' })),
      (error: any) => error?.statusCode === 401
    );

    setSupabaseServerAuthForTesting({
      userError: Object.assign(new Error('Invalid Refresh Token: Already Used'), {
        code: 'refresh_token_already_used'
      })
    });
    await assert.rejects(
      requireUserId(requestEvent({
        cookie: 'sb-project-auth-token=stale', origin: 'http://app.example.test'
      })),
      (error: any) => error?.statusCode === 401
    );

    // Retired demo cookies, even validly shaped for the old fallback secret, carry no identity.
    setSupabaseServerAuthForTesting(null);
    const legacyPayload = Buffer.from(JSON.stringify({ uid: 'u1', issuedAt: 0, expiresAt: Date.now() + 60_000, version: 1 })).toString('base64url');
    const legacySig = createHmac('sha256', 'dev-demo-secret').update(legacyPayload).digest('base64url');
    await assert.rejects(
      requireUserId(requestEvent({
        cookie: `tracker-demo-session=${legacyPayload}.${legacySig}; tracker-demo-mode=${Date.now() + 60_000}`
      }, 'GET')),
      (error: any) => error?.statusCode === 401
    );
  } finally {
    state.close();
  }
});

test('sensitive account and media requests are scrubbed before telemetry', () => {
  assert.equal(
    sentryRouteTemplate('https://app.test/api/media/upload-session/private-token/blob/users/u/media/m/original.jpg?part=1'),
    '/api/media/upload-session/[capability]/blob/[id]/[id]/media/[id]/[id]'
  );
  assert.equal(
    sentryRouteTemplate('https://app.test/api/media/blob/users/u/media/m/original.jpg?reservationId=secret'),
    '/api/media/blob/[private]'
  );
  const privateCanary = 'PRIVATE-CANARY-DO-NOT-SEND';
  const sanitized = sanitizeSentryEvent({
    event_id: '0123456789abcdef0123456789abcdef',
    level: 'error', platform: 'node', environment: 'test', release: '1.2.3',
    message: privateCanary,
    exception: { values: [{ type: 'TypeError', value: privateCanary, mechanism: { data: privateCanary },
      stacktrace: { frames: [{ filename: '/workspace/server/api/day/[date].put.ts', lineno: 12,
        context_line: privateCanary, vars: { body: privateCanary } }] } }] },
    request: {
      url: `https://app.test/api/internal/account-data/deletions/${privateCanary}/resolve?proof=${privateCanary}`,
      method: 'POST', data: { body: privateCanary }, query_string: privateCanary,
      cookies: { session: privateCanary }, headers: { authorization: privateCanary }
    },
    breadcrumbs: [
      { category: 'console', message: privateCanary },
      { category: 'fetch', data: { url: `https://app.test/api/day/${privateCanary}?q=${privateCanary}`, method: 'PUT', body: privateCanary } }
    ],
    extra: { content: privateCanary }, contexts: { private: { value: privateCanary } },
    tags: { arbitrary: privateCanary, http_status: 403 }, user: { id: '66666666-6666-4666-8666-666666666666', email: privateCanary }
  });
  const outbound = JSON.stringify(sanitized);
  assert.equal(outbound.includes(privateCanary), false);
  assert.equal(sanitized?.event_id, '0123456789abcdef0123456789abcdef');
  assert.equal(sanitized?.release, '1.2.3');
  assert.equal(sanitized?.request?.url, '/api/internal/account-data/deletions/[id]/resolve');
  assert.equal(sanitized?.request?.method, 'POST');
  assert.equal(sanitized?.exception?.values?.[0]?.stacktrace?.frames?.[0]?.filename, '/server/api/day/[date].put.ts');
  assert.deepEqual(sanitized?.user, { id: '66666666-6666-4666-8666-666666666666' });
  assert.equal(sanitizeSentryEvent({ user: { id: 'private_email_example_com' } })?.user, undefined);
});

test('account client purge classifies scoped and legacy private storage without clearing another account', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  assert.equal(shouldPurgeAccountStorageKey(`tracker.journal.cache.v2.${userId}`, userId), true);
  assert.equal(shouldPurgeAccountStorageKey('tracker.journal.v1', userId), true);
  assert.equal(shouldPurgeAccountStorageKey('tracker.journal.v3', userId), true);
  assert.equal(shouldPurgeAccountStorageKey('tracker.habits.v2', userId), true);
  assert.equal(shouldPurgeAccountStorageKey('tracker.story.setup.v1.anon', userId), true);
  assert.equal(shouldPurgeAccountStorageKey('story.lifeSetup.tempAudio.v1', userId), false);
  assert.equal(shouldPurgeAccountStorageKey(`all-my-days:analytics-account-denied:v1:${userId}`, userId), true);
  assert.equal(shouldPurgeAccountStorageKey('sb-project-auth-token', userId), true);
  assert.equal(shouldPurgeAccountStorageKey(
    'tracker.journal.cache.v2.22222222-2222-4222-8222-222222222222', userId
  ), false);
  assert.equal(shouldPurgeAccountStorageKey('tracker.ui.non-private', userId), false);
  assert.equal(shouldPurgeAccountStateKey('mobile.offlineCapture.queue'), true);
  assert.equal(shouldPurgeAccountStateKey('journal:data'), true);
  assert.equal(shouldPurgeAccountStateKey('habits.api.items'), true);
  assert.equal(shouldPurgeAccountStateKey('reminders_owner_user_id'), true);
  assert.equal(shouldPurgeAccountStateKey('auth:draft-email'), true);
  assert.equal(shouldPurgeAccountStateKey('ui.sidebar.open'), false);
});

test('account client purge preserves live state shapes and stops when another account becomes current', async () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const otherUserId = '22222222-2222-4222-8222-222222222222';
  const nuxtState: Record<string, unknown> = {
    '$sjournal:data': { days: { '2026-09-08': { summary: 'private' } }, habits: [{ id: 'h1' }] },
    '$sbilling_status': { subscriptions: [{ source: 'apple' }], plan: 'pro' },
    '$shabits.entries.map': { h1: [{ note: 'private' }] },
    '$suser.preferences.state': userPreferencesSchema.parse({ displayName: 'Private name' }),
    '$sui.sidebar.open': true
  };
  redactPrivateNuxtState(nuxtState);
  assert.deepEqual(nuxtState['$sjournal:data'], { version: 1, days: [], habits: [] });
  assert.equal(nuxtState['$sbilling_status'], null);
  assert.deepEqual(nuxtState['$shabits.entries.map'], {});
  assert.equal(userPreferencesSchema.parse(nuxtState['$suser.preferences.state']).displayName, null);
  assert.equal(nuxtState['$sui.sidebar.open'], true);

  const mountedState: Record<string, unknown> = {
    '$shabits.addHabit.mode': 'edit',
    '$shabits.addHabit.open': true,
    '$shabits.addHabit.requestRevision': 7,
    '$shabits.section.completed.expanded': false,
    '$sstory.rightPanelOpen': false,
    '$sstory.rightPanelWidthPx': 100,
    '$sstory.sectionMode': 'list',
    '$sbilling_contextual_paywall_open': true
  };
  redactPrivateNuxtState(mountedState);
  assert.deepEqual(mountedState, {
    '$shabits.addHabit.mode': 'create',
    '$shabits.addHabit.open': false,
    '$shabits.addHabit.requestRevision': 0,
    '$shabits.section.completed.expanded': true,
    '$sstory.rightPanelOpen': true,
    '$sstory.rightPanelWidthPx': 260,
    '$sstory.sectionMode': 'calendar',
    '$sbilling_contextual_paywall_open': false
  });

  const storage = {
    [`tracker.journal.cache.v2.${userId}`]: 'private',
    [`tracker.journal.cache.v2.${otherUserId}`]: 'other',
    'story.lifeSetup.tempAudio.v1': '[{"uri":"retry-me"}]',
    removeItem(key: string) { Reflect.deleteProperty(this as Record<string, unknown>, key); }
  } as unknown as Storage;
  let accountCurrent = true;
  let nativeCleanupCalled = false;
  const before = currentAccountClientEpoch();
  const cleaned = await purgeCurrentAccountClientData(userId, {
    client: true,
    native: true,
    nuxtState,
    localStorage: storage,
    sessionStorage: null,
    isAccountCurrent: () => accountCurrent,
    cleanupRecordings: async () => { accountCurrent = false; },
    cleanupNative: async () => { nativeCleanupCalled = true; }
  });
  assert.equal(cleaned, false);
  assert.equal(nativeCleanupCalled, false);
  assert.equal((storage as any)[`tracker.journal.cache.v2.${userId}`], undefined);
  assert.equal((storage as any)[`tracker.journal.cache.v2.${otherUserId}`], 'other');
  assert.equal((storage as any)['story.lifeSetup.tempAudio.v1'], '[{"uri":"retry-me"}]');
  assert.equal(accountClientOperationIsCurrent({
    expectedEpoch: before, expectedUserId: userId, currentUserId: userId
  }), false);
  const roundTripEpoch = currentAccountClientEpoch();
  invalidateCurrentAccountClientOperations();
  invalidateCurrentAccountClientOperations();
  assert.equal(accountClientOperationIsCurrent({
    expectedEpoch: roundTripEpoch, expectedUserId: userId, currentUserId: userId
  }), false);
});

test('offline capture persistence rejects ownerless, cross-account and malformed work', () => {
  const valid = {
    ownerUserId: 'u1',
    items: [{
      id: 'capture-1', kind: 'today-journal', payload: { text: 'private' },
      createdAt: '2026-09-09T00:00:00.000Z', attempts: 0
    }]
  };
  assert.deepEqual(parseOwnedOfflineCaptureQueue(JSON.stringify(valid), 'u1'), valid.items);
  assert.deepEqual(parseOwnedOfflineCaptureQueue(JSON.stringify(valid), 'u2'), []);
  assert.deepEqual(parseOwnedOfflineCaptureQueue(JSON.stringify(valid), null), []);
  assert.deepEqual(parseOwnedOfflineCaptureQueue(JSON.stringify({
    ownerUserId: 'u1',
    items: [valid.items[0], { ...valid.items[0], id: '', attempts: -1 }, { injected: true }]
  }), 'u1'), valid.items);
  assert.deepEqual(parseOwnedOfflineCaptureQueue('[{"kind":"habit-tick"}]', 'u1'), []);
});

test('account feature switches use nested Nuxt runtime names and remain fail-closed', () => {
  assert.equal(ACCOUNT_DATA_EXPORTS_ENV, 'NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED');
  assert.equal(ACCOUNT_DATA_DELETION_ENV, 'NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED');
  assert.deepEqual(resolveAccountDataCodeGates(undefined), {
    exportRequestsEnabled: false,
    deletionAcceptanceEnabled: false
  });
  assert.deepEqual(resolveAccountDataCodeGates({
    exportRequestsEnabled: false,
    deletionAcceptanceEnabled: false
  }, {
    [ACCOUNT_DATA_EXPORTS_ENV]: 'true',
    [ACCOUNT_DATA_DELETION_ENV]: 'false'
  }), {
    exportRequestsEnabled: true,
    deletionAcceptanceEnabled: false
  });
  assert.deepEqual(resolveAccountDataCodeGates({
    exportRequestsEnabled: true,
    deletionAcceptanceEnabled: true
  }, {
    [ACCOUNT_DATA_EXPORTS_ENV]: 'false',
    [ACCOUNT_DATA_DELETION_ENV]: 'invalid'
  }), {
    exportRequestsEnabled: false,
    deletionAcceptanceEnabled: false
  });
});

test('remote account invalidation only treats an authoritative missing user as deletion', () => {
  assert.equal(isAuthoritativeMissingAccountError({ code: 'user_not_found', status: 403 }), true);
  assert.equal(isAuthoritativeMissingAccountError({
    status: 403,
    message: 'User from sub claim in JWT does not exist'
  }), true);
  assert.equal(isAuthoritativeMissingAccountError({ code: 'bad_jwt', status: 401 }), false);
  assert.equal(isAuthoritativeMissingAccountError({ message: 'Failed to fetch' }), false);
  assert.equal(isAuthoritativeMissingAccountError({ status: 401, message: 'Unauthorized' }), false);
});

test('webhook intake stores only identities mapped to an active account', async () => {
  const state = await setup();
  try {
    const now = '2026-09-08T00:00:00.000Z';
    const event = (eventId: string, appUserId: string, relatedAppUserIds: string[]) => ({
      provider: 'revenuecat' as const,
      projectId: 'project', environment: 'production', eventId,
      eventType: 'TRANSFER', eventTimestampAt: now, appUserId,
      relatedAppUserIds, productId: null, metadata: { providerEnvironment: 'PRODUCTION' }
    });
    assert.equal(await insertActiveMappedWebhookInboxEvent(event('unmapped', 'deleted-provider', [])), null);
    assert.equal((await state.client.execute('SELECT count(*) AS n FROM billing_webhook_inbox')).rows[0]?.n, 0);

    await state.client.batch([{
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?),('u2','active',0,?,?)`,
      args: [now, now, now, now]
    }, {
      sql: `INSERT INTO billing_customers(user_id,environment,app_user_id,created_at,updated_at)
        VALUES ('u1','production','deleted-provider',?,?),('u2','production','live-provider',?,?)`,
      args: [now, now, now, now]
    }, {
      sql: `UPDATE account_lifecycle SET state='deleting',updated_at=? WHERE user_id='u1'`,
      args: [now]
    }] as any, 'write');
    const accepted = await insertActiveMappedWebhookInboxEvent(
      event('transfer', 'deleted-provider', ['deleted-provider', 'live-provider', 'unknown-provider'])
    );
    assert.ok(accepted);
    const stored = await state.client.execute({
      sql: 'SELECT user_id,app_user_id,related_app_user_ids FROM billing_webhook_inbox WHERE event_id=?',
      args: ['transfer']
    });
    assert.equal(stored.rows[0]?.user_id, 'u2');
    assert.equal(stored.rows[0]?.app_user_id, 'live-provider');
    assert.deepEqual(JSON.parse(String(stored.rows[0]?.related_app_user_ids)), ['live-provider']);
    await state.client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='u2'");
    assert.equal(await insertActiveMappedWebhookInboxEvent(
      event('transfer', 'live-provider', ['live-provider'])
    ), null);
    assert.equal((await state.client.execute(
      "SELECT count(*) AS n FROM billing_webhook_inbox WHERE event_id='transfer'"
    )).rows[0]?.n, 1);
  } finally {
    state.close();
  }
});

test('durable export worker produces a self-contained archive and recovers a lost completion response', async () => {
  const state = await setup();
  const original = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const mediaFixtures = Array.from({ length: 31 }, (_, index) => {
    const bytes = index === 30
      ? new Uint8Array(17 * 1024 * 1024)
      : index === 0 ? original : new Uint8Array([0xff, 0xd8, index, 0xd9]);
    if (index === 30) bytes.set([0xff, 0xd8, 0xff, 0xd9]);
    return {
      id: `m${String(index + 1).padStart(2, '0')}`,
      pathname: `users/u1/media/m${String(index + 1).padStart(2, '0')}/original.jpg`,
      bytes
    };
  });
  const memory = memoryArchiveStorage(
    mediaFixtures.map((item): [string, Uint8Array] => [item.pathname, item.bytes]),
    { loseFirstCompletionResponse: true }
  );
  let reads = 0;
  setAccountArchiveStorageForTesting({
    ...memory.storage,
    async readRange(...args) { reads++; return memory.storage.readRange(...args); }
  });
  const tick = async () => {
    const before = (await state.client.execute("SELECT phase FROM account_export_jobs WHERE id='export-worker'")).rows[0];
    reads = 0;
    await processOneAccountExportJob();
    if (before?.phase === 'snapshot') assert.ok(reads <= 8, `checksum tick made ${reads} reads`);
  };
  try {
    const now = new Date().toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO user_preferences(user_id,prefs,updated_at) VALUES ('u1',?,?)`,
      args: [JSON.stringify(userPreferencesSchema.parse({ displayName: 'Archive owner' })), now]
    });
    await state.client.execute({
      sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
        VALUES ('u1','2026-09-08','A day','Line one\n<script>unsafe</script>\n![remote](https://example.test/private)','neutral',?,?)`, args: [now, now]
    });
    for (let day = 1; day <= 30; day += 1) {
      await state.client.execute({
        sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
          VALUES ('u1',?,?,'checkpoint text','neutral',?,?)`,
        args: [`2026-08-${String(day).padStart(2, '0')}`, `Checkpoint ${day}`, now, now]
      });
    }
    for (const [index, item] of mediaFixtures.entries()) {
      await state.client.execute({
        sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
          VALUES (?,'u1',?,?,'original',?,'stored',?,?),
                 (?,'u1',?,?,'preview',1,'stored',?,?)`,
        args: [
          `original-${item.id}`, item.pathname, item.id, item.bytes.byteLength, now, now,
          `preview-${item.id}`, `users/u1/media/${item.id}/thumb.jpg`, item.id, now, now
        ]
      });
      await state.client.execute({
        sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
          original_content_type,thumb_content_type,original_bytes,thumb_bytes,source,original_filename,created_at,updated_at)
          VALUES ('u1',?,'image','source-preserved',?,?,'image/jpeg','image/jpeg',?,1,'desktop',?,?,?)`,
        args: [item.id, item.pathname, `users/u1/media/${item.id}/thumb.jpg`, item.bytes.byteLength,
          `original-${index + 1}.jpg`, now, now]
      });
      await state.client.execute({
        sql: `INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at)
          VALUES ('u1','2026-09-08',?,?,?)`, args: [item.id, index, now]
      });
    }
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('export-worker','u1','request-worker','queued','snapshot',1,0,?,0,0,0,?,?,?)`,
      args: [now, now, now, now]
    });

    // Change export-owned data after the first durable page. The initial
    // generation must be discarded and a fresh worker invocation must resume
    // a clean generation rather than publish a mixed snapshot.
    await tick();
    await state.client.execute("UPDATE days SET summary='Revision-safe day' WHERE user_id='u1' AND date='2026-09-08'");
    for (let step = 0; step < 100; step += 1) {
      await tick();
      const sealed = await state.client.execute(`SELECT generation.snapshot_sealed_at
        FROM account_export_generations generation
        JOIN account_export_jobs job ON job.id=generation.job_id AND job.generation=generation.generation
        WHERE job.id='export-worker'`);
      if (sealed.rows[0]?.snapshot_sealed_at) break;
    }
    await state.client.execute("UPDATE days SET summary='Edited after seal' WHERE user_id='u1' AND date='2026-08-01'");
    for (let step = 0; step < 100; step += 1) {
      await tick();
      const status = await state.client.execute("SELECT state,phase FROM account_export_jobs WHERE id='export-worker'");
      if (status.rows[0]?.state === 'ready' && status.rows[0]?.phase === 'finalize') break;
    }
    const job = (await state.client.execute(
      "SELECT state,generation,capture_attempts,archive_pathname,archive_bytes,ready_at,expires_at FROM account_export_jobs WHERE id='export-worker'"
    )).rows[0]!;
    assert.equal(job.state, 'ready');
    assert.equal(job.generation, 2);
    assert.equal(job.capture_attempts, 1);
    assert.ok(job.ready_at);
    assert.equal(Date.parse(String(job.expires_at)) - Date.parse(String(job.ready_at)), 7 * 24 * 60 * 60 * 1000);
    const archive = memory.objects.get(String(job.archive_pathname));
    assert.equal(archive?.byteLength, Number(job.archive_bytes));
    assert.ok(archive!.byteLength > 16 * 1024 * 1024);
    assert.equal(memory.uploads.size, 0);
    assert.ok(memory.largestRead() <= 16 * 1024 * 1024);
    assert.ok(memory.writtenPaths.filter(path => path.includes('/data.json/')).length >= 2);
    assert.ok(memory.writtenPaths.filter(path => path.includes('/journal.md/')).length >= 2);
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM account_export_media_pins")).rows[0]?.n, 0);
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM account_export_entries")).rows[0]?.n, 0);
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM account_export_generations")).rows[0]?.n, 0);
    assert.equal([...memory.objects.keys()].some(path => path.startsWith('account-export-scratch/')), false);

    const path = resolve(tmpdir(), `all-my-days-worker-export-${process.pid}.zip`);
    try {
      writeFileSync(path, archive!);
      assert.match(execFileSync('unzip', ['-t', path], { encoding: 'utf8' }), /No errors detected/);
      const data = accountExportDataSchema.parse(JSON.parse(execFileSync('unzip', ['-p', path, 'data.json'], { encoding: 'utf8' })));
      assert.equal(data.journalEntries.length, 31);
      assert.equal(data.journalEntries.find(entry => entry.date === '2026-09-08')?.summary, 'Revision-safe day');
      assert.equal(data.journalEntries.find(entry => entry.date === '2026-08-01')?.summary, 'Checkpoint 1');
      assert.equal(
        data.journalEntries.find(entry => entry.date === '2026-09-08')?.journalText,
        'Line one\n<script>unsafe</script>\n![remote](https://example.test/private)'
      );
      const markdown = execFileSync('unzip', ['-p', path, 'journal.md'], { encoding: 'utf8' });
      assert.match(markdown, /Line one\n&lt;script&gt;unsafe&lt;\/script&gt;/);
      assert.match(markdown, /\\!\\\[remote\\\]\(https:\/\/example\.test\/private\)/);
      assert.deepEqual(
        new Uint8Array(execFileSync('unzip', ['-p', path, safeExportMediaPath('m01', 'image/jpeg')])),
        original
      );
      assert.equal(data.media.length, 31);
      assert.equal(
        execFileSync('unzip', ['-Z1', path], { encoding: 'utf8' })
          .split('\n').filter(entry => entry.startsWith('media/')).length,
        31
      );
    } finally {
      rmSync(path, { force: true });
    }
  } finally {
    state.close();
  }
});

test('scheduled export run completes a small account through all phases without minute-long gaps', async () => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  setAccountArchiveStorageForTesting(memory.storage);
  try {
    const now = new Date().toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('empty-user','active',0,?,?)`, args: [now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('empty-export','empty-user','empty-request','queued','snapshot',1,0,?,0,0,0,?,?,?)`,
      args: [now, now, now, now]
    });
    const run = await processAccountExportJobs();
    assert.ok(run.processed > 1 && run.processed <= 8);
    assert.deepEqual(await processAccountExportJobs(), { processed: 0 });
    const job = (await state.client.execute(
      "SELECT state,archive_pathname FROM account_export_jobs WHERE id='empty-export'"
    )).rows[0]!;
    assert.equal(job.state, 'ready');
    const archive = memory.objects.get(String(job.archive_pathname));
    assert.ok(archive);
    const path = resolve(tmpdir(), `all-my-days-empty-export-${process.pid}.zip`);
    try {
      writeFileSync(path, archive!);
      assert.match(execFileSync('unzip', ['-t', path], { encoding: 'utf8' }), /No errors detected/);
      const data = accountExportDataSchema.parse(JSON.parse(
        execFileSync('unzip', ['-p', path, 'data.json'], { encoding: 'utf8' })
      ));
      assert.deepEqual(data.journalEntries, []);
      assert.deepEqual(data.habits, []);
    assert.deepEqual(data.story, { phases: [], events: [] });
      assert.deepEqual(data.media, []);
      assert.equal(execFileSync('unzip', ['-p', path, 'journal.md'], { encoding: 'utf8' }), '# All My Days journal\n\n');
    } finally {
      rmSync(path, { force: true });
    }
  } finally {
    state.close();
  }
});

test('media signatures reject common MIME spoofing and accept supported originals', () => {
  assert.equal(mediaHeaderMatchesContentType(new Uint8Array([0xff,0xd8,0xff,0,0,0,0,0,0,0,0,0]), 'image/jpeg'), true);
  assert.equal(mediaHeaderMatchesContentType(new TextEncoder().encode('not a jpeg file'), 'image/jpeg'), false);
  const heic = new Uint8Array([0,0,0,20,102,116,121,112,104,101,105,99,0,0,0,0,109,105,102,49]);
  const mp4 = new Uint8Array([0,0,0,20,102,116,121,112,105,115,111,109,0,0,0,0,109,112,52,50]);
  const quickTime = new Uint8Array([0,0,0,20,102,116,121,112,113,116,32,32,0,0,0,0,113,116,32,32]);
  const heicBrandOutsideFtyp = new Uint8Array([0,0,0,16,102,116,121,112,117,110,107,110,0,0,0,0,104,101,105,99]);
  assert.equal(mediaHeaderMatchesContentType(heic, 'image/heic'), true);
  assert.equal(mediaHeaderMatchesContentType(heic, 'video/mp4'), false);
  assert.equal(mediaHeaderMatchesContentType(mp4, 'video/mp4'), true);
  assert.equal(mediaHeaderMatchesContentType(quickTime, 'video/quicktime'), true);
  assert.equal(mediaHeaderMatchesContentType(mp4, 'video/quicktime'), false);
  assert.equal(mediaHeaderMatchesContentType(heicBrandOutsideFtyp, 'image/heic'), false);
});

test('missing originals fail safely and durable cleanup releases export pins', async () => {
  const state = await setup();
  const memory = memoryArchiveStorage();
  setAccountArchiveStorageForTesting(memory.storage);
  try {
    const now = new Date().toISOString();
    await state.client.batch([
      { sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now] },
      { sql: `INSERT INTO user_preferences(user_id,prefs,updated_at) VALUES ('u1',?,?)`,
        args: [JSON.stringify(userPreferencesSchema.parse({})), now] },
      { sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
        VALUES ('u1','2026-09-08','Missing original',NULL,'neutral',?,?)`, args: [now, now] },
      { sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('o1','u1','users/u1/media/missing/original.jpg','missing','original',4,'stored',?,?),
               ('p1','u1','users/u1/media/missing/thumb.jpg','missing','preview',1,'stored',?,?)`, args: [now, now, now, now] },
      { sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
          original_content_type,thumb_content_type,original_bytes,thumb_bytes,source,created_at,updated_at)
        VALUES ('u1','missing','image','source-preserved','users/u1/media/missing/original.jpg',
          'users/u1/media/missing/thumb.jpg','image/jpeg','image/jpeg',4,1,'desktop',?,?)`, args: [now, now] },
      { sql: `INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at)
        VALUES ('u1','2026-09-08','missing',0,?)`, args: [now] },
      { sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
          generated_at,progress_entries,progress_bytes,attempts,next_attempt_at,created_at,updated_at)
        VALUES ('missing-export','u1','missing-request','queued','snapshot',1,0,?,0,0,0,?,?,?)`,
        args: [now, now, now, now] }
    ] as any, 'write');
    for (let step = 0; step < 30; step += 1) {
      await processOneAccountExportJob();
      const row = await state.client.execute("SELECT state,phase FROM account_export_jobs WHERE id='missing-export'");
      if (row.rows[0]?.state === 'failed' && row.rows[0]?.phase === 'finalize') break;
    }
    const failed = await state.client.execute("SELECT state,error_code FROM account_export_jobs WHERE id='missing-export'");
    assert.equal(failed.rows[0]?.state, 'failed');
    assert.equal(failed.rows[0]?.error_code, 'media_unavailable');
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM account_export_media_pins")).rows[0]?.n, 0);
    assert.equal([...memory.objects.keys()].some(path => path.startsWith('account-export-scratch/')), false);
  } finally {
    state.close();
  }
});

test('deletion challenge resend limits are atomic at one per minute and five per hour', async () => {
  const state = await setup();
  try {
    const base = Date.parse('2026-09-08T00:00:00.000Z');
    await createDeletionChallenge({ userId: 'u1', sessionDigest: 'session', emailDigest: 'email', now: new Date(base) });
    await assert.rejects(
      createDeletionChallenge({ userId: 'u1', sessionDigest: 'session', emailDigest: 'email', now: new Date(base + 30_000) }),
      /Too many verification requests/
    );
    for (let minute = 1; minute < 5; minute += 1) {
      await createDeletionChallenge({
        userId: 'u1', sessionDigest: 'session', emailDigest: 'email', now: new Date(base + minute * 61_000)
      });
    }
    await assert.rejects(
      createDeletionChallenge({ userId: 'u1', sessionDigest: 'session', emailDigest: 'email', now: new Date(base + 5 * 61_000) }),
      /Too many verification requests/
    );
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM account_deletion_challenges WHERE user_id='u1'")).rows[0]?.n, 5);
  } finally {
    state.close();
  }
});

test('invalid deletion proof cannot trigger side effects and an accepted request replays idempotently', async () => {
  const state = await setup();
  try {
    const now = '2026-09-08T00:00:00.000Z';
    const expiresAt = '2026-09-09T00:00:00.000Z';
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES ('u1','active',0,?,?)`, args: [now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,created_at,updated_at)
        VALUES ('existing-export','u1','export-request','ready','finalize',1,0,?,0,0,0,?,?)`,
      args: [now, now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO push_device_tokens(user_id,device_id,fcm_token,platform,provider,enabled,created_at,updated_at,last_seen_at)
        VALUES ('u1','device','token','ios','fcm',1,?,?,?)`, args: [now, now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_deletion_challenges(id,user_id,session_digest,email_digest,state,verify_attempts,
        proof_digest,proof_expires_at,expires_at,created_at,updated_at)
        VALUES ('challenge','u1','session','email','verified',0,'valid-proof',?,?,?,?)`,
      args: [expiresAt, expiresAt, now, now]
    });
    const request = {
      userId: 'u1', jobId: '22222222-2222-4222-8222-222222222222', requestKey: 'delete-request',
      challengeId: 'challenge', proofDigest: 'invalid-proof', sessionDigest: 'session', now
    };
    await assert.rejects(acceptAccountDeletion(request), /Deletion request could not be accepted/);
    assert.equal((await state.client.execute(
      "SELECT state FROM account_lifecycle WHERE user_id='u1'"
    )).rows[0]?.state, 'active');
    assert.equal((await state.client.execute(
      "SELECT state FROM account_export_jobs WHERE id='existing-export'"
    )).rows[0]?.state, 'ready');
    assert.equal((await state.client.execute(
      "SELECT enabled FROM push_device_tokens WHERE user_id='u1'"
    )).rows[0]?.enabled, 1);
    assert.equal((await state.client.execute(
      "SELECT state FROM account_deletion_challenges WHERE id='challenge'"
    )).rows[0]?.state, 'verified');
    assert.equal((await state.client.execute(
      "SELECT count(*) AS n FROM analytics_erasure_handoffs WHERE user_id='u1'"
    )).rows[0]?.n, 0);

    const acceptedRequest = { ...request, proofDigest: 'valid-proof' };
    const first = await acceptAccountDeletion(acceptedRequest);
    const replay = await acceptAccountDeletion(acceptedRequest);
    assert.deepEqual(replay, first);
    assert.equal((await state.client.execute(
      "SELECT count(*) AS n FROM account_deletion_jobs WHERE user_id='u1'"
    )).rows[0]?.n, 1);
    assert.deepEqual((await state.client.execute(
      "SELECT requested_at,due_at,status,updated_at FROM analytics_erasure_handoffs WHERE user_id='u1'"
    )).rows[0], {
      requested_at: now,
      due_at: '2026-10-08T00:00:00.000Z',
      status: 'pending',
      updated_at: now
    });
  } finally {
    state.close();
  }
});

test('accepted deletion is irreversible, recoverable and verified without touching another account', async () => {
  const state = await setup();
  const objects = new Map<string, Uint8Array>([
    ['users/u1/media/m1/original.jpg', new Uint8Array([1, 2, 3])],
    ['account-export-scratch/users/u1/stale-job/1/old/page', new Uint8Array([7])],
    ['account-exports/users/u1/stale-job/1/AllMyDays-Export.zip', new Uint8Array([8])],
    ['users/u2/media/m2/original.jpg', new Uint8Array([4, 5, 6])]
  ]);
  let lateExportInjected = false;
  const storage: AccountArchiveStorage = {
    async put() { throw new Error('not used'); },
    async head(pathname) { const value = objects.get(pathname); return value ? { size: value.byteLength, contentType: 'application/octet-stream' } : null; },
    async readRange(pathname, offset, length) { return objects.get(pathname)?.slice(offset, offset + length) ?? null; },
    async delete(pathname) { objects.delete(pathname); },
    async listPrefix(prefix) {
      if (prefix === 'users/u1/media/' && !lateExportInjected) {
        objects.set('account-exports/users/u1/late-writer/1/AllMyDays-Export.zip', new Uint8Array([9]));
        lateExportInjected = true;
      }
      return { paths: [...objects.keys()].filter(path => path.startsWith(prefix)).slice(0, 100), cursor: null };
    },
    async createMultipart() { throw new Error('not used'); },
    async uploadPart() { throw new Error('not used'); },
    async completeMultipart() { throw new Error('not used'); },
    async abortMultipart() {}
  };
  setAccountArchiveStorageForTesting(storage);
  setAccountDeletionClientFactoryForTesting(() => ({
    auth: { admin: {
      deleteUser: async () => ({ data: {}, error: null }),
      signOut: async () => ({ error: null })
    } }
  } as any));
  try {
    const { client } = state;
    const now = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const proofExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    for (const userId of ['u1', 'u2']) {
      await client.execute({ sql: 'INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,\'active\',0,?,?)', args: [userId, now, now] });
      await client.execute({ sql: 'INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at) VALUES (?,\'2026-09-08\',?,NULL,\'neutral\',?,?)', args: [userId, userId, now, now] });
    }
    await client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,
        generated_at,progress_entries,progress_bytes,attempts,created_at,updated_at)
        VALUES ('stale-job','u1','stale-export','preparing','archive',1,0,?,0,0,0,?,?)`,
      args: [now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO account_export_parts(job_id,generation,part_number,etag,byte_size,created_at)
        VALUES ('stale-job',1,1,'etag',1,?)`, args: [now]
    });
    await client.execute({
      sql: `INSERT INTO account_export_artifacts(job_id,generation,artifact_key,document_path,sequence,
        pathname,byte_size,crc32,created_at)
        VALUES ('stale-job',1,'data.json/000000000000','data.json',0,
          'account-export-scratch/users/u1/stale-job/1/old/page',1,1,?)`, args: [now]
    });
    await client.execute({
      sql: `INSERT INTO account_export_generations(job_id,generation,snapshot_sealed_at,progress_at,
        scratch_expires_at,entry_count,central_offset,central_size,created_at)
        VALUES ('stale-job',1,?,?,?,1,52,75,?)`,
      args: [now, now, proofExpiresAt, now]
    });
    await client.execute({
      sql: `INSERT INTO account_export_entries(job_id,generation,entry_index,path,byte_size,crc32,
        local_offset,central_offset,source_kind,source_ref,created_at)
        VALUES ('stale-job',1,0,'data.json',1,1,0,0,'artifact','data.json',?)`, args: [now]
    });
    await client.execute({
      sql: `UPDATE account_export_jobs SET state='ready',phase='finalize',
        archive_pathname='account-exports/users/u1/stale-job/1/AllMyDays-Export.zip',
        multipart_upload_id='stale-upload' WHERE id='stale-job'`
    });
    await client.execute({
      sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('u1-object','u1','users/u1/media/m1/original.jpg','m1','original',3,'stored',?,?)`, args: [now, now]
    });
    await client.execute({
      sql: `INSERT INTO push_device_tokens(user_id,device_id,fcm_token,platform,provider,enabled,created_at,updated_at,last_seen_at)
        VALUES ('u1','d1','secret-token','ios','fcm',1,?,?,?)`, args: [now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO account_deletion_challenges(id,user_id,session_digest,email_digest,state,verify_attempts,
        proof_digest,proof_expires_at,expires_at,created_at,updated_at)
        VALUES ('c1','u1','session','email','verified',0,'proof',?,?,?,?)`,
      args: [proofExpiresAt, proofExpiresAt, now, now]
    });
    const accepted = await acceptAccountDeletion({
      userId: 'u1', jobId: '11111111-1111-4111-8111-111111111111', requestKey: 'request',
      challengeId: 'c1', proofDigest: 'proof', sessionDigest: 'session', now
    });
    assert.equal(accepted.jobId, '11111111-1111-4111-8111-111111111111');
    const lifecycle = await client.execute("SELECT state FROM account_lifecycle WHERE user_id='u1'");
    assert.equal(lifecycle.rows[0]?.state, 'deleting');
    const token = await client.execute("SELECT enabled FROM push_device_tokens WHERE user_id='u1'");
    assert.equal(token.rows[0]?.enabled, 0);
    await assert.rejects(
      client.execute({ sql: `UPDATE push_device_tokens SET enabled=1 WHERE user_id='u1'`, args: [] }),
      /account_inactive/
    );

    for (let step = 0; step < 20; step += 1) {
      await processOneAccountDeletionJob();
      const result = await client.execute({ sql: 'SELECT state FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
      if (result.rows[0]?.state === 'complete') break;
    }
    const completed = await client.execute({ sql: 'SELECT state,phase,provider_refs_json FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
    assert.equal(completed.rows[0]?.state, 'complete');
    assert.equal(completed.rows[0]?.phase, 'complete');
    assert.equal(completed.rows[0]?.provider_refs_json, '[]');
    assert.equal(objects.has('users/u1/media/m1/original.jpg'), false);
    assert.equal([...objects.keys()].some(path => path.startsWith('account-export-scratch/users/u1/')), false);
    assert.equal([...objects.keys()].some(path => path.startsWith('account-exports/users/u1/')), false);
    assert.equal((await client.execute(
      "SELECT count(*) AS n FROM account_export_parts WHERE job_id='stale-job'"
    )).rows[0]?.n, 0);
    assert.equal(objects.has('users/u2/media/m2/original.jpg'), true);
    const ownDays = await client.execute("SELECT count(*) AS n FROM days WHERE user_id='u1'");
    const otherDays = await client.execute("SELECT count(*) AS n FROM days WHERE user_id='u2'");
    const searchable = await client.execute("SELECT d.user_id FROM days_fts JOIN days d ON d.rowid=days_fts.rowid WHERE days_fts MATCH 'u1 OR u2'");
    assert.equal(ownDays.rows[0]?.n, 0);
    assert.equal(otherDays.rows[0]?.n, 1);
    assert.deepEqual(searchable.rows.map(row => row.user_id), ['u2']);
  } finally {
    state.close();
  }
});

test('deletion ledger gates irreversible work, expires after completion and replays into a restored database', async () => {
  const state = await setup();
  setAccountArchiveStorageForTesting(memoryArchiveStorage().storage);
  let authDeletes = 0;
  let authDeleteError: { code: string } | null = null;
  setAccountDeletionClientFactoryForTesting(() => ({
    auth: { admin: { deleteUser: async () => { authDeletes += 1; return { data: {}, error: authDeleteError }; }, signOut: async () => ({ error: null }) } }
  } as any));
  try {
    const { client } = state;
    const now = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const proofExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await client.execute({ sql: "INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES ('u1','active',0,?,?)", args: [now, now] });
    await client.execute({
      sql: `INSERT INTO account_deletion_challenges(id,user_id,session_digest,email_digest,state,verify_attempts,
        proof_digest,proof_expires_at,expires_at,created_at,updated_at)
        VALUES ('c1','u1','session','email','verified',0,'proof',?,?,?,?)`,
      args: [proofExpiresAt, proofExpiresAt, now, now]
    });
    const accepted = await acceptAccountDeletion({
      userId: 'u1', jobId: '22222222-2222-4222-8222-222222222222', requestKey: 'ledger-request',
      challengeId: 'c1', proofDigest: 'proof', sessionDigest: 'session', now
    });

    setStorageFailureForTesting(new Error('kv unavailable'));
    await processOneAccountDeletionJob();
    setStorageFailureForTesting(null);
    const blocked = await client.execute({ sql: 'SELECT state,phase,error_code FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
    assert.deepEqual({ ...blocked.rows[0] }, { state: 'retrying', phase: 'revoke', error_code: 'ledger_record_failed' });
    assert.equal(authDeletes, 0);

    await client.execute({ sql: 'UPDATE account_deletion_jobs SET next_attempt_at=? WHERE id=?', args: [now, accepted.jobId] });
    for (let step = 0; step < 20; step += 1) {
      await processOneAccountDeletionJob();
      await client.execute({ sql: 'UPDATE account_deletion_jobs SET next_attempt_at=? WHERE id=? AND state<>\'complete\'', args: [now, accepted.jobId] });
      const result = await client.execute({ sql: 'SELECT state FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
      if (result.rows[0]?.state === 'complete') break;
    }
    const stored = storageItemsForTesting('kv').get('account-deletion:u1');
    assert.equal(stored?.ttl, 35 * 24 * 60 * 60);
    assert.equal((stored?.value as any)?.operationId, accepted.jobId);
    assert.ok((stored?.value as any)?.completedAt);

    // A restore from before the acceptance: the account is active again with its content.
    await client.execute("DELETE FROM account_deletion_jobs WHERE user_id='u1'");
    await client.execute("UPDATE account_lifecycle SET state='active',deletion_job_id=NULL,deletion_accepted_at=NULL WHERE user_id='u1'");
    await client.execute({ sql: "INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at) VALUES ('u1','2026-09-08','restored',NULL,'neutral',?,?)", args: [now, now] });
    const [entry] = await listRecordedDeletions();
    assert.equal(await replayAccountDeletion(entry!), 'replayed');
    assert.equal(await replayAccountDeletion(entry!), 'already-deleting');
    const lifecycle = await client.execute("SELECT state,deletion_job_id FROM account_lifecycle WHERE user_id='u1'");
    assert.deepEqual({ ...lifecycle.rows[0] }, { state: 'deleting', deletion_job_id: accepted.jobId });
    const replayed = await client.execute("SELECT state,phase,request_key FROM account_deletion_jobs WHERE user_id='u1'");
    assert.deepEqual({ ...replayed.rows[0] }, { state: 'queued', phase: 'revoke', request_key: `ledger-replay:${accepted.jobId}` });

    // A restored snapshot without the lifecycle row is fenced too.
    await client.execute("DELETE FROM account_deletion_jobs WHERE user_id='u1'");
    await client.execute("DELETE FROM account_lifecycle WHERE user_id='u1'");
    assert.equal(await replayAccountDeletion(entry!), 'replayed');

    // An Auth restore can bring the identity back while D1 still holds the deletion: the replay removes
    // it directly, an identity already gone counts as removed, and a provider failure is reported.
    assert.deepEqual(await replayRecordedDeletions(),
      { recorded: 1, replayed: 0, alreadyDeleting: 1, identitiesRemoved: 1, failed: 0 });
    authDeleteError = { code: 'user_not_found' };
    assert.deepEqual(await replayRecordedDeletions(),
      { recorded: 1, replayed: 0, alreadyDeleting: 1, identitiesRemoved: 0, failed: 0 });
    authDeleteError = { code: 'unexpected_failure' };
    assert.equal((await replayRecordedDeletions()).failed, 1);
  } finally {
    setStorageFailureForTesting(null);
    await storageItemsForTesting('kv').clear();
    state.close();
  }
});

test('RevenueCat transfer aliases stop for explicit resolution without deleting another account', async () => {
  const state = await setup();
  setAccountArchiveStorageForTesting(memoryArchiveStorage().storage);
  setAccountDeletionClientFactoryForTesting(() => ({
    auth: { admin: { deleteUser: async () => ({ data: {}, error: null }) } }
  } as any));
  let providerCalls = 0;
  setAccountDeletionRevenueCatDeleterForTesting(async () => { providerCalls += 1; });
  try {
    const now = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    for (const [userId, appUserId] of [['u1', 'provider-one'], ['u2', 'provider-two']]) {
      await state.client.execute({
        sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
          VALUES (?,'active',0,?,?)`, args: [userId, now, now]
      });
      await state.client.execute({
        sql: `INSERT INTO billing_customers(user_id,environment,app_user_id,created_at,updated_at)
          VALUES (?,'production',?,?,?)`, args: [userId, appUserId, now, now]
      });
    }
    await state.client.execute({
      sql: `INSERT INTO billing_webhook_inbox(id,provider,project_id,environment,event_id,event_type,
        event_timestamp_at,app_user_id,related_app_user_ids,user_id,metadata_json,status,attempts,
        created_at,updated_at)
        VALUES ('transfer','revenuecat','project','production','event','TRANSFER',?,'provider-one',
          '["provider-one","provider-two"]','u1','{}','processed',1,?,?)`, args: [now, now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_deletion_challenges(id,user_id,session_digest,email_digest,state,verify_attempts,
        proof_digest,proof_expires_at,expires_at,created_at,updated_at)
        VALUES ('transfer-challenge','u1','session','email','verified',0,'proof',?,?,?,?)`,
      args: [expiresAt, expiresAt, now, now]
    });
    const accepted = await acceptAccountDeletion({
      userId: 'u1', jobId: '33333333-3333-4333-8333-333333333333', requestKey: 'transfer-request',
      challengeId: 'transfer-challenge', proofDigest: 'proof', sessionDigest: 'session', now
    });
    for (let step = 0; step < 20; step += 1) {
      await processOneAccountDeletionJob();
      const row = await state.client.execute({
        sql: 'SELECT state FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId]
      });
      if (row.rows[0]?.state === 'needs_attention') break;
    }
    const customers = await state.client.execute(
      'SELECT user_id,app_user_id FROM billing_customers ORDER BY user_id'
    );
    assert.deepEqual(customers.rows.map(row => [row.user_id, row.app_user_id]), [['u2', 'provider-two']]);
    const event = await state.client.execute(
      "SELECT app_user_id,related_app_user_ids,user_id FROM billing_webhook_inbox WHERE id='transfer'"
    );
    assert.equal(event.rows[0]?.app_user_id, 'provider-one');
    assert.deepEqual(JSON.parse(String(event.rows[0]?.related_app_user_ids)), ['provider-one', 'provider-two']);
    assert.equal(event.rows[0]?.user_id, 'u2');
    const stopped = await state.client.execute({
      sql: 'SELECT state,phase,error_code,provider_refs_json FROM account_deletion_jobs WHERE id=?',
      args: [accepted.jobId]
    });
    assert.equal(providerCalls, 0);
    assert.equal(stopped.rows[0]?.state, 'needs_attention');
    assert.equal(stopped.rows[0]?.phase, 'providers');
    assert.equal(stopped.rows[0]?.error_code, 'billing_cleanup_failed');
    assert.equal(JSON.parse(String(stopped.rows[0]?.provider_refs_json))[0]?.shared, 1);

    assert.ok(await resolveSharedDeletionProviderIdentity(accepted.jobId));
    await processOneAccountDeletionJob();
    await processOneAccountDeletionJob();
    const completed = await state.client.execute({
      sql: 'SELECT state,phase,revenuecat_deleted FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId]
    });
    assert.equal(completed.rows[0]?.state, 'complete');
    assert.equal(completed.rows[0]?.phase, 'complete');
    assert.equal(completed.rows[0]?.revenuecat_deleted, 1);
  } finally {
    state.close();
  }
});

test('OTP verification atomically admits at most five concurrent provider attempts', async () => {
  const state = await setup();
  try {
    const challenge = await createDeletionChallenge({ userId: 'otp-user', sessionDigest: 'session', emailDigest: 'email' });
    assert.equal(await claimDeletionVerificationAttempt('otp-user', challenge.id, 'wrong-session'), false);
    const claims = await Promise.all(Array.from({ length: 12 }, () =>
      claimDeletionVerificationAttempt('otp-user', challenge.id, 'session')));
    assert.equal(claims.filter(Boolean).length, 5);
    assert.equal(await verifyDeletionChallenge({ userId: 'otp-user', challengeId: challenge.id,
      sessionDigest: 'session', emailDigest: 'email', proofDigest: 'proof' }), true);
    assert.equal(await claimDeletionVerificationAttempt('otp-user', challenge.id, 'session'), false);
  } finally { state.close(); }
});

test('auth and R2 outages do not retain reachable journal data or lose cleanup identities', async () => {
  const state = await setup();
  const memory = memoryArchiveStorage([['users/u1/media/m1/original.jpg', new Uint8Array([1, 2, 3])]]);
  let storageDown = true;
  let authCalls = 0;
  setAccountArchiveStorageForTesting({ ...memory.storage, async listPrefix(...args) {
    if (storageDown) throw new Error('storage_unavailable');
    return memory.storage.listPrefix(...args);
  } });
  setAccountDeletionClientFactoryForTesting(() => ({ auth: { admin: { async deleteUser() {
    authCalls += 1;
    return { error: authCalls === 1 ? { code: 'unexpected_failure', message: 'Unavailable' } : null };
  } } } }) as any);
  try {
    const now = new Date(Date.now() - 3_600_000).toISOString();
    await state.client.execute({ sql: `INSERT INTO days(user_id,date,summary,color,created_at,updated_at)
      VALUES ('u1','2026-09-08','Private journal','neutral',?,?)`, args: [now, now] });
    await state.client.execute({ sql: `INSERT INTO media_storage_objects
      (id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
      VALUES ('object','u1','users/u1/media/m1/original.jpg','m1','original',3,'stored',?,?)`, args: [now, now] });
    await state.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES ('u1','deleting',0,?,?)`, args: [now, now] });
    await state.client.execute({ sql: `INSERT INTO account_deletion_jobs(id,user_id,request_key,state,phase,
      accepted_at,created_at,updated_at) VALUES ('outage-job','u1','outage-request','queued','revoke',?,?,?)`, args: [now, now, now] });
    await processOneAccountDeletionJob();
    await processOneAccountDeletionJob();
    assert.equal((await state.client.execute("SELECT count(*) n FROM days WHERE user_id='u1'")).rows[0]?.n, 0);
    assert.equal((await state.client.execute("SELECT count(*) n FROM media_storage_objects WHERE user_id='u1'")).rows[0]?.n, 1);
    assert.equal((await state.client.execute("SELECT state FROM account_deletion_jobs WHERE id='outage-job'")).rows[0]?.state, 'retrying');
    storageDown = false;
    await state.client.execute("UPDATE account_deletion_jobs SET next_attempt_at=NULL WHERE id='outage-job'");
    for (let step = 0; step < 12; step += 1) await processOneAccountDeletionJob();
    assert.equal((await state.client.execute("SELECT state FROM account_deletion_jobs WHERE id='outage-job'")).rows[0]?.state, 'complete');
    assert.equal(authCalls, 2);
    assert.equal(memory.objects.size, 0);
  } finally { state.close(); }
});

test('RevenueCat outage leaves accepted deletion retryable and later completes', async () => {
  const state = await setup();
  setAccountArchiveStorageForTesting(memoryArchiveStorage().storage);
  let providerCalls = 0;
  setAccountDeletionRevenueCatDeleterForTesting(async () => {
    providerCalls += 1;
    if (providerCalls === 1) throw new Error('revenuecat_delete_temporary');
  });
  try {
    const now = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,deletion_job_id,deletion_accepted_at,created_at,updated_at)
        VALUES ('u1','deleting',0,'55555555-5555-4555-8555-555555555555',?,?,?)`, args: [now, now, now]
    });
    await state.client.execute({
      sql: `INSERT INTO account_deletion_jobs(id,user_id,request_key,state,phase,auth_user_deleted,
        revenuecat_deleted,storage_sweep,late_storage_sweep,attempts,provider_refs_json,
        accepted_at,created_at,updated_at)
        VALUES ('55555555-5555-4555-8555-555555555555','u1','provider-outage','queued','providers',
          1,0,2,1,0,?,?,?,?)`,
      args: [JSON.stringify([{ environment: 'production', appUserId: 'provider-one', shared: false }]), now, now, now]
    });
    await processOneAccountDeletionJob();
    const retrying = await state.client.execute({
      sql: `SELECT state,phase,error_code FROM account_deletion_jobs
        WHERE id='55555555-5555-4555-8555-555555555555'`
    });
    assert.equal(retrying.rows[0]?.state, 'retrying');
    assert.equal(retrying.rows[0]?.phase, 'providers');
    assert.equal(retrying.rows[0]?.error_code, 'billing_cleanup_failed');
    await state.client.execute(`UPDATE account_deletion_jobs SET next_attempt_at='1970-01-01T00:00:00.000Z'
      WHERE id='55555555-5555-4555-8555-555555555555'`);
    await processOneAccountDeletionJob();
    await processOneAccountDeletionJob();
    const completed = await state.client.execute({
      sql: `SELECT state,phase,revenuecat_deleted FROM account_deletion_jobs
        WHERE id='55555555-5555-4555-8555-555555555555'`
    });
    assert.equal(providerCalls, 2);
    assert.equal(completed.rows[0]?.state, 'complete');
    assert.equal(completed.rows[0]?.phase, 'complete');
    assert.equal(completed.rows[0]?.revenuecat_deleted, 1);
  } finally {
    state.close();
  }
});

test('ownership inventory classifies every user-scoped reset table', () => {
  const inventory = JSON.parse(readFileSync(resolve(process.cwd(), 'docs/account-data-ownership.json'), 'utf8'));
  const expected = Object.entries(expectedSchema)
    .filter(([, definition]) => /\buser_id\b/.test(definition.createSql))
    .map(([name]) => name)
    .sort();
  const classified = new Set(Object.keys(inventory.userScopedTables));
  assert.deepEqual(expected.filter(name => !classified.has(name)), []);
  assert.deepEqual(
    [...classified].filter(name => name in expectedSchema && !expected.includes(name)).sort(),
    ['account_export_artifacts', 'account_export_entries', 'account_export_generations', 'account_export_parts']
  );
  assert.deepEqual([...inventory.globalTables].sort(), ['account_runtime_state', 'billing_plan_limits', 'billing_runtime_state', 'public_funnel_counts']);
  const deletionOwned = new Set<string>(ACCOUNT_DELETION_DATABASE_TABLES);
  const separatelyOwned = new Set([
    'account_lifecycle', 'account_deletion_jobs', 'account_storage_producers', 'media_storage_objects', 'media_upload_reservations',
    'analytics_erasure_handoffs', 'billing_web_subscriptions', 'billing_web_payments', 'apple_sign_in_credentials'
  ]);
  assert.deepEqual(
    Object.keys(inventory.userScopedTables).filter(name => !deletionOwned.has(name) && !separatelyOwned.has(name)),
    []
  );
});

test('deletion tombstones suppress delayed provider identities only in their environment', async () => {
  const state = await setup();
  try {
    const now = '2026-09-08T03:00:00.000Z';
    await state.client.execute({
      sql: `INSERT INTO account_deletion_jobs(id,user_id,request_key,state,phase,auth_user_deleted,revenuecat_deleted,
        storage_sweep,attempts,provider_refs_json,accepted_at,created_at,updated_at)
        VALUES ('22222222-2222-4222-8222-222222222222','gone','request-gone','complete','complete',1,1,2,0,?,?,?,?)`,
      args: [JSON.stringify([{ environment: 'production', appUserId: 'opaque-provider-id' }]), now, now, now]
    });
    assert.equal(await billingIdentityIsDeletionSuppressed('production', ['opaque-provider-id']), true);
    assert.equal(await billingIdentityIsDeletionSuppressed('sandbox', ['opaque-provider-id']), false);
    assert.equal(await billingIdentityIsDeletionSuppressed('production', ['someone-else']), false);
    assert.deepEqual(
      [...await deletionSuppressedBillingIdentities('production', ['opaque-provider-id', 'live-provider-id'])],
      ['opaque-provider-id']
    );
  } finally {
    state.close();
  }
});

test('media unlink, orphan reconciliation and abandoned drafts keep the storage ledger exact', async () => {
  const state = await setup();
  try {
    const { client } = state;
    const now = new Date().toISOString();
    const old = new Date(Date.now() - 2 * 24 * 60 * 60_000).toISOString();
    await client.execute({ sql: "INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES ('u1','active',0,?,?)", args: [now, now] });
    const seedMedia = async (id: string, createdAt: string) => {
      await client.execute({
        sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
          VALUES (?,'u1',?,?,'original',3,'stored',?,?), (?,'u1',?,?,'preview',3,'stored',?,?)`,
        args: [`${id}-o`, `users/u1/media/${id}/original.jpg`, id, createdAt, createdAt,
          `${id}-p`, `users/u1/media/${id}/thumb.jpg`, id, createdAt, createdAt]
      });
      await client.execute({
        sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
          original_content_type,thumb_content_type,original_bytes,thumb_bytes,source,created_at,updated_at)
          VALUES ('u1',?,'image','source-preserved',?,?,'image/jpeg','image/jpeg',3,3,'desktop',?,?)`,
        args: [id, `users/u1/media/${id}/original.jpg`, `users/u1/media/${id}/thumb.jpg`, createdAt, createdAt]
      });
    };
    const statuses = async (id: string) => (await client.execute({
      sql: 'SELECT status FROM media_storage_objects WHERE media_id=? ORDER BY role', args: [id]
    })).rows.map(row => row.status);
    const mediaExists = async (id: string) => Number((await client.execute({
      sql: 'SELECT count(*) AS n FROM media WHERE id=?', args: [id]
    })).rows[0]?.n) === 1;

    // A tag-only day keeps its row after its last media is detached; the unlink and the
    // orphan scheduling commit together.
    await client.execute({
      sql: `INSERT INTO days(user_id,date,summary,color,tag_ids_json,created_at,updated_at)
        VALUES ('u1','2026-09-07','','neutral','["t1"]',?,?)`, args: [now, now]
    });
    await seedMedia('m1', now);
    await seedMedia('m2', now);
    await client.execute({ sql: "INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at) VALUES ('u1','2026-09-07','m1',0,?),('u1','2026-09-07','m2',1,?)", args: [now, now] });
    const detached = await detachMediaFromDay('u1', '2026-09-07', 'm1');
    assert.equal(detached.deleted?.originalPathname, 'users/u1/media/m1/original.jpg');
    assert.deepEqual(await statuses('m1'), ['pending_delete', 'pending_delete']);
    assert.equal(await mediaExists('m1'), false);

    // An active export pin keeps the allocation stored without aborting the detach.
    await client.execute({
      sql: `INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,generation,capture_attempts,generated_at,
        progress_entries,progress_bytes,attempts,created_at,updated_at)
        VALUES ('e9','u1','r9','preparing','snapshot',1,0,?,0,0,0,?,?)`, args: [now, now, now]
    });
    await client.execute({
      sql: `INSERT INTO account_export_media_pins(job_id,generation,user_id,media_id,pathname,byte_size,expires_at,created_at)
        VALUES ('e9',1,'u1','m2','users/u1/media/m2/original.jpg',3,?,?)`,
      args: [new Date(Date.now() + 60 * 60_000).toISOString(), now]
    });
    assert.equal((await detachMediaFromDay('u1', '2026-09-07', 'm2')).deleted, null);
    assert.equal(Number((await client.execute("SELECT count(*) AS n FROM day_media WHERE media_id='m2'")).rows[0]?.n), 0);
    assert.deepEqual(await statuses('m2'), ['stored', 'stored']);
    assert.equal(await mediaExists('m2'), true);
    assert.equal(Number((await client.execute("SELECT count(*) AS n FROM days WHERE date='2026-09-07'")).rows[0]?.n), 1);

    // Reconciliation repairs an old unreferenced allocation, skips pinned and referenced ones.
    await seedMedia('m3', old);
    await seedMedia('m4', old);
    await client.execute({ sql: "INSERT INTO story_event_media_drafts(user_id,draft_id,media_id,sort_order,created_at) VALUES ('u1','d-live','m4',0,?)", args: [now] });
    await client.execute("UPDATE media SET created_at='2020-01-01T00:00:00.000Z' WHERE id='m2'");
    assert.equal((await reconcileUnreferencedMedia()).checked, 1);
    assert.deepEqual(await statuses('m3'), ['pending_delete', 'pending_delete']);
    assert.equal(await mediaExists('m3'), false);
    assert.deepEqual(await statuses('m2'), ['stored', 'stored']);
    assert.deepEqual(await statuses('m4'), ['stored', 'stored']);

    // Only drafts untouched for a day expire; their unreferenced media is scheduled.
    await seedMedia('m5', old);
    await client.execute({ sql: "INSERT INTO story_event_media_drafts(user_id,draft_id,media_id,sort_order,created_at) VALUES ('u1','d-old','m5',0,?)", args: [old] });
    assert.equal((await expireAbandonedEventMediaDrafts()).expired, 1);
    assert.deepEqual(await statuses('m5'), ['pending_delete', 'pending_delete']);
    assert.equal(await mediaExists('m5'), false);
    assert.equal(Number((await client.execute("SELECT count(*) AS n FROM story_event_media_drafts WHERE draft_id='d-live'")).rows[0]?.n), 1);
  } finally {
    state.close();
  }
});

const appleKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
function useAppleTestConfig() {
  Object.assign(process.env, {
    APPLE_TEAM_ID: 'TEAM123456', APPLE_SIGN_IN_KEY_ID: 'KEY1234567',
    APPLE_SIGN_IN_PRIVATE_KEY: appleKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    APPLE_BUNDLE_ID: 'co.allmydays.app', APPLE_SERVICES_ID: 'co.allmydays.app.auth',
    APPLE_CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString('base64')
  });
  const config = appleSignInConfig();
  assert.ok(config);
  return config;
}

test('Apple client secret is an ES256 JWT Apple can verify with the key', async () => {
  const config = useAppleTestConfig();
  const { secret, expiresAt } = await createAppleClientSecret(config, 'co.allmydays.app.auth', { ttlSeconds: 400 * 24 * 3600, now: 0 });
  const [header, payload, signature] = secret.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header!, 'base64url').toString()), { alg: 'ES256', kid: 'KEY1234567' });
  const claims = JSON.parse(Buffer.from(payload!, 'base64url').toString());
  assert.equal(claims.iss, 'TEAM123456');
  assert.equal(claims.sub, 'co.allmydays.app.auth');
  assert.equal(claims.aud, 'https://appleid.apple.com');
  assert.equal(claims.exp - claims.iat, 15_777_000, 'lifetime is capped at Apple\'s six months');
  assert.equal(expiresAt.getTime(), 15_777_000_000);
  assert.ok(verifySignature('sha256', Buffer.from(`${header}.${payload}`),
    { key: appleKeys.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url')));
});

test('Apple refresh tokens are sealed at rest and readable only with the configured key', async () => {
  const config = useAppleTestConfig();
  const sealed = await sealAppleToken(config, 'apple-refresh-token');
  assert.match(sealed, /^v1\./);
  assert.ok(!sealed.includes('apple-refresh-token'));
  assert.equal(await openAppleToken(config, sealed), 'apple-refresh-token');
  await assert.rejects(openAppleToken({ ...config, encryptionKey: randomBytes(32).toString('base64') }, sealed));
});

test('deletion revokes Apple sign-in, retries failures and completes only after revocation', async () => {
  const state = await setup();
  const config = useAppleTestConfig();
  setAccountArchiveStorageForTesting(memoryArchiveStorage().storage);
  setAccountDeletionClientFactoryForTesting(() => ({
    auth: { admin: { deleteUser: async () => ({ data: {}, error: null }) } }
  } as any));
  setAccountDeletionRevenueCatDeleterForTesting(async () => undefined);
  const revoked: Array<[string, string]> = [];
  let appleAvailable = false;
  setAccountDeletionAppleRevokerForTesting(async (_config, clientId, token) => {
    if (!appleAvailable) throw new AppleRequestError('unavailable', true);
    revoked.push([clientId, token]);
  });
  try {
    const now = new Date('2026-10-14T00:00:00.000Z');
    await state.client.execute({ sql: "INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES ('u1','active',0,?,?)",
      args: [now.toISOString(), now.toISOString()] });
    await saveAppleCredential({ userId: 'u1', clientId: config.bundleId, appleSub: 'apple-sub',
      refreshToken: await sealAppleToken(config, 'native-token') });
    const proofExpiresAt = new Date(now.getTime() + 5 * 60_000).toISOString();
    await state.client.execute({
      sql: `INSERT INTO account_deletion_challenges(id,user_id,session_digest,email_digest,state,verify_attempts,
        proof_digest,proof_expires_at,expires_at,created_at,updated_at) VALUES ('c1','u1','session','email','verified',1,'proof',?,?,?,?)`,
      args: [proofExpiresAt, proofExpiresAt, now.toISOString(), now.toISOString()]
    });
    const accepted = await acceptAccountDeletion({
      userId: 'u1', jobId: '22222222-2222-4222-8222-222222222222', requestKey: 'apple-request',
      challengeId: 'c1', proofDigest: 'proof', sessionDigest: 'session', now: now.toISOString()
    });
    // The deleting gate stops a late credential capture from creating a token nobody revokes.
    await assert.rejects(saveAppleCredential({ userId: 'u1', clientId: config.servicesId, appleSub: 'apple-sub',
      refreshToken: 'late' }), (error: any) => /account_inactive/.test(String(error?.cause?.message ?? error?.message)));

    for (let step = 0; step < 20; step += 1) {
      await processOneAccountDeletionJob();
      await state.client.execute({ sql: "UPDATE account_deletion_jobs SET next_attempt_at=NULL WHERE id=? AND state='retrying'", args: [accepted.jobId] });
    }
    const blocked = await state.client.execute({ sql: 'SELECT state,error_code FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
    assert.notEqual(blocked.rows[0]?.state, 'complete');
    assert.equal(blocked.rows[0]?.error_code, 'apple_revoke_failed');
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM apple_sign_in_credentials WHERE user_id='u1'")).rows[0]?.n, 1);
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM days WHERE user_id='u1'")).rows[0]?.n, 0);

    appleAvailable = true;
    await retryAccountDeletionJob(accepted.jobId);
    for (let step = 0; step < 20; step += 1) {
      await processOneAccountDeletionJob();
      const row = await state.client.execute({ sql: 'SELECT state FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
      if (row.rows[0]?.state === 'complete') break;
      await state.client.execute({ sql: "UPDATE account_deletion_jobs SET next_attempt_at=NULL WHERE id=?", args: [accepted.jobId] });
    }
    const completed = await state.client.execute({ sql: 'SELECT state FROM account_deletion_jobs WHERE id=?', args: [accepted.jobId] });
    assert.equal(completed.rows[0]?.state, 'complete');
    assert.deepEqual(revoked, [[config.bundleId, 'native-token']]);
    assert.equal((await state.client.execute("SELECT count(*) AS n FROM apple_sign_in_credentials")).rows[0]?.n, 0);
  } finally {
    state.close();
  }
});

test('deletion re-authentication accepts only a recent OAuth sign-in of the same user', async () => {
  const token = (amr: unknown) => `h.${Buffer.from(JSON.stringify({ amr })).toString('base64url')}.s`;
  const now = Date.parse('2026-10-14T00:00:00.000Z');
  const seconds = Math.floor(now / 1000);
  const check = async (bearer: string, userId = 'u1') => {
    setSupabaseServerAuthForTesting({ client: { auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) } } });
    const event = createH3Event({ headers: { authorization: `Bearer ${bearer}` } } as any, {} as any);
    try { return await hasRecentOAuthSignIn(event, 'u1', now); } finally { setSupabaseServerAuthForTesting(null); }
  };
  assert.equal(await check(token([{ method: 'oauth', timestamp: seconds - 60 }])), true);
  assert.equal(await check(token([{ method: 'oauth', timestamp: seconds - 11 * 60 }])), false);
  assert.equal(await check(token([{ method: 'password', timestamp: seconds }])), false);
  assert.equal(await check(token([{ method: 'oauth', timestamp: seconds }]), 'u2'), false);
  assert.equal(await check('not-a-jwt'), false);
});

test('preference writes bind few values for any patch size and never lose a concurrent or irreversible change', async () => {
  const state = await setup();
  try {
    let maxParams = 0;
    setDbClientForTesting(drizzle(state.client, { schema, logger: { logQuery: (_query, params) => { maxParams = Math.max(maxParams, params.length); } } }) as any);
    const full = userPreferencesSchema.parse({});
    // A sign-in pushes the whole object (~48 keys); D1 rejects statements binding over 100 values.
    await upsertUserPreferences('user-a', full);
    await upsertUserPreferences('user-a', { ...full, theme: 'light' });
    assert.ok(Object.keys(full).length > 40);
    assert.ok(maxParams <= 10, `bound ${maxParams} values`);

    await Promise.all([upsertUserPreferences('user-a', { weekStartsOn: 0 }), upsertUserPreferences('user-a', { expandMonthsWithData: true })]);
    const afterConcurrent = await upsertUserPreferences('user-a', {});
    assert.equal(afterConcurrent.prefs.weekStartsOn, 0);
    assert.equal(afterConcurrent.prefs.expandMonthsWithData, true);
    assert.equal(afterConcurrent.prefs.theme, 'light');

    await upsertUserPreferences('user-a', { lifeSetupDismissed: true, examplesDismissed: { ...full.examplesDismissed, journal: true } });
    const undone = await upsertUserPreferences('user-a', { lifeSetupDismissed: false, examplesDismissed: { ...full.examplesDismissed, story: true } });
    assert.equal(undone.prefs.lifeSetupDismissed, true);
    assert.equal(undone.prefs.examplesDismissed.journal, true);
    assert.equal(undone.prefs.examplesDismissed.story, true);

    // One invalid stored value must not reset or overwrite the other settings (Astra review, 2026-10-21).
    const stored = { ...full, theme: 'not-a-theme', displayName: 'Rohit', lifeSetupDismissed: true, futureKey: 'kept' };
    await state.client.execute({ sql: 'INSERT INTO user_preferences VALUES (?, ?, ?)', args: ['user-b', JSON.stringify(stored), '2026-10-01T00:00:00.000Z'] });
    const repaired = await upsertUserPreferences('user-b', { weekStartsOn: 0 });
    assert.equal(repaired.prefs.displayName, 'Rohit');
    assert.equal(repaired.prefs.lifeSetupDismissed, true);
    assert.equal(repaired.prefs.weekStartsOn, 0);
    const raw = JSON.parse(String((await state.client.execute("SELECT prefs FROM user_preferences WHERE user_id = 'user-b'")).rows[0]?.prefs));
    assert.equal(raw.futureKey, 'kept');
    assert.equal(raw.displayName, 'Rohit');
  } finally {
    state.close();
  }
});

test('signing out revokes that session\'s media links; other sessions and unexpired v1 links keep working (K28)', async () => {
  const state = await setup();
  const previous = process.env.MEDIA_ACCESS_SIGNING_SECRET;
  process.env.MEDIA_ACCESS_SIGNING_SECRET = 'test-only-media-access-secret-32-chars';
  try {
    await ensureVerifiedAccountLifecycle('media-user');
    const read = (token: string) => requireMediaReaderAccess(createH3Event({
      headers: { host: 'app.example.test' }, method: 'GET', url: `/api/media/m1/thumb?access=${encodeURIComponent(token)}`
    } as any, {} as any));
    const phone = (await createMediaAccessToken('media-user', 'session-phone'))!.token;
    const tablet = (await createMediaAccessToken('media-user', 'session-tablet'))!.token;
    assert.equal((await read(phone)).userId, 'media-user');

    await revokeMediaAccessSession('session-phone');
    await assert.rejects(read(phone), (reason: any) => reason?.statusCode === 401);
    assert.equal((await read(tablet)).userId, 'media-user');

    // Issued before sessions were bound: still honoured until its own expiry.
    const expires = Date.now() + 60 * 60_000;
    const body = Buffer.from(JSON.stringify({ v: 1, sub: 'media-user', expires })).toString('base64url');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(process.env.MEDIA_ACCESS_SIGNING_SECRET),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`all-my-days:media-access:v1:${body}`));
    assert.equal((await read(`${body}.${Buffer.from(signature).toString('base64url')}`)).userId, 'media-user');
  } finally {
    if (previous === undefined) delete process.env.MEDIA_ACCESS_SIGNING_SECRET;
    else process.env.MEDIA_ACCESS_SIGNING_SECRET = previous;
    state.close();
  }
});
