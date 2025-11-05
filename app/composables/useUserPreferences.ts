import { useDebounceFn } from '@vueuse/core';
import {
  userPreferencesSchema,
  type UserPreferences,
  type ViewMode,
  type DiaryLayout,
  type ThemePreference,
  type BodyFont,
  type TitleFont,
  type NeutralPalette
} from '~~/lib/domain/userPreferences';

const LOCAL_CACHE_KEY = 'tracker.user.preferences.v2';

const schemaDefaults = userPreferencesSchema.parse({});

const readLocalCache = (): { prefs: UserPreferences; updatedAt: string | null } | null => {
  if (!import.meta.client) {
    return null;
  }

  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { prefs?: unknown; updatedAt?: unknown };
    const prefs = userPreferencesSchema.parse(parsed.prefs ?? {});
    const updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
    return { prefs, updatedAt };
  } catch (error) {
    console.warn('[useUserPreferences] Failed to read local cache', error);
    return null;
  }
};

const writeLocalCache = (prefs: UserPreferences, updatedAt: string | null) => {
  if (!import.meta.client) {
    return;
  }
  try {
    localStorage.setItem(
      LOCAL_CACHE_KEY,
      JSON.stringify({ prefs, updatedAt })
    );
  } catch (error) {
    console.warn('[useUserPreferences] Failed to write local cache', error);
  }
};

