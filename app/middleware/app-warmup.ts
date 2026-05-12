export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;

  await callOnce('app-route-warmup', () => {
    const { schedule } = useAppRouteWarmup(to.path);
    schedule();
  }, { mode: 'navigation' });
});
