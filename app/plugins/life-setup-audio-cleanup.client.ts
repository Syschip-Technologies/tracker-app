import { cleanupAllLifeSetupRecordings, cleanupStaleLifeSetupRecordings } from '~/composables/useLifeSetupRecorder';

export default defineNuxtPlugin(() => {
  void cleanupStaleLifeSetupRecordings();
  const user = useSupabaseUser();
  watch(user, (current, previous) => {
    const previousId = (previous as { id?: string; sub?: string } | null)?.id
      || (previous as { id?: string; sub?: string } | null)?.sub;
    if (!current && previousId) void cleanupAllLifeSetupRecordings(previousId);
  });
  if (!isCapacitorNativeRuntime()) return;

  void import('@capacitor/app').then(async ({ App }) => {
    const handle = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void cleanupStaleLifeSetupRecordings();
    });
    if (import.meta.hot) import.meta.hot.dispose(() => { void handle.remove(); });
  });
});
