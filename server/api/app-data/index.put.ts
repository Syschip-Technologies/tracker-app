import { readBody } from 'h3';
import { saveAppData } from '~~/server/database/repositories/appData';
import { serverSupabaseUser } from '#supabase/server';

export default defineEventHandler(async (event) => {
  const claims = await serverSupabaseUser(event);
  if (!claims) {
    event.node.res.statusCode = 401;
    return { error: 'Unauthorized' };
  }
  const body = await readBody(event);
  const uid = (claims as any)?.sub || (claims as any)?.id;
  await saveAppData(uid, body);
  return { ok: true };
});
