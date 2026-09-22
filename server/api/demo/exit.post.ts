import { endDemoSession } from '~~/server/utils/demo';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  await enforceBurstRateLimit(event, 'public');
  await endDemoSession(event);
  return { ok: true };
});
