export default defineNuxtPlugin(() => {
  if (!import.meta.client) return;

  const path = window.location.pathname || '/';
  if (path.startsWith('/u/')) return;
  if (['/login', '/confirm', '/update-password'].includes(path)) return;
  if (path.startsWith('/app/journal')) return;

  if ((window as any).__trackerAppWarmupScheduled) return;
  (window as any).__trackerAppWarmupScheduled = true;

  const { schedule } = useAppRouteWarmup();
  schedule();
});
