import { upsertUserPreferences } from '~~/server/database/repositories/userPreferences';
import { requireUserId } from '~~/server/utils/auth';
// readBody is auto-imported

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBody(event);
  const result = await upsertUserPreferences(userId, body);
  return result;
});
