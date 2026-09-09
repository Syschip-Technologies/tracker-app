import crypto from 'node:crypto';
import { and, asc, eq, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { executeD1Batch, getDb } from '../db/client';
import {
  accountExportArtifacts, accountExportEntries, accountExportGenerations,
  accountExportJobs, accountExportMediaPins, accountExportParts
} from '../db/schema';
import {
  acquireExportPinsPage, createManifest, getContentRevision, nextAccountExportDataFragment,
  nextAccountJournalMarkdownFragment, releaseExportPins, renewExportPins, type AccountExportDataCursor
} from '../db/repositories/accountExports';
import { ACCOUNT_EXPORT_RETENTION_MS } from '~~/lib/domain/accountExport';
import {
  ZIP64_CENTRAL_FIXED_BYTES, ZIP64_FOOTER_BYTES, combineCrc32, crc32, crc32Update,
  finalizedCrc32, zipCentralRecord, zipFooter, zipLocalHeader, zipPathBytes, type ZipStoreEntry
} from '~~/lib/archive/zipStore';
import { getAccountArchiveStorage, type ArchiveUploadedPart } from './accountArchiveStorage';

const encoder = new TextEncoder();
const LEASE_MS = 10 * 60 * 1000;
const RETRY_LIMIT = 8;
const CRC_CHUNK_BYTES = 4 * 1024 * 1024;
const MULTIPART_PART_BYTES = 16 * 1024 * 1024;
const ARCHIVE_READ_BYTES = 8 * 1024 * 1024;
const R2_MAX_MULTIPART_PARTS = 10_000;
const R2_MAX_PART_BYTES = 5 * 1024 * 1024 * 1024;
const R2_MAX_OBJECT_BYTES = 5 * 1024 * 1024 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 100_000;
const MAX_ARCHIVE_ARTIFACTS = 100_000;
const SNAPSHOT_FRAGMENT_MAX_BYTES = 2 * 1024 * 1024;
const PARTS_PER_TICK = 2;
const STALLED_AFTER_MS = 24 * 60 * 60 * 1000;
const SCRATCH_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const SNAPSHOT_STEPS_PER_TICK = 6;
const SNAPSHOT_TICK_MS = 15_000;
const PLAN_PAGE_ROWS = 25;

type ExportJob = typeof accountExportJobs.$inferSelect;
type ExportGeneration = typeof accountExportGenerations.$inferSelect;
type ExportEntry = typeof accountExportEntries.$inferSelect;

const nowIso = () => new Date().toISOString();
const scratchPath = (job: ExportJob, key: string) => (
  `account-export-scratch/users/${job.userId}/${job.id}/${job.generation}/${key}`
);
const archivePath = (job: ExportJob) => (
  `account-exports/users/${job.userId}/${job.id}/${job.generation}/AllMyDays-Export.zip`
);

type SnapshotCursor =
  | { document: 'data'; sequence: number; state: AccountExportDataCursor }
  | { document: 'journal'; sequence: number; dayCursor: string | null }
  | { document: 'manifest'; sequence: 0 }
  | { document: 'pins'; mediaCursor: string | null }
  | { document: 'seal' }
  | { document: 'checksum' }
  | { document: 'reset' };

function parseSnapshotCursor(value: string | null): SnapshotCursor {
  if (!value) return { document: 'data', sequence: 0, state: { section: 'header' } };
  const parsed = JSON.parse(value) as SnapshotCursor;
  if (!parsed || !['data', 'journal', 'manifest', 'pins', 'seal', 'checksum', 'reset'].includes(parsed.document)) {
    throw new Error('snapshot_checkpoint_invalid');
  }
  return parsed;
}

async function ensureGeneration(job: ExportJob): Promise<ExportGeneration> {
  const createdAt = job.generation === 1 ? job.createdAt : nowIso();
  const scratchExpiresAt = new Date(Date.parse(createdAt) + SCRATCH_MAX_MS).toISOString();
  await getDb().insert(accountExportGenerations).values({
    jobId: job.id,
    generation: job.generation,
    progressAt: createdAt,
    scratchExpiresAt,
    createdAt
  }).onConflictDoNothing().run();
  const generation = await getDb().select().from(accountExportGenerations).where(and(
    eq(accountExportGenerations.jobId, job.id),
    eq(accountExportGenerations.generation, job.generation)
  )).get();
  if (!generation) throw new Error('export_generation_unavailable');
  return generation;
}

function fencedGeneration(job: ExportJob) {
  return and(
    eq(accountExportGenerations.jobId, job.id),
    eq(accountExportGenerations.generation, job.generation),
    sql`EXISTS (SELECT 1 FROM account_export_jobs fence_job
      WHERE fence_job.id=${job.id} AND fence_job.generation=${job.generation}
        AND fence_job.lease_token=${job.leaseToken})`
  );
}

async function stageFragment(
  job: ExportJob,
  documentPath: 'data.json' | 'journal.md' | 'manifest.json',
  sequence: number,
  fragment: string,
  next: SnapshotCursor
) {
  if (!job.leaseToken) throw new Error('export_lease_lost');
  const bytes = encoder.encode(fragment);
  if (bytes.byteLength > SNAPSHOT_FRAGMENT_MAX_BYTES) throw new Error('export_row_too_large');
  const key = `${documentPath}/${String(sequence).padStart(12, '0')}`;
  const pathname = scratchPath(job, key);
  async function* content() { yield bytes; }
  const stored = await getAccountArchiveStorage().put(
    pathname,
    content(),
    documentPath === 'journal.md' ? 'text/markdown; charset=utf-8' : 'application/json; charset=utf-8'
  );
  if (stored.size !== bytes.byteLength) throw new Error('archive_storage_size_mismatch');
  const expectedCursor = job.snapshotCursorJson;
  const nextCursor = JSON.stringify(next);
  const now = nowIso();
  await executeD1Batch([
    {
      sql: `INSERT INTO account_export_artifacts
        (job_id,generation,artifact_key,document_path,sequence,pathname,byte_size,crc32,created_at)
        SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (
          SELECT 1 FROM account_export_jobs
          WHERE id=? AND generation=? AND state='preparing' AND phase='snapshot'
            AND lease_token=? AND snapshot_cursor_json IS ?)
        ON CONFLICT(job_id,generation,artifact_key) DO NOTHING`,
      params: [job.id, job.generation, key, documentPath, sequence, pathname, bytes.byteLength,
        crc32(bytes), now, job.id, job.generation, job.leaseToken, expectedCursor]
    },
    {
      sql: `UPDATE account_export_jobs SET snapshot_cursor_json=?,progress_entries=progress_entries+1,
          progress_bytes=progress_bytes+?,updated_at=?
        WHERE id=? AND generation=? AND state='preparing' AND phase='snapshot'
          AND lease_token=? AND snapshot_cursor_json IS ?`,
      params: [nextCursor, bytes.byteLength, now, job.id, job.generation, job.leaseToken, expectedCursor]
    },
    {
      sql: `UPDATE account_export_generations SET progress_at=?
        WHERE job_id=? AND generation=? AND EXISTS (
          SELECT 1 FROM account_export_jobs WHERE id=? AND generation=?
            AND lease_token=? AND snapshot_cursor_json=?)`,
      params: [now, job.id, job.generation, job.id, job.generation, job.leaseToken, nextCursor]
    }
  ]);
  const current = await getDb().select({ cursor: accountExportJobs.snapshotCursorJson }).from(accountExportJobs)
    .where(and(eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation))).get();
  if (current?.cursor !== nextCursor) {
    await getAccountArchiveStorage().delete(pathname).catch(() => undefined);
    throw new Error('export_lease_lost');
  }
  job.snapshotCursorJson = nextCursor;
}

