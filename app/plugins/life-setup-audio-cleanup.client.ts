// Native-only cleanup of temporary Life Setup recordings. The recorder module is
// loaded on demand so web entry bundles never include it.
export default defineNuxtPlugin(() => {
  if (!isCapacitorNativeRuntime()) return;
  const recorder = import('~/composables/useLifeSetupRecorder');
  void recorder.then(({ cleanupStaleLifeSetupRecordings }) => cleanupStaleLifeSetupRecordings());
  const user = useSupabaseUser();
  watch(user, (current, previous) => {
    const previousId = (previous as { id?: string; sub?: string } | null)?.id
      || (previous as { id?: string; sub?: string } | null)?.sub;
    if (!current && previousId) void recorder.then(({ cleanupAllLifeSetupRecordings }) => cleanupAllLifeSetupRecordings(previousId));
  });

  void import('@capacitor/app').then(async ({ App }) => {
    const handle = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void recorder.then(({ cleanupStaleLifeSetupRecordings }) => cleanupStaleLifeSetupRecordings());
    });
    if (import.meta.hot) import.meta.hot.dispose(() => { void handle.remove(); });
  });
});
