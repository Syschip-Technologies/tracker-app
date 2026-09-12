import { requireUserId, disableCache } from '~~/server/utils/auth';
import { accountExportStream } from '~~/server/db/repositories/accountExport';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const exportedAt = new Date().toISOString();
  return new Response(accountExportStream(userId, exportedAt), { headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="all-my-days-export-${exportedAt.slice(0, 10)}.json"`,
    'Cache-Control': 'private, no-store',
    Vary: 'Cookie, Authorization'
  } });
});
