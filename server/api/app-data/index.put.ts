import { readBody } from 'h3';
import { saveAppData } from '~~/server/database/repositories/appData';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  await saveAppData(body);
  return { ok: true };
});
