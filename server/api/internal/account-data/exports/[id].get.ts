import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '~~/server/db/client';
import {
  accountExportArtifacts, accountExportEntries, accountExportGenerations,
  accountExportJobs, accountExportMediaPins, accountExportParts
} from '~~/server/db/schema';
import { disableCache } from '~~/server/utils/auth';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';

const exportIdSchema = z.string().uuid();

export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const id = exportIdSchema.safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid export ID' });
  const job = await getDb().select().from(accountExportJobs).where(eq(accountExportJobs.id, id.data)).get();
  if (!job) throw createError({ statusCode: 404, statusMessage: 'Export not found' });
  const [artifactCount, entryCount, generationCount, partCount, pinCount, generation] = await Promise.all([
    getDb().select({ n: sql<number>`count(*)` }).from(accountExportArtifacts)
      .where(eq(accountExportArtifacts.jobId, job.id)).get(),
    getDb().select({ n: sql<number>`count(*)` }).from(accountExportEntries)
      .where(eq(accountExportEntries.jobId, job.id)).get(),
    getDb().select({ n: sql<number>`count(*)` }).from(accountExportGenerations)
      .where(eq(accountExportGenerations.jobId, job.id)).get(),
    getDb().select({ n: sql<number>`count(*)` }).from(accountExportParts)
      .where(eq(accountExportParts.jobId, job.id)).get(),
    getDb().select({ n: sql<number>`count(*)` }).from(accountExportMediaPins)
      .where(eq(accountExportMediaPins.jobId, job.id)).get(),
    getDb().select({ progressAt: accountExportGenerations.progressAt }).from(accountExportGenerations)
      .where(sql`${accountExportGenerations.jobId}=${job.id} AND ${accountExportGenerations.generation}=${job.generation}`).get()
  ]);
  return {
    id: job.id, state: job.state, phase: job.phase, generation: job.generation,
    captureAttempts: job.captureAttempts, attempts: job.attempts, errorCode: job.errorCode,
    progressEntries: job.progressEntries, progressBytes: job.progressBytes,
    totalEntries: job.totalEntries, totalBytes: job.totalBytes,
    checkpointCounts: {
      artifacts: Number(artifactCount?.n ?? 0), entries: Number(entryCount?.n ?? 0),
      generations: Number(generationCount?.n ?? 0), parts: Number(partCount?.n ?? 0),
      pins: Number(pinCount?.n ?? 0)
    },
    nextAttemptAt: job.nextAttemptAt, readyAt: job.readyAt, expiresAt: job.expiresAt,
    progressAt: generation?.progressAt ?? job.readyAt ?? null,
    leaseExpiresAt: job.leaseExpiresAt,
    createdAt: job.createdAt, updatedAt: job.updatedAt
  };
});
