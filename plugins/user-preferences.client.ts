export default defineNuxtPlugin(() => {
  // Initialize and apply user preferences (theme, fonts, neutral palette)
  // Ensures runtime CSS variable remaps are applied on every route, including landing.
  try {
    useUserPreferences();
  } catch (e) {
    // Silent fallback; preferences will be applied when composable is next used.
    console.warn('[plugins/user-preferences] Failed to apply preferences early', e);
  }
});