export function useUserPreferences() {
  const colorMode = import.meta.client ? useColorMode() : { preference: 'system' as const };
  const user = useSupabaseUser();
  const baseDefaults: UserPreferences = {
    ...schemaDefaults
  };

  const fontMap: Record<string, string> = {
    'ibm-plex-sans': 'IBM Plex Sans',
    'outfit': 'Outfit',
    'source-sans-3': 'Source Sans 3',
    // Back-compat: map old value to new family name
    'source-sans-pro': 'Source Sans 3',
    'figtree': 'Figtree',
    'inter': 'Inter',
    'geist': 'Geist'
  };

  const cookieDefaults: Partial<UserPreferences> = {};

  const readCookie = (name: string): string | null => {
    if (!import.meta.client) return null;
    try {
      const parts = document.cookie.split(';');
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(name + '=')) {
          return decodeURIComponent(trimmed.slice(name.length + 1));
        }
      }
    } catch {}
    return null;
  };

  if (import.meta.client) {
    const bodyCookie = readCookie('tracker-font-body');
    const titleCookie = readCookie('tracker-font-title');
    const neutralCookie = readCookie('tracker-neutral');

    if (bodyCookie && fontMap[bodyCookie]) {
      cookieDefaults.bodyFont = bodyCookie as BodyFont;
    }
    if (titleCookie && fontMap[titleCookie]) {
      cookieDefaults.titleFont = titleCookie as TitleFont;
    }
    if (neutralCookie && ['neutral', 'slate', 'gray', 'zinc', 'stone'].includes(neutralCookie)) {
      cookieDefaults.neutralPalette = neutralCookie as NeutralPalette;
    }
  }

  const state = useState<UserPreferences>('user.preferences.state', () => ({
    ...baseDefaults,
    ...cookieDefaults
  }));

  const manualUpdatedAt = useState<string | null>('user.preferences.updatedAt', () => null);
  const isHydrated = useState<boolean>('user.preferences.hydrated', () => false);
  const isFetching = useState<boolean>('user.preferences.fetching', () => false);
  const isSaving = useState<boolean>('user.preferences.saving', () => false);
  const isApplying = useState<boolean>('user.preferences.applying', () => false);
  const isDirty = useState<boolean>('user.preferences.dirty', () => false);
  // Monotonic sequence to guard against out-of-order server responses
  const writeSeq = useState<number>('user.preferences.writeSeq', () => 0);

  const applyFonts = (bodyFont: BodyFont, titleFont: TitleFont) => {
    if (!import.meta.client) return;

    const bodyFontFamily = `'${fontMap[String(bodyFont)]}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`;
    const titleFontFamily = `'${fontMap[String(titleFont)]}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`;

    document.documentElement.style.setProperty('--font-sans', bodyFontFamily);
    document.documentElement.style.setProperty('--font-display', titleFontFamily);

    // Persist as cookies for SSR pre-paint
    try {
      document.cookie = `tracker-font-body=${encodeURIComponent(String(bodyFont))};path=/;max-age=31536000`;
      document.cookie = `tracker-font-title=${encodeURIComponent(String(titleFont))};path=/;max-age=31536000`;
    } catch {}
  };

  const applyNeutralPalette = (palette: NeutralPalette) => {
    if (!import.meta.client) return;
    const app = useAppConfig() as any;
    const isDark = (colorMode as any)?.value === 'dark';
    const target = isDark ? palette : 'neutral';
    if (!app.ui) app.ui = {};
    app.ui.colors = { ...(app.ui.colors || {}), neutral: target };
    // Keep SSR and pre-paint in sync
    try {
      document.documentElement.setAttribute('data-neutral', palette as unknown as string);
      document.cookie = `tracker-neutral=${encodeURIComponent(String(palette))};path=/;max-age=31536000`;
    } catch {}
  };

  const applyPreferences = (prefs: Partial<UserPreferences>, options: { updatedAt?: string | null } = {}) => {
    isApplying.value = true;
    const merged = userPreferencesSchema.parse({
      ...baseDefaults,
      ...state.value,
      ...prefs
    });

    state.value = merged;
    if (Object.prototype.hasOwnProperty.call(options, 'updatedAt')) {
      manualUpdatedAt.value = options.updatedAt ?? null;
    }
    isDirty.value = false;

    if (import.meta.client) {
      const html = document.documentElement;
      const expectedBody = `'${fontMap[String(merged.bodyFont)]}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`;
      const expectedTitle = `'${fontMap[String(merged.titleFont)]}','Segoe UI', 'Helvetica Neue', Arial, sans-serif`;
      const currentSans = html.style.getPropertyValue('--font-sans');
      const currentDisplay = html.style.getPropertyValue('--font-display');
      const currentNeutral = html.getAttribute('data-neutral') || 'neutral';

      if (typeof colorMode === 'object' && 'preference' in colorMode && colorMode.preference !== merged.theme) {
        colorMode.preference = merged.theme;
      }
      if (currentSans.trim() !== expectedBody || currentDisplay.trim() !== expectedTitle) {
        applyFonts(merged.bodyFont, merged.titleFont);
      }
      if (currentNeutral !== merged.neutralPalette) {
        applyNeutralPalette(merged.neutralPalette);
      }
      writeLocalCache(merged, manualUpdatedAt.value);
    }
    // server: no remap

    queueMicrotask(() => {
      isApplying.value = false;
    });
  };

  if (import.meta.client && !isHydrated.value) {
    const cached = readLocalCache();
    if (cached) {
      applyPreferences(cached.prefs, { updatedAt: cached.updatedAt });
    }
    isHydrated.value = true;
  }

  let fetchPromise: Promise<void> | null = null;

  const pushPreferences = async (prefs: UserPreferences) => {
    if (!user.value) {
      return;
    }
    // Capture sequence for this request and mark saving state for the latest write
    const seq = ++writeSeq.value;
    isSaving.value = true;
    try {
      const response = await $fetch<{ prefs: UserPreferences; updatedAt: string }>('/api/preferences', {
        method: 'PUT',
        body: prefs
      });
      // Ignore stale/out-of-order responses
      if (seq !== writeSeq.value) {
        return;
      }
      // Trust local state as source of truth; only update server timestamp and cache
      manualUpdatedAt.value = response.updatedAt;
      isDirty.value = false;
      if (import.meta.client) {
        writeLocalCache(state.value, manualUpdatedAt.value);
      }
    } catch (error) {
      console.error('[useUserPreferences] Failed to persist preferences', error);
    } finally {
      // Only clear saving if this was the latest write
      if (seq === writeSeq.value) {
        isSaving.value = false;
      }
    }
  };

  const loadFromServer = async () => {
    if (!user.value || isFetching.value) {
      return fetchPromise ?? Promise.resolve();
    }

    isFetching.value = true;
    const localSnapshot = import.meta.client ? readLocalCache() : null;

    fetchPromise = (async () => {
      try {
        const response = await $fetch<{ prefs: UserPreferences; updatedAt: string | null }>('/api/preferences');

        if (!response.updatedAt && localSnapshot?.prefs) {
          applyPreferences(localSnapshot.prefs, { updatedAt: localSnapshot.updatedAt ?? null });
          await pushPreferences(state.value);
          return;
        }

        const responseUpdatedAt = response.updatedAt;
        const localUpdatedAt = manualUpdatedAt.value;
        // If server snapshot is older than our local edits, prefer local and optionally re-push
        if (responseUpdatedAt && localUpdatedAt && responseUpdatedAt < localUpdatedAt) {
          if (user.value && isDirty.value) {
            await pushPreferences(state.value);
          }
          return;
        }

        applyPreferences(response.prefs, { updatedAt: response.updatedAt });
      } catch (error) {
        console.error('[useUserPreferences] Failed to load preferences', error);
      } finally {
        isFetching.value = false;
        fetchPromise = null;
      }
    })();

    return fetchPromise;
  };

  if (import.meta.client) {
    watch(
      () => user.value?.id,
      (uid) => {
        if (!uid) return;
        loadFromServer();
      },
      { immediate: true }
    );
  }

  const schedulePersist = useDebounceFn(() => {
    if (!import.meta.client) {
      return;
    }
    const stamp = manualUpdatedAt.value ?? new Date().toISOString();
    manualUpdatedAt.value = stamp;
    writeLocalCache(state.value, stamp);
    if (user.value) {
      pushPreferences(state.value);
    }
  }, 600);

  watch(
    state,
    () => {
      if (isApplying.value) return;
      const stamp = new Date().toISOString();
      manualUpdatedAt.value = stamp;
      isDirty.value = true;
      schedulePersist();
    },
    { deep: true }
  );

  if (import.meta.client && typeof colorMode === 'object' && 'preference' in colorMode) {
    watch(
      () => (colorMode as any).value,
      (mode) => {
        if (!mode || isApplying.value) return;
        // Keep theme state and re-apply neutral palette scoped to dark only
        const pref = (colorMode as any).preference as ThemePreference | undefined;
        if (pref && state.value.theme !== pref) {
          state.value = { ...state.value, theme: pref };
        }
        applyNeutralPalette(state.value.neutralPalette);
      },
      { immediate: true }
    );
  }

  const setMode = (value: ViewMode) => {
    if (state.value.mode === value) return;
    state.value = { ...state.value, mode: value };
  };

  const setDiaryLayout = (value: DiaryLayout) => {
    if (state.value.diaryLayout === value) return;
    state.value = { ...state.value, diaryLayout: value };
  };

  const setSidebarPinned = (value: boolean) => {
    if (state.value.sidebarPinned === value) return;
    state.value = { ...state.value, sidebarPinned: value };
  };

  const setMonthFlowWeekSeparator = (value: boolean) => {
    if (state.value.showMonthFlowWeekSeparator === value) return;
    state.value = { ...state.value, showMonthFlowWeekSeparator: value };
  };

  const setExpandMonthsWithData = (value: boolean) => {
    if (state.value.expandMonthsWithData === value) return;
    state.value = { ...state.value, expandMonthsWithData: value };
  };

  const setTheme = (value: ThemePreference) => {
    if (state.value.theme === value) return;
    state.value = { ...state.value, theme: value };
    if (import.meta.client && typeof colorMode === 'object' && 'preference' in colorMode && colorMode.preference !== value) {
      colorMode.preference = value;
    }
  };

  const setBodyFont = (value: BodyFont) => {
    if (state.value.bodyFont === value) return;
    state.value = { ...state.value, bodyFont: value };
    if (import.meta.client) {
      applyFonts(value, state.value.titleFont);
    }
  };

  const setTitleFont = (value: TitleFont) => {
    if (state.value.titleFont === value) return;
    state.value = { ...state.value, titleFont: value };
    if (import.meta.client) {
      applyFonts(state.value.bodyFont, value);
    }
  };

  const setNeutralPalette = (value: NeutralPalette) => {
    if (state.value.neutralPalette === value) return;
    state.value = { ...state.value, neutralPalette: value };
    if (import.meta.client) {
      applyNeutralPalette(value);
    }
  };

  // removed setNeutralColor

  return {
    mode: computed(() => state.value.mode),
    diaryLayout: computed(() => state.value.diaryLayout),
    showMonthFlowWeekSeparator: computed(() => state.value.showMonthFlowWeekSeparator),
    expandMonthsWithData: computed(() => state.value.expandMonthsWithData),
    sidebarPinned: computed(() => state.value.sidebarPinned),
    theme: computed(() => state.value.theme),
    bodyFont: computed(() => state.value.bodyFont),
    titleFont: computed(() => state.value.titleFont),
    neutralPalette: computed(() => state.value.neutralPalette),
    // neutralColor removed
    loading: computed(() => isFetching.value),
    saving: computed(() => isSaving.value),
    lastSyncedAt: computed(() => manualUpdatedAt.value),
    refresh: loadFromServer,
    setMode,
    setDiaryLayout,
    setSidebarPinned,
    setMonthFlowWeekSeparator,
    setExpandMonthsWithData,
    setTheme,
    setBodyFont,
    setTitleFont,
    setNeutralPalette
  };
}
