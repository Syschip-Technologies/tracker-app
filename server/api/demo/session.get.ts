import { getDemoSession } from '~~/server/utils/demo';

export default defineEventHandler((event) => {
  const session = getDemoSession(event);
  return {
    active: !!session,
    userId: session?.uid ?? null,
    expiresAt: session?.expiresAt ?? null
  };
});
