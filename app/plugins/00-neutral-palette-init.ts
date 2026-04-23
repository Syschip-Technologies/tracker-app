import { resolveNeutralPalette, resolveThemeMode } from '~~/lib/utils/themePreferences';

export default defineNuxtPlugin(() => {
  const modeCookie = useCookie<string | null>('nuxt-color-mode');
  const resolvedThemeCookie = useCookie<string | null>('tracker-theme-resolved');
  const neutralPaletteCookie = useCookie<string | null>('tracker-neutral');

  const mode = resolveThemeMode(modeCookie.value, resolvedThemeCookie.value);
  const neutral = resolveNeutralPalette(neutralPaletteCookie.value, mode);

  const appConfig = useAppConfig() as {
    ui?: {
      colors?: Record<string, string>;
    };
  };

  if (!appConfig.ui) appConfig.ui = {};
  appConfig.ui.colors = {
    ...(appConfig.ui.colors || {}),
    neutral
  };
});
