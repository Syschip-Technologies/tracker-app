import { endDemoSession } from '~~/server/utils/demo';

export default defineEventHandler(async (event) => {
  await endDemoSession(event);
  return { ok: true };
});
