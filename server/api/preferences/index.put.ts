import { serverSupabaseUser } from '#supabase/server';
import { upsertUserPreferences } from '~~/server/database/repositories/userPreferences';
// readBody is auto-imported

export default defineEventHandler(async (event) => {
  const claims = await serverSupabaseUser(event);
  if (!claims) {
    event.node.res.statusCode = 401;
    return { error: 'Unauthorized' };
  }

  const body = await readBody(event);
  const uid = (claims as any)?.sub || (claims as any)?.id;

  const result = await upsertUserPreferences(uid, body);
  return result;
});
