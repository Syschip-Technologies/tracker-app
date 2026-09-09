import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getDb } from '../db/client';

type ProducerOperation = 'put' | 'create' | 'part' | 'complete';

function ownerOf(pathname: string) {
  const match = /^(?:account-export-scratch\/|account-exports\/)?users\/([a-zA-Z0-9_-]+)\//.exec(pathname);
  if (!match || pathname.includes('..') || pathname.includes('\\')) throw new Error('storage_path_out_of_scope');
  return match[1]!;
}

/** Register before invoking R2. A rejected/timed-out write is not proof of absence.
 * The underlying promise settles the durable obligation even after our caller
 * times out. A terminated worker leaves a record for operator reconciliation. */
export async function runOwnedStorageProducer<T>(
  pathname: string,
  operation: ProducerOperation,
  work: (signal: AbortSignal) => Promise<T>,
  options: { uploadId?: string; timeoutMs?: number; createdUploadId?: (value: T) => string } = {}
): Promise<T> {
  const id = crypto.randomUUID();
  const userId = ownerOf(pathname);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const now = new Date().toISOString();
  const deadline = new Date(Date.now() + timeoutMs).toISOString();
  const admitted = await getDb().all(sql`INSERT INTO account_storage_producers
    (id,user_id,pathname,operation,upload_id,state,started_at,deadline_at)
    SELECT ${id},${userId},${pathname},${operation},${options.uploadId ?? null},'pending',${now},${deadline}
    WHERE EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=${userId} AND state='active')
    RETURNING id`);
  if (!admitted.length) throw new Error('account_inactive');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = Promise.resolve().then(() => work(controller.signal)).then(async value => {
    if (operation === 'create') {
      const uploadId = options.createdUploadId?.(value);
      if (!uploadId) throw new Error('storage_upload_identity_missing');
      await getDb().run(sql`UPDATE account_storage_producers SET state='multipart',upload_id=${uploadId} WHERE id=${id}`);
    } else {
      if (operation === 'complete' && options.uploadId) await forgetSettledMultipart(pathname, options.uploadId);
      await getDb().run(sql`DELETE FROM account_storage_producers WHERE id=${id}`);
    }
    return value;
  });
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error('storage_producer_timeout');
        controller.abort(error);
        reject(error);
      }, timeoutMs);
    })]);
  } catch (error) {
    await getDb().run(sql`UPDATE account_storage_producers SET state='uncertain' WHERE id=${id} AND state='pending'`);
    throw error;
  } finally { clearTimeout(timer); }
}

export async function forgetSettledMultipart(pathname: string, uploadId: string) {
  await getDb().run(sql`DELETE FROM account_storage_producers
    WHERE pathname=${pathname} AND upload_id=${uploadId} AND state='multipart'`);
}
