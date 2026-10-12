import { saveAppData } from '~~/server/db/repositories/appData';
import { requireUserId } from '~~/server/utils/auth';
import { assertDevApiRoute } from '~~/server/utils/devApi';

// Bulk overwrite used only by the dev data-check page; never exposed in builds.
export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);
  const userId = await requireUserId(event);
  const body = await readBody(event);
  await saveAppData(userId, body);
  return { ok: true };
});
