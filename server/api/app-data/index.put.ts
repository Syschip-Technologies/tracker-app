import { readBody, createError } from 'h3';
import { saveAppData } from '~~/server/database/repositories/appData';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  
  // Validate body exists
  if (!body || typeof body !== 'object') {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid request body'
    });
  }
  
  await saveAppData(body);

  return { ok: true };
});
