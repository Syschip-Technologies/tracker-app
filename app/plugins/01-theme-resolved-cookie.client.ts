export default defineNuxtPlugin(() => {
  const colorMode = useColorMode();

  const persistResolvedTheme = (value: unknown) => {
    const resolved = value === 'dark' ? 'dark' : 'light';
    try {
      document.cookie = `tracker-theme-resolved=${resolved};path=/;max-age=31536000`;
    } catch {
      // ignore cookie write failures
    }
  };

  persistResolvedTheme((colorMode as any).value);

  watch(
    () => (colorMode as any).value,
    (value) => {
      persistResolvedTheme(value);
    },
    { immediate: true }
  );
});
