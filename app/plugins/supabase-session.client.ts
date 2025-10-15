export default defineNuxtPlugin(async () => {
  const supabase = useSupabaseClient();

  // Initial sync at app boot
  try {
    const { data: { session } } = await supabase.auth.getSession();
    await $fetch('/api/_supabase/session', { method: 'POST', body: { event: 'INITIAL_SESSION', session } });
  } catch {}

  // Sync on auth state changes
  supabase.auth.onAuthStateChange(async (event, session) => {
    try {
      await $fetch('/api/_supabase/session', {
        method: 'POST',
        body: { event, session }
      });
    } catch {}
  });
});