async function ensureSnapshotIdentity(job: ExportJob): Promise<ExportJob> {
  if (job.snapshotRevision != null && job.snapshotAt) return job;
  const revision = await getContentRevision(job.userId);
  const snapshotAt = nowIso();
  await getDb().update(accountExportJobs).set({
    state: 'preparing', snapshotRevision: revision, snapshotAt, generatedAt: snapshotAt, updatedAt: snapshotAt
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
    eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
  return { ...job, state: 'preparing', snapshotRevision: revision, snapshotAt, generatedAt: snapshotAt };
}

async function checksumNextPinnedMedia(job: ExportJob) {
  const pin = await getDb().select().from(accountExportMediaPins).where(and(
    eq(accountExportMediaPins.jobId, job.id), eq(accountExportMediaPins.generation, job.generation),
    isNull(accountExportMediaPins.crc32)
  )).orderBy(asc(accountExportMediaPins.mediaId)).limit(1).get();
  if (!pin) return 0;
  const storage = getAccountArchiveStorage();
  const head = await storage.head(pin.pathname);
  if (!head || head.size !== pin.byteSize) throw new Error('media_unavailable');
  const remaining = pin.byteSize - pin.crcOffset;
  const length = Math.min(CRC_CHUNK_BYTES, remaining);
  const bytes = length ? await storage.readRange(pin.pathname, pin.crcOffset, length) : new Uint8Array();
  if (!bytes || bytes.byteLength !== length) throw new Error('media_unavailable');
  const nextState = crc32Update(pin.crcState, bytes);
  const nextOffset = pin.crcOffset + bytes.byteLength;
  const now = nowIso();
  await executeD1Batch([{
    sql: `UPDATE account_export_media_pins SET crc_state=?,crc_offset=?,crc32=?
      WHERE job_id=? AND generation=? AND pathname=? AND crc_offset=?
        AND EXISTS (SELECT 1 FROM account_export_jobs
          WHERE id=? AND generation=? AND lease_token=? AND state='preparing')`,
    params: [nextState, nextOffset, nextOffset === pin.byteSize ? finalizedCrc32(nextState) : null,
      job.id, job.generation, pin.pathname, pin.crcOffset, job.id, job.generation, job.leaseToken]
  }, {
    sql: `UPDATE account_export_generations SET progress_at=?
      WHERE job_id=? AND generation=? AND EXISTS (
        SELECT 1 FROM account_export_media_pins WHERE job_id=? AND generation=?
          AND pathname=? AND crc_offset=?)`,
    params: [now, job.id, job.generation, job.id, job.generation, pin.pathname, nextOffset]
  }]);
  return Math.max(1, bytes.byteLength);
}

async function finishSnapshotReset(job: ExportJob) {
  await releaseExportPins(job.id, job.generation, job.leaseToken!);
  await getDb().delete(accountExportArtifacts).where(and(
    eq(accountExportArtifacts.jobId, job.id), eq(accountExportArtifacts.generation, job.generation)
  )).run();
  await getDb().delete(accountExportEntries).where(and(
    eq(accountExportEntries.jobId, job.id), eq(accountExportEntries.generation, job.generation)
  )).run();
  await getDb().delete(accountExportGenerations).where(and(
    eq(accountExportGenerations.jobId, job.id), eq(accountExportGenerations.generation, job.generation)
  )).run();
  const attempts = job.captureAttempts + 1;
  if (attempts >= 3) throw new Error('snapshot_changed_too_often');
  const nextGeneration = job.generation + 1;
  const now = nowIso();
  await getDb().update(accountExportJobs).set({
    generation: nextGeneration, captureAttempts: attempts, snapshotRevision: null, snapshotAt: null,
    snapshotCursorJson: null,
    generatedAt: now, progressEntries: 0, progressBytes: 0, totalEntries: null, totalBytes: null,
    archivePathname: null, multipartUploadId: null, multipartPartSize: null, archiveBytes: null,
    phase: 'snapshot', nextAttemptAt: now, updatedAt: now, leaseToken: null, leaseExpiresAt: null
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
    eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
}

async function beginSnapshotReset(job: ExportJob) {
  await getDb().update(accountExportJobs).set({
    snapshotCursorJson: JSON.stringify({ document: 'reset' }), nextAttemptAt: nowIso(), updatedAt: nowIso()
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
    eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
}

async function advanceSnapshotCursor(job: ExportJob, next: SnapshotCursor) {
  const expected = job.snapshotCursorJson;
  const nextJson = JSON.stringify(next);
  const now = nowIso();
  await executeD1Batch([{
    sql: `UPDATE account_export_jobs SET snapshot_cursor_json=?,next_attempt_at=?,updated_at=?
      WHERE id=? AND generation=? AND state='preparing' AND phase='snapshot'
        AND lease_token=? AND snapshot_cursor_json IS ?`,
    params: [nextJson, now, now, job.id, job.generation, job.leaseToken, expected]
  }, {
    sql: `UPDATE account_export_generations SET progress_at=?
      WHERE job_id=? AND generation=? AND EXISTS (
        SELECT 1 FROM account_export_jobs WHERE id=? AND generation=?
          AND lease_token=? AND snapshot_cursor_json=?)`,
    params: [now, job.id, job.generation, job.id, job.generation, job.leaseToken, nextJson]
  }]);
  const current = await getDb().select({ cursor: accountExportJobs.snapshotCursorJson }).from(accountExportJobs)
    .where(eq(accountExportJobs.id, job.id)).get();
  if (current?.cursor !== nextJson) throw new Error('export_lease_lost');
  job.snapshotCursorJson = nextJson;
}

async function sealSnapshot(job: ExportJob) {
  const expected = job.snapshotCursorJson;
  const sealedAt = nowIso();
  await executeD1Batch([{
    sql: `UPDATE account_export_generations SET snapshot_sealed_at=?,progress_at=?
      WHERE job_id=? AND generation=? AND snapshot_sealed_at IS NULL
        AND EXISTS (SELECT 1 FROM account_export_jobs
          WHERE id=? AND generation=? AND state='preparing' AND phase='snapshot'
            AND lease_token=? AND snapshot_cursor_json IS ?)
        AND EXISTS (SELECT 1 FROM account_lifecycle
          WHERE user_id=? AND state='active' AND content_revision=?)`,
    params: [sealedAt, sealedAt, job.id, job.generation, job.id, job.generation,
      job.leaseToken, expected, job.userId, job.snapshotRevision]
  }, {
    sql: `UPDATE account_export_jobs SET snapshot_cursor_json=?,next_attempt_at=?,updated_at=?
      WHERE id=? AND generation=? AND state='preparing' AND phase='snapshot'
        AND lease_token=? AND snapshot_cursor_json IS ?
        AND EXISTS (SELECT 1 FROM account_export_generations
          WHERE job_id=? AND generation=? AND snapshot_sealed_at=?)`,
    params: [JSON.stringify({ document: 'checksum' }), sealedAt, sealedAt,
      job.id, job.generation, job.leaseToken, expected, job.id, job.generation, sealedAt]
  }]);
  const generation = await getDb().select().from(accountExportGenerations).where(and(
    eq(accountExportGenerations.jobId, job.id), eq(accountExportGenerations.generation, job.generation)
  )).get();
  if (!generation?.snapshotSealedAt) return false;
  job.snapshotCursorJson = JSON.stringify({ document: 'checksum' });
  return true;
}

async function cleanupScratchBatch(job: ExportJob, limit = 50) {
  const prefix = `account-export-scratch/users/${job.userId}/${job.id}/`;
  const listed = await getAccountArchiveStorage().listPrefix(prefix, null, limit);
  if (listed.paths.some(pathname => !pathname.startsWith(prefix) || pathname.includes('..') || pathname.includes('\\'))) {
    throw new Error('archive_cleanup_path_invalid');
  }
  const results = await Promise.allSettled(listed.paths.map(pathname => getAccountArchiveStorage().delete(pathname)));
  if (results.some(result => result.status === 'rejected')) throw new Error('archive_cleanup_failed');
  if (listed.paths.length) {
    await getDb().delete(accountExportArtifacts).where(and(
      eq(accountExportArtifacts.jobId, job.id),
      inArray(accountExportArtifacts.pathname, listed.paths)
    )).run();
  }
  if (listed.paths.length >= limit || listed.cursor) return false;
  await getDb().delete(accountExportArtifacts).where(and(
    eq(accountExportArtifacts.jobId, job.id)
  )).run();
  return true;
}

type PlanCursor = {
  stage: 'documents' | 'media';
  documentIndex: number;
  sequence: number;
  mediaCursor: string | null;
  entryIndex: number;
  archiveOffset: number;
  centralSize: number;
  documentBytes: number;
  documentCrc: number | null;
  artifactCount: number;
};

const DOCUMENT_PATHS = ['manifest.json', 'data.json', 'journal.md'] as const;

function initialPlanCursor(): PlanCursor {
  return {
    stage: 'documents', documentIndex: 0, sequence: 0, mediaCursor: null,
    entryIndex: 0, archiveOffset: 0, centralSize: 0,
    documentBytes: 0, documentCrc: null, artifactCount: 0
  };
}

function parsePlanCursor(value: string | null): PlanCursor {
  if (!value) return initialPlanCursor();
  const parsed = JSON.parse(value) as PlanCursor;
  if (!parsed || !['documents', 'media'].includes(parsed.stage)
    || !Number.isSafeInteger(parsed.entryIndex) || !Number.isSafeInteger(parsed.archiveOffset)) {
    throw new Error('archive_plan_incomplete');
  }
  return parsed;
}

function entryInsertStatement(job: ExportJob, entry: Omit<ExportEntry, 'jobId' | 'generation' | 'createdAt'>) {
  return {
    sql: `INSERT INTO account_export_entries
      (job_id,generation,entry_index,path,byte_size,crc32,local_offset,central_offset,source_kind,source_ref,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    params: [job.id, job.generation, entry.entryIndex, entry.path, entry.byteSize, entry.crc32,
      entry.localOffset, entry.centralOffset, entry.sourceKind, entry.sourceRef, nowIso()]
  };
}

async function processDocumentPlanPage(job: ExportJob, generation: ExportGeneration, cursor: PlanCursor) {
  const documentPath = DOCUMENT_PATHS[cursor.documentIndex];
  if (!documentPath) throw new Error('archive_plan_incomplete');
  const rows = await getDb().select().from(accountExportArtifacts).where(and(
    eq(accountExportArtifacts.jobId, job.id), eq(accountExportArtifacts.generation, job.generation),
    eq(accountExportArtifacts.documentPath, documentPath),
    sql`${accountExportArtifacts.sequence} >= ${cursor.sequence}`
  )).orderBy(asc(accountExportArtifacts.sequence)).limit(PLAN_PAGE_ROWS).all();
  if (!rows.length && cursor.sequence === 0) throw new Error('archive_plan_incomplete');
  let sequence = cursor.sequence;
  let documentBytes = cursor.documentBytes;
  let documentCrc = cursor.documentCrc;
  const statements: Array<{ sql: string; params?: unknown[] }> = [];
  for (const row of rows) {
    if (row.sequence !== sequence || row.crc32 == null || cursor.artifactCount + (sequence - cursor.sequence) >= MAX_ARCHIVE_ARTIFACTS) {
      throw new Error(row.sequence !== sequence || row.crc32 == null ? 'archive_plan_incomplete' : 'archive_platform_limit');
    }
    statements.push({
      sql: `UPDATE account_export_artifacts SET entry_index=?,zip_path=?,local_offset=?
        WHERE job_id=? AND generation=? AND artifact_key=? AND EXISTS (
          SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND lease_token=?)`,
      params: [cursor.entryIndex, documentPath, documentBytes, job.id, job.generation, row.artifactKey,
        job.id, job.generation, job.leaseToken]
    });
    documentCrc = documentCrc == null ? row.crc32 : combineCrc32(documentCrc, row.crc32, row.byteSize);
    documentBytes += row.byteSize;
    sequence += 1;
  }
  let next: PlanCursor = {
    ...cursor,
    sequence,
    documentBytes,
    documentCrc,
    artifactCount: cursor.artifactCount + rows.length
  };
  if (rows.length < PLAN_PAGE_ROWS) {
    if (documentCrc == null) throw new Error('archive_plan_incomplete');
    const entry = {
      entryIndex: cursor.entryIndex,
      path: documentPath,
      byteSize: documentBytes,
      crc32: documentCrc,
      localOffset: cursor.archiveOffset,
      centralOffset: cursor.centralSize,
      sourceKind: 'artifact',
      sourceRef: documentPath
    } as const;
    statements.push(entryInsertStatement(job, entry));
    const nextOffset = cursor.archiveOffset + zipLocalHeader(entry).byteLength + documentBytes;
    const nextCentral = cursor.centralSize + ZIP64_CENTRAL_FIXED_BYTES + zipPathBytes(documentPath).byteLength;
    next = cursor.documentIndex + 1 < DOCUMENT_PATHS.length
      ? { ...next, documentIndex: cursor.documentIndex + 1, sequence: 0,
          entryIndex: cursor.entryIndex + 1, archiveOffset: nextOffset, centralSize: nextCentral,
          documentBytes: 0, documentCrc: null }
      : { ...next, stage: 'media', mediaCursor: null, sequence: 0,
          entryIndex: cursor.entryIndex + 1, archiveOffset: nextOffset, centralSize: nextCentral,
          documentBytes: 0, documentCrc: null };
  }
  const nextJson = JSON.stringify(next);
  statements.push({
    sql: `UPDATE account_export_generations SET plan_cursor_json=?,progress_at=?
      WHERE job_id=? AND generation=? AND plan_cursor_json IS ? AND EXISTS (
        SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND lease_token=? AND state='preparing')`,
    params: [nextJson, nowIso(), job.id, job.generation, generation.planCursorJson,
      job.id, job.generation, job.leaseToken]
  });
  await executeD1Batch(statements);
}

async function processMediaPlanPage(job: ExportJob, generation: ExportGeneration, cursor: PlanCursor) {
  const rows = await getDb().select().from(accountExportMediaPins).where(and(
    eq(accountExportMediaPins.jobId, job.id), eq(accountExportMediaPins.generation, job.generation),
    cursor.mediaCursor ? gt(accountExportMediaPins.mediaId, cursor.mediaCursor) : undefined
  )).orderBy(asc(accountExportMediaPins.mediaId)).limit(PLAN_PAGE_ROWS).all();
  let entryIndex = cursor.entryIndex;
  let archiveOffset = cursor.archiveOffset;
  let centralSize = cursor.centralSize;
  const statements: Array<{ sql: string; params?: unknown[] }> = [];
  for (const pin of rows) {
    if (pin.crc32 == null || !pin.zipPath || entryIndex >= MAX_ARCHIVE_ENTRIES) {
      throw new Error(entryIndex >= MAX_ARCHIVE_ENTRIES ? 'archive_platform_limit' : 'archive_plan_incomplete');
    }
    const entry = {
      entryIndex, path: pin.zipPath, byteSize: pin.byteSize, crc32: pin.crc32,
      localOffset: archiveOffset, centralOffset: centralSize,
      sourceKind: 'media', sourceRef: pin.pathname
    } as const;
    statements.push(entryInsertStatement(job, entry), {
      sql: `UPDATE account_export_media_pins SET entry_index=?,local_offset=?
        WHERE job_id=? AND generation=? AND pathname=? AND EXISTS (
          SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND lease_token=?)`,
      params: [entryIndex, archiveOffset, job.id, job.generation, pin.pathname,
        job.id, job.generation, job.leaseToken]
    });
    archiveOffset += zipLocalHeader(entry).byteLength + pin.byteSize;
    centralSize += ZIP64_CENTRAL_FIXED_BYTES + zipPathBytes(pin.zipPath).byteLength;
    entryIndex += 1;
  }
  const next: PlanCursor = {
    ...cursor,
    mediaCursor: rows.at(-1)?.mediaId ?? cursor.mediaCursor,
    entryIndex,
    archiveOffset,
    centralSize
  };
  const now = nowIso();
  if (rows.length < PLAN_PAGE_ROWS) {
    const totalSize = archiveOffset + centralSize + ZIP64_FOOTER_BYTES;
    const partSize = chooseMultipartPartSize(totalSize);
    statements.push({
      sql: `UPDATE account_export_generations SET plan_cursor_json=?,progress_at=?,entry_count=?,central_offset=?,central_size=?
        WHERE job_id=? AND generation=? AND plan_cursor_json IS ? AND snapshot_sealed_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND lease_token=? AND state='preparing')`,
      params: [JSON.stringify(next), now, entryIndex, archiveOffset, centralSize,
        job.id, job.generation, generation.planCursorJson, job.id, job.generation, job.leaseToken]
    }, {
      sql: `UPDATE account_export_jobs SET phase='archive',archive_pathname=?,archive_bytes=?,multipart_part_size=?,
          total_entries=?,total_bytes=?,progress_entries=0,progress_bytes=0,next_attempt_at=?,updated_at=?
        WHERE id=? AND generation=? AND state='preparing' AND phase='snapshot' AND lease_token=?
          AND EXISTS (SELECT 1 FROM account_export_generations WHERE job_id=? AND generation=?
            AND entry_count=? AND central_offset=? AND central_size=?)`,
      params: [archivePath(job), totalSize, partSize, entryIndex, totalSize, now, now,
        job.id, job.generation, job.leaseToken, job.id, job.generation, entryIndex, archiveOffset, centralSize]
    });
  } else {
    statements.push({
      sql: `UPDATE account_export_generations SET plan_cursor_json=?,progress_at=?
        WHERE job_id=? AND generation=? AND plan_cursor_json IS ? AND snapshot_sealed_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND lease_token=? AND state='preparing')`,
      params: [JSON.stringify(next), now, job.id, job.generation, generation.planCursorJson,
        job.id, job.generation, job.leaseToken]
    });
  }
  await executeD1Batch(statements);
}

async function processPlan(job: ExportJob, generation: ExportGeneration) {
  if (!generation.snapshotSealedAt) throw new Error('archive_plan_incomplete');
  const cursor = parsePlanCursor(generation.planCursorJson);
  if (cursor.stage === 'documents') await processDocumentPlanPage(job, generation, cursor);
  else await processMediaPlanPage(job, generation, cursor);
}

async function processSnapshot(jobInput: ExportJob) {
  const job = await ensureSnapshotIdentity(jobInput);
  let generation = await ensureGeneration(job);
  const startedAt = Date.now();
  for (let step = 0; step < SNAPSHOT_STEPS_PER_TICK && Date.now() - startedAt < SNAPSHOT_TICK_MS; step += 1) {
    const cursor = parseSnapshotCursor(job.snapshotCursorJson);
    if (cursor.document === 'reset') {
      if (!await cleanupScratchBatch(job)) return;
      await finishSnapshotReset(job);
      return;
    }
    if (cursor.document === 'data') {
      const result = await nextAccountExportDataFragment(job.userId, job.snapshotAt!, cursor.state);
      await stageFragment(job, 'data.json', cursor.sequence, result.fragment, result.next
        ? { document: 'data', sequence: cursor.sequence + 1, state: result.next }
        : { document: 'journal', sequence: 0, dayCursor: null });
      continue;
    }
    if (cursor.document === 'journal') {
      const result = await nextAccountJournalMarkdownFragment(job.userId, cursor.dayCursor, cursor.sequence === 0);
      await stageFragment(job, 'journal.md', cursor.sequence, result.fragment, result.done
        ? { document: 'manifest', sequence: 0 }
        : { document: 'journal', sequence: cursor.sequence + 1, dayCursor: result.nextCursor });
      continue;
    }
    if (cursor.document === 'manifest') {
      const manifest = await createManifest(job.userId, {
        exportId: job.id, generatedAt: job.generatedAt, snapshotAt: job.snapshotAt!
      });
      await stageFragment(job, 'manifest.json', 0, `${JSON.stringify(manifest, null, 2)}\n`, {
        document: 'pins', mediaCursor: null
      });
      continue;
    }
    if (cursor.document === 'pins') {
      const page = await acquireExportPinsPage(job, generation.scratchExpiresAt, cursor.mediaCursor);
      await advanceSnapshotCursor(job, page.done
        ? { document: 'seal' }
        : { document: 'pins', mediaCursor: page.nextCursor });
      continue;
    }
    if (cursor.document === 'seal') {
      if (!await sealSnapshot(job)) {
        await beginSnapshotReset(job);
        return;
      }
      generation = (await ensureGeneration(job));
      continue;
    }
    break;
  }
  if (parseSnapshotCursor(job.snapshotCursorJson).document !== 'checksum') return;
  let checksumBudget = 32 * 1024 * 1024;
  while (checksumBudget > 0) {
    const processed = await checksumNextPinnedMedia(job);
    if (!processed) break;
    checksumBudget -= processed;
  }
  if (checksumBudget <= 0) return;
  generation = await ensureGeneration(job);
  await processPlan(job, generation);
}

export function chooseMultipartPartSize(totalSize: number) {
  if (!Number.isSafeInteger(totalSize) || totalSize <= 0 || totalSize > R2_MAX_OBJECT_BYTES) {
    throw new Error('archive_platform_limit');
  }
  const minimumPartSize = Math.ceil(totalSize / R2_MAX_MULTIPART_PARTS);
  const result = Math.max(
    MULTIPART_PART_BYTES,
    Math.ceil(minimumPartSize / MULTIPART_PART_BYTES) * MULTIPART_PART_BYTES
  );
  if (result > R2_MAX_PART_BYTES) throw new Error('archive_platform_limit');
  return result;
}

async function renewExportLease(job: ExportJob) {
  const leaseExpiresAt = new Date(Date.now() + LEASE_MS).toISOString();
  await getDb().update(accountExportJobs).set({ leaseExpiresAt, updatedAt: nowIso() }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
    eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
  const current = await getDb().select({
    leaseToken: accountExportJobs.leaseToken,
    leaseExpiresAt: accountExportJobs.leaseExpiresAt
  }).from(accountExportJobs).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation)
  )).get();
  if (current?.leaseToken !== job.leaseToken || current.leaseExpiresAt !== leaseExpiresAt) {
    throw new Error('export_lease_lost');
  }
}

export async function materializeArchiveRange(
  entries: PlannedSource[], start: number, length: number
): Promise<Uint8Array> {
  const output = new Uint8Array(length);
  let outputOffset = 0;
  for await (const bytes of materializeArchiveRangeChunks(entries, start, length)) {
    output.set(bytes, outputOffset);
    outputOffset += bytes.byteLength;
  }
  if (outputOffset !== length) throw new Error('archive_source_unavailable');
  return output;
}

function archivePlan(entries: PlannedSource[]) {
  return planZipEntries(entries.map(({ path, byteSize, crc32 }) => ({ path, byteSize, crc32 })));
}

async function* materializeArchiveRangeChunks(
  entries: PlannedSource[], start: number, length: number
): AsyncGenerator<Uint8Array> {
  const plan = archivePlan(entries);
  if (start < 0 || length < 0 || start + length > plan.totalSize) throw new Error('archive_range_invalid');
  const end = start + length;
  async function* storedSegment(pathname: string, segmentStart: number, byteSize: number) {
    const overlapStart = Math.max(start, segmentStart);
    const overlapEnd = Math.min(end, segmentStart + byteSize);
    if (overlapStart >= overlapEnd) return;
    let sourceOffset = overlapStart - segmentStart;
    let remaining = overlapEnd - overlapStart;
    while (remaining > 0) {
      const requested = Math.min(ARCHIVE_READ_BYTES, remaining);
      const bytes = await getAccountArchiveStorage().readRange(pathname, sourceOffset, requested);
      if (!bytes || bytes.byteLength !== requested) throw new Error('archive_source_unavailable');
      yield bytes;
      sourceOffset += bytes.byteLength;
      remaining -= bytes.byteLength;
    }
  }
  function* memorySegment(bytes: Uint8Array, segmentStart: number) {
    const overlapStart = Math.max(start, segmentStart);
    const overlapEnd = Math.min(end, segmentStart + bytes.byteLength);
    if (overlapStart < overlapEnd) {
      yield bytes.subarray(overlapStart - segmentStart, overlapEnd - segmentStart);
    }
  }
  const localEnd = Math.min(end, plan.centralOffset);
  let low = 0;
  let high = plan.entries.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const nextOffset = middle + 1 < plan.entries.length
      ? plan.entries[middle + 1]!.localOffset
      : plan.centralOffset;
    if (nextOffset <= start) low = middle + 1;
    else high = middle;
  }
  for (let index = low; index < entries.length && plan.entries[index]!.localOffset < localEnd; index += 1) {
    const source = entries[index]!;
    const planned = plan.entries[index]!;
    const header = zipLocalHeader(source);
    yield* memorySegment(header, planned.localOffset);
    const payloadStart = planned.localOffset + header.byteLength;
    let chunkLow = 0;
    let chunkHigh = source.chunks.length;
    const relativeStart = Math.max(0, start - payloadStart);
    while (chunkLow < chunkHigh) {
      const middle = Math.floor((chunkLow + chunkHigh) / 2);
      const chunk = source.chunks[middle]!;
      if (chunk.sourceOffset + chunk.byteSize <= relativeStart) chunkLow = middle + 1;
      else chunkHigh = middle;
    }
    for (let chunkIndex = chunkLow; chunkIndex < source.chunks.length; chunkIndex += 1) {
      const chunk = source.chunks[chunkIndex]!;
      const sourceStart = payloadStart + chunk.sourceOffset;
      if (sourceStart >= localEnd) break;
      yield* storedSegment(chunk.pathname, sourceStart, chunk.byteSize);
    }
  }
  let centralOffset = plan.centralOffset;
  if (end > plan.centralOffset) {
    for (const entry of plan.entries) {
      const record = zipCentralRecord(entry);
      yield* memorySegment(record, centralOffset);
      centralOffset += record.byteLength;
      if (centralOffset >= end) break;
    }
  }
  const footerOffset = plan.centralOffset + plan.centralSize;
  if (end > footerOffset) {
    yield* memorySegment(zipFooter(plan.entries.length, plan.centralOffset, plan.centralSize), footerOffset);
  }
}

async function processArchive(job: ExportJob) {
  await getContentRevision(job.userId);
  await renewExportPins(job.id, job.generation, renewedPinExpiry());
  const sources = await plannedSources(job);
  const expected = archivePlan(sources).totalSize;
  const partSize = job.multipartPartSize;
  if (job.archiveBytes !== expected || !job.archivePathname || !partSize || partSize < MULTIPART_PART_BYTES) {
    throw new Error('archive_plan_incomplete');
  }
  let uploadId = job.multipartUploadId;
  if (!uploadId) {
    uploadId = await getAccountArchiveStorage().createMultipart(job.archivePathname, 'application/zip');
    await getDb().update(accountExportJobs).set({ multipartUploadId: uploadId, updatedAt: nowIso() })
      .where(and(
        eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
        eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!),
        isNull(accountExportJobs.multipartUploadId)
      )).run();
    const current = await getDb().select({ uploadId: accountExportJobs.multipartUploadId })
      .from(accountExportJobs).where(eq(accountExportJobs.id, job.id)).get();
    if (current?.uploadId !== uploadId) {
      await getAccountArchiveStorage().abortMultipart(job.archivePathname, uploadId).catch(() => undefined);
      uploadId = current?.uploadId ?? null;
    }
  }
  if (!uploadId) throw new Error('archive_multipart_unavailable');
  const completed = await getDb().select().from(accountExportParts).where(and(
    eq(accountExportParts.jobId, job.id), eq(accountExportParts.generation, job.generation)
  )).orderBy(asc(accountExportParts.partNumber)).all();
  const completedNumbers = new Set(completed.map(part => part.partNumber));
  const totalParts = Math.ceil(expected / partSize);
  if (totalParts > R2_MAX_MULTIPART_PARTS) throw new Error('archive_platform_limit');
  let uploaded = 0;
  for (let partNumber = 1; partNumber <= totalParts && uploaded < PARTS_PER_TICK; partNumber += 1) {
    if (completedNumbers.has(partNumber)) continue;
    const start = (partNumber - 1) * partSize;
    const length = Math.min(partSize, expected - start);
    await renewExportLease(job);
    const part = await getAccountArchiveStorage().uploadPart(
      job.archivePathname, uploadId, partNumber,
      materializeArchiveRangeChunks(sources, start, length), length
    );
    await getContentRevision(job.userId);
    const checkpointAt = nowIso();
    await executeD1Batch([{
      sql: `INSERT INTO account_export_parts(job_id,generation,part_number,etag,byte_size,created_at)
        SELECT ?,?,?,?,?,? WHERE EXISTS (
          SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND state='preparing'
            AND phase='archive' AND lease_token=?)
        ON CONFLICT(job_id,generation,part_number) DO UPDATE SET
          etag=excluded.etag,byte_size=excluded.byte_size,created_at=excluded.created_at
        WHERE EXISTS (
          SELECT 1 FROM account_export_jobs WHERE id=? AND generation=? AND state='preparing'
            AND phase='archive' AND lease_token=?)`,
      params: [
        job.id, job.generation, partNumber, part.etag, length, checkpointAt,
        job.id, job.generation, job.leaseToken,
        job.id, job.generation, job.leaseToken
      ]
    }]);
    const checkpoint = await getDb().select({ etag: accountExportParts.etag, byteSize: accountExportParts.byteSize })
      .from(accountExportParts).where(and(
        eq(accountExportParts.jobId, job.id), eq(accountExportParts.generation, job.generation),
        eq(accountExportParts.partNumber, partNumber)
      )).get();
    if (checkpoint?.etag !== part.etag || checkpoint.byteSize !== length) throw new Error('export_lease_lost');
    uploaded += 1;
  }
  const allParts = await getDb().select().from(accountExportParts).where(and(
    eq(accountExportParts.jobId, job.id), eq(accountExportParts.generation, job.generation)
  )).orderBy(asc(accountExportParts.partNumber)).all();
  const progressBytes = allParts.reduce((sum, part) => sum + part.byteSize, 0);
  await getDb().update(accountExportJobs).set({
    progressBytes, progressEntries: Math.min(sources.length, Math.floor(sources.length * progressBytes / expected)),
    updatedAt: nowIso(), nextAttemptAt: nowIso()
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
    eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
  if (allParts.length !== totalParts) return;
  await getDb().update(accountExportJobs).set({ phase: 'finalize', updatedAt: nowIso() })
    .where(and(
      eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
      eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
    )).run();
}

async function processFinalize(job: ExportJob) {
  if (!job.archivePathname || !job.multipartUploadId || job.archiveBytes == null) {
    throw new Error('archive_plan_incomplete');
  }
  await renewExportPins(job.id, job.generation, renewedPinExpiry());
  const parts = await getDb().select().from(accountExportParts).where(and(
    eq(accountExportParts.jobId, job.id), eq(accountExportParts.generation, job.generation)
  )).orderBy(asc(accountExportParts.partNumber)).all();
  const completedParts: ArchiveUploadedPart[] = parts.map(part => ({ partNumber: part.partNumber, etag: part.etag }));
  await getContentRevision(job.userId);
  try {
    await getAccountArchiveStorage().completeMultipart(job.archivePathname, job.multipartUploadId, completedParts);
  } catch (error) {
    const head = await getAccountArchiveStorage().head(job.archivePathname).catch(() => null);
    if (!head || head.size !== job.archiveBytes) throw error;
  }
  const head = await getAccountArchiveStorage().head(job.archivePathname);
  if (!head || head.size !== job.archiveBytes) throw new Error('archive_storage_size_mismatch');
  await getContentRevision(job.userId);
  const readyAt = nowIso();
  const expiresAt = new Date(Date.parse(readyAt) + ACCOUNT_EXPORT_RETENTION_MS).toISOString();
  await getDb().update(accountExportJobs).set({
    state: 'ready', phase: 'cleanup', readyAt, expiresAt, progressBytes: job.archiveBytes,
    progressEntries: job.totalEntries ?? 0, nextAttemptAt: readyAt, leaseToken: null,
    leaseExpiresAt: null, errorCode: null, updatedAt: readyAt
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.generation, job.generation),
    eq(accountExportJobs.state, 'preparing'), eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
  const published = await getDb().select({ state: accountExportJobs.state }).from(accountExportJobs)
    .where(eq(accountExportJobs.id, job.id)).get();
  if (published?.state !== 'ready') {
    await getAccountArchiveStorage().delete(job.archivePathname).catch(() => undefined);
    return;
  }
  await getDb().update(accountExportJobs).set({
    state: 'cleanup', phase: 'cleanup', nextAttemptAt: readyAt, updatedAt: readyAt
  }).where(and(
    eq(accountExportJobs.userId, job.userId), sql`${accountExportJobs.id} != ${job.id}`,
    eq(accountExportJobs.state, 'ready')
  )).run();
}

async function processReadyScratchCleanup(job: ExportJob) {
  await releaseExportPins(job.id, job.generation);
  const clean = await cleanupScratchBatch(job);
  await getDb().update(accountExportJobs).set({
    phase: clean ? 'finalize' : 'cleanup', nextAttemptAt: clean ? null : nowIso(),
    errorCode: null, leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.state, 'ready'),
    eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
}

async function processFailedScratchCleanup(job: ExportJob) {
  if (job.multipartUploadId && job.archivePathname) {
    await getAccountArchiveStorage().abortMultipart(job.archivePathname, job.multipartUploadId);
  }
  if (job.archivePathname) await getAccountArchiveStorage().delete(job.archivePathname);
  if (!await cleanupScratchBatch(job)) return;
  await releaseExportPins(job.id, job.generation);
  await getDb().delete(accountExportParts).where(and(
    eq(accountExportParts.jobId, job.id), eq(accountExportParts.generation, job.generation)
  )).run();
  await getDb().update(accountExportJobs).set({
    phase: 'finalize', archivePathname: null, multipartUploadId: null,
    nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
  }).where(and(
    eq(accountExportJobs.id, job.id), eq(accountExportJobs.state, 'failed'),
    eq(accountExportJobs.leaseToken, job.leaseToken!)
  )).run();
}

async function processCleanup(job: ExportJob) {
  if (job.multipartUploadId && job.archivePathname && job.state !== 'ready') {
    await getAccountArchiveStorage().abortMultipart(job.archivePathname, job.multipartUploadId);
  }
  if (job.archivePathname) await getAccountArchiveStorage().delete(job.archivePathname);
  if (!await cleanupScratchBatch(job)) return;
  await releaseExportPins(job.id, job.generation);
  await getDb().delete(accountExportParts).where(eq(accountExportParts.jobId, job.id)).run();
  await getDb().update(accountExportJobs).set({
    state: 'expired', phase: 'cleanup', archivePathname: null, multipartUploadId: null,
    leaseToken: null, leaseExpiresAt: null, nextAttemptAt: null, updatedAt: nowIso()
  }).where(eq(accountExportJobs.id, job.id)).run();
}

function safeFailureCode(error: unknown) {
  const message = String((error as Error)?.message || '');
  if (message.includes('snapshot_changed_too_often')) return 'account_changed';
  if (message.includes('invalid_json')) return 'saved_data_invalid';
  if (message.includes('row_too_large')) return 'saved_data_too_large';
  if (message.includes('media_unavailable') || message.includes('source_unavailable')) return 'media_unavailable';
  if (message.includes('platform_limit') || message.includes('size_out_of_range')) return 'platform_limit';
  if (message.includes('account_inactive')) return 'account_unavailable';
  return 'temporary_failure';
}

async function handleFailure(job: ExportJob, error: unknown) {
  const code = safeFailureCode(error);
  const permanent = code !== 'temporary_failure' || job.attempts + 1 >= RETRY_LIMIT;
  const attempts = job.attempts + 1;
  if (permanent) {
    await releaseExportPins(job.id, job.generation).catch(() => undefined);
    await getDb().update(accountExportJobs).set({
      state: 'failed', phase: 'cleanup', errorCode: code === 'temporary_failure' ? 'retry_exhausted' : code,
      attempts, nextAttemptAt: nowIso(),
      leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
    }).where(and(eq(accountExportJobs.id, job.id), eq(accountExportJobs.leaseToken, job.leaseToken!))).run();
    return;
  }
  const baseDelay = Math.min(60 * 60 * 1000, 60_000 * 2 ** Math.min(attempts - 1, 6));
  const delay = Math.round(baseDelay * (0.75 + crypto.randomInt(0, 501) / 1000));
  await getDb().update(accountExportJobs).set({
    attempts, errorCode: code, nextAttemptAt: new Date(Date.now() + delay).toISOString(),
    leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
  }).where(and(eq(accountExportJobs.id, job.id), eq(accountExportJobs.leaseToken, job.leaseToken!))).run();
}

async function claimOneExportJob(): Promise<ExportJob | null> {
  const now = nowIso();
  await getDb().update(accountExportJobs).set({ state: 'cleanup', phase: 'cleanup', nextAttemptAt: now, updatedAt: now })
    .where(and(eq(accountExportJobs.state, 'ready'), lte(accountExportJobs.expiresAt, now))).run();
  const candidate = await getDb().select().from(accountExportJobs).where(and(
    or(
      sql`${accountExportJobs.state} IN ('queued','preparing','cleanup')`,
      and(eq(accountExportJobs.state, 'ready'), or(
        lte(accountExportJobs.expiresAt, now), eq(accountExportJobs.phase, 'cleanup')
      )),
      and(eq(accountExportJobs.state, 'failed'), eq(accountExportJobs.phase, 'cleanup'))
    ),
    or(isNull(accountExportJobs.nextAttemptAt), lte(accountExportJobs.nextAttemptAt, now)),
    or(isNull(accountExportJobs.leaseExpiresAt), lte(accountExportJobs.leaseExpiresAt, now))
  )).orderBy(
    asc(accountExportJobs.nextAttemptAt), asc(accountExportJobs.updatedAt), asc(accountExportJobs.createdAt)
  ).limit(1).get();
  if (!candidate) return null;
  if (['queued', 'preparing'].includes(candidate.state)
    && Date.parse(candidate.updatedAt) <= Date.now() - STALLED_AFTER_MS) {
    await getDb().update(accountExportJobs).set({
      state: 'failed', phase: 'cleanup', errorCode: 'stalled', nextAttemptAt: now,
      leaseToken: null, leaseExpiresAt: null, updatedAt: now
    }).where(and(
      eq(accountExportJobs.id, candidate.id), eq(accountExportJobs.state, candidate.state),
      eq(accountExportJobs.updatedAt, candidate.updatedAt)
    )).run();
    return null;
  }
  const leaseToken = crypto.randomUUID();
  await getDb().update(accountExportJobs).set({
    leaseToken, leaseExpiresAt: new Date(Date.now() + LEASE_MS).toISOString(),
    state: candidate.state === 'queued' ? 'preparing' : candidate.state, updatedAt: now
  }).where(and(
    eq(accountExportJobs.id, candidate.id),
    eq(accountExportJobs.generation, candidate.generation),
    eq(accountExportJobs.state, candidate.state),
    eq(accountExportJobs.phase, candidate.phase),
    eq(accountExportJobs.updatedAt, candidate.updatedAt),
    candidate.leaseToken
      ? eq(accountExportJobs.leaseToken, candidate.leaseToken)
      : isNull(accountExportJobs.leaseToken),
    or(isNull(accountExportJobs.leaseExpiresAt), lte(accountExportJobs.leaseExpiresAt, now))
  )).run();
  return await getDb().select().from(accountExportJobs).where(and(
    eq(accountExportJobs.id, candidate.id), eq(accountExportJobs.leaseToken, leaseToken)
  )).get() ?? null;
}

export async function processOneAccountExportJob() {
  const job = await claimOneExportJob();
  if (!job) return { processed: false };
  try {
    if (job.state === 'cleanup' || (job.state === 'ready' && job.expiresAt && job.expiresAt <= nowIso())) {
      await processCleanup(job);
    } else if (job.state === 'ready' && job.phase === 'cleanup') {
      await processReadyScratchCleanup(job);
    } else if (job.state === 'failed' && job.phase === 'cleanup') {
      await processFailedScratchCleanup(job);
    } else if (job.phase === 'snapshot') {
      await processSnapshot(job);
    } else if (job.phase === 'archive') {
      await processArchive(job);
    } else if (job.phase === 'finalize') {
      await processFinalize(job);
    }
    await getDb().update(accountExportJobs).set({ leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso() })
      .where(and(eq(accountExportJobs.id, job.id), eq(accountExportJobs.leaseToken, job.leaseToken!))).run();
    return { processed: true, jobId: job.id };
  } catch (error) {
    if (job.state === 'ready') {
      await getDb().update(accountExportJobs).set({
        attempts: job.attempts + 1, errorCode: 'scratch_cleanup_pending',
        nextAttemptAt: new Date(Date.now() + 60_000).toISOString(),
        leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
      }).where(and(eq(accountExportJobs.id, job.id), eq(accountExportJobs.leaseToken, job.leaseToken!))).run();
      return { processed: true, jobId: job.id, failed: true };
    }
    await handleFailure(job, error);
    return { processed: true, jobId: job.id, failed: true };
  }
}
