import type { EffectScope } from 'vue';
import { useTodayDateParts } from '~/composables/useTodayState';
import { captureHandledError, extractStatusCode } from '~/utils/sentryHandledError'
import { detectBrowserTimeZone } from '~/utils/timeZone';
import { resolveNeutralPalette as resolveThemeNeutralPalette } from '~~/lib/utils/themePreferences';
import {
  userPreferencesSchema,
  userPreferencesPatchSchema,
  coerceJournalCardStatusColoringMode,
  habitChartModalPreferenceSchema,
  type UserPreferences,
  type ViewMode,
  type JournalLayout,
  type JournalMobileView,
  type JournalSortOrder,
  type ThemePreference,
  type BodyFont,
  type TitleFont,
  type JournalFont,
  type JournalFontSize,
  type NeutralPalette,
  type WeekStartsOn,
  type JournalCardStatusColoringMode,
  type StoryDescriptionDisplayMode,
  type StoryCardAccentMode,
  type MobileStoryProgressMode,
  type HabitChartModalPreference
} from '~~/lib/domain/userPreferences';
import type { ExampleVisibilityKey } from '~~/lib/domain/firstLoadExamples';
import type { JournalStatusSeries, JournalTag } from '~~/lib/domain/journal';
import { cloneJournalStatusSeries, cloneJournalTags } from '~~/lib/domain/journal';
import type { StoryCategory } from '~~/lib/domain/story';
import { cloneStoryCategories } from '~~/lib/domain/story';
import { readPendingPreferences, remainingPreferencePatch, writePendingPreferences } from '~/utils/pendingPreferenceWrites';
import { currentAccountClientEpoch } from '~/utils/accountDeletionClient';

const LOCAL_CACHE_KEY_PREFIX = 'tracker.user.preferences.v2';
const LEGACY_LOCAL_CACHE_KEY = LOCAL_CACHE_KEY_PREFIX;
const STORY_SETUP_CACHE_KEY_PREFIX = 'tracker.story.setup.v1';
const LEGACY_STORY_SETUP_CACHE_KEY_PREFIX = 'tracker.milestones.setup.v1';

const storySetupKeyForUser = (userId: string | null | undefined) => {
  const safe = (userId && userId.trim().length > 0) ? userId.trim() : 'anon';
  return `${STORY_SETUP_CACHE_KEY_PREFIX}.${safe}`;
};

const legacyStorySetupKeyForUser = (userId: string | null | undefined) => {
  const safe = (userId && userId.trim().length > 0) ? userId.trim() : 'anon';
  return `${LEGACY_STORY_SETUP_CACHE_KEY_PREFIX}.${safe}`;
};

const localCacheKeyForUser = (userId: string) => `${LOCAL_CACHE_KEY_PREFIX}.${userId}`;

const schemaDefaults = userPreferencesSchema.parse({});
const detectLocaleWeekStartsOn = (): WeekStartsOn => {
  if (!import.meta.client) return 1;
  try {
    const localeCtor = (Intl as unknown as { Locale?: new (tag?: string) => { weekInfo?: { firstDay?: number } } }).Locale;
    const locale = localeCtor ? new localeCtor(undefined) : null;
    const firstDay = locale?.weekInfo?.firstDay;
    // Intl.Locale.weekInfo uses 1..7 (Mon..Sun), normalize to app's 0|1.
    if (firstDay === 7) return 0;
    if (firstDay === 1) return 1;
  } catch {
    // ignore and fall back
  }
  return 1;
};

const readLocalCache = (
  userId: string | null | undefined
): { prefs: UserPreferences; updatedAt: string | null } | null => {
  if (!import.meta.client) {
    return null;
  }
  if (!userId) {
    return null;
  }

  try {
    const key = localCacheKeyForUser(userId);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { prefs?: unknown; updatedAt?: unknown };
    const prefs = userPreferencesSchema.parse(parsed.prefs ?? {});
    const updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
    return { prefs, updatedAt };
  } catch {
    console.warn('[useUserPreferences] cache_read_failed');
    // Fall through to legacy cache migration attempt below.
  }

  // Legacy single-cache key (pre user scoping): migrate if present.
  try {
    const raw = localStorage.getItem(LEGACY_LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { prefs?: unknown; updatedAt?: unknown };
    const prefs = userPreferencesSchema.parse(parsed.prefs ?? {});
    const updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
    try {
      localStorage.setItem(localCacheKeyForUser(userId), JSON.stringify({ prefs, updatedAt }));
      localStorage.removeItem(LEGACY_LOCAL_CACHE_KEY);
    } catch { /* ignore */ }
    return { prefs, updatedAt };
  } catch {
    console.warn('[useUserPreferences] legacy_cache_read_failed');
    return null;
  }
};

const writeLocalCache = (
  userId: string | null | undefined,
  prefs: UserPreferences,
  updatedAt: string | null
) => {
  if (!import.meta.client) {
    return;
  }
  if (!userId) {
    return;
  }
  try {
    localStorage.setItem(
      localCacheKeyForUser(userId),
      JSON.stringify({ prefs, updatedAt })
    );
  } catch {
    console.warn('[useUserPreferences] cache_write_failed');
  }
};

const readStorySetupCache = (
  userId: string | null | undefined
): Pick<UserPreferences, 'storyBirthDate' | 'storyTimeZone' | 'storyLifeExpectancyYears'> | null => {
  if (!import.meta.client) {
    return null;
  }
  try {
    const raw = localStorage.getItem(storySetupKeyForUser(userId))
      ?? localStorage.getItem(storySetupKeyForUser('anon'))
      ?? localStorage.getItem(legacyStorySetupKeyForUser(userId))
      ?? localStorage.getItem(legacyStorySetupKeyForUser('anon'))
      ?? localStorage.getItem(STORY_SETUP_CACHE_KEY_PREFIX)
      ?? localStorage.getItem(LEGACY_STORY_SETUP_CACHE_KEY_PREFIX);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { prefs?: unknown };
    const prefs = userPreferencesPatchSchema.parse(parsed.prefs ?? {});
    if (!prefs.storyBirthDate) return null;
    return {
      storyBirthDate: prefs.storyBirthDate ?? null,
      storyTimeZone: prefs.storyTimeZone ?? null,
      storyLifeExpectancyYears: prefs.storyLifeExpectancyYears ?? schemaDefaults.storyLifeExpectancyYears
    };
  } catch {
    return null;
  }
};

const writeStorySetupCache = (userId: string | null | undefined, prefs: UserPreferences) => {
  if (!import.meta.client) {
    return;
  }
  try {
    const key = storySetupKeyForUser(userId);
    if (!prefs.storyBirthDate) {
      localStorage.removeItem(key);
      localStorage.removeItem(LEGACY_STORY_SETUP_CACHE_KEY_PREFIX);
      localStorage.removeItem(legacyStorySetupKeyForUser(userId));
      localStorage.removeItem(legacyStorySetupKeyForUser('anon'));
      return;
    }
    localStorage.setItem(
      key,
      JSON.stringify({
        prefs: {
          storyBirthDate: prefs.storyBirthDate ?? null,
          storyTimeZone: prefs.storyTimeZone ?? null,
          storyLifeExpectancyYears: prefs.storyLifeExpectancyYears ?? schemaDefaults.storyLifeExpectancyYears
        }
      })
    );
    localStorage.removeItem(LEGACY_STORY_SETUP_CACHE_KEY_PREFIX);
    localStorage.removeItem(legacyStorySetupKeyForUser(userId));
    localStorage.removeItem(legacyStorySetupKeyForUser('anon'));
  } catch { /* ignore */ }
};

export function useUserPreferences() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  const appConfig = useAppConfig() as { ui?: { colors?: Record<string, string> } };
  const normalizeThemeMode = (value: string | null | undefined): 'light' | 'dark' | null => {
    return value === 'light' || value === 'dark' ? value : null;
  };
  const serverModeRaw = import.meta.server ? useCookie<string | null>('nuxt-color-mode').value : null;
  const serverResolvedThemeRaw = import.meta.server ? useCookie<string | null>('tracker-theme-resolved').value : null;
  const serverMode = normalizeThemeMode(serverModeRaw);
  const serverResolvedTheme = normalizeThemeMode(serverResolvedThemeRaw);
  const colorMode = import.meta.client
    ? useColorMode()
    : ({
        preference: 'dark' as const,
        value: serverMode ?? serverResolvedTheme ?? 'dark'
      } as const);
  const user = useSupabaseUser();
  const authUserId = computed<string | null>(() => {
    const u = user.value as any;
    const id = (u?.sub ?? u?.id ?? null) as string | null;
    return typeof id === 'string' && id.length > 0 ? id : null;
  });
  const baseDefaults: UserPreferences = {
    ...schemaDefaults
  };
  const today = useTodayDateParts();
  const currentYear = today.value.year;
  const currentMonth = today.value.month;
  const todayDateKey = [
    String(today.value.year).padStart(4, '0'),
    String(today.value.month).padStart(2, '0'),
    String(today.value.day).padStart(2, '0')
  ].join('-');

  const clampYear = (value: number) => {
    if (Number.isNaN(value)) return currentYear;
    return Math.min(Math.max(1900, value), currentYear);
  };

  const clampMonth = (value: number, year: number) => {
    if (Number.isNaN(value)) return currentMonth;
    let next = Math.min(Math.max(1, value), 12);
    if (year === currentYear && next > currentMonth) {
      next = currentMonth;
    }
    return next;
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
  const fontFamily = (font: BodyFont | TitleFont) =>
    `'${fontMap[String(font)]}', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif`;

  const cookieDefaults: Partial<UserPreferences> = {};

  const readCookieClient = (name: string): string | null => {
    try {
      const parts = document.cookie.split(';');
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(name + '=')) {
          return decodeURIComponent(trimmed.slice(name.length + 1));
        }
      }
    } catch { /* ignore */ }
    return null;
  };

  const readCookieServer = (name: string): string | null => {
    try {
      const headers = useRequestHeaders(['cookie']);
      const source = headers.cookie || '';
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = source.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
      if (!match) return null;
      const value = match[1] ?? '';
      try { return decodeURIComponent(value); } catch { return value; }
    } catch {
      return null;
    }
  };

  const getCookie = (name: string) => import.meta.server ? readCookieServer(name) : import.meta.client ? readCookieClient(name) : null;

  // Bootstrap defaults from cookies for SSR + CSR
  const bodyCookie = getCookie('tracker-font-body');
  const titleCookie = getCookie('tracker-font-title');
  const neutralCookie = getCookie('tracker-neutral');
  const pinnedCookie = getCookie('tracker-sidebar-pinned');
  const showMonthsCookie = getCookie('tracker-journal-show-months');
  const storyShowStatsCookie = getCookie('tracker-story-show-stats');
  const yearCookie = getCookie('tracker-journal-year');
  const monthCookie = getCookie('tracker-journal-month');
  const weekStartsOnCookie = getCookie('tracker-week-starts-on');
  const homeHabitsStatusFiltersCookie = getCookie('tracker-home-habits-status-filters');

  if (bodyCookie && fontMap[bodyCookie]) {
    cookieDefaults.bodyFont = bodyCookie as BodyFont;
  }
  if (titleCookie && fontMap[titleCookie]) {
    cookieDefaults.titleFont = titleCookie as TitleFont;
  }
  if (neutralCookie && ['neutral', 'slate', 'gray', 'zinc', 'stone'].includes(neutralCookie)) {
    cookieDefaults.neutralPalette = neutralCookie as NeutralPalette;
  }
  if (pinnedCookie != null) {
    cookieDefaults.sidebarPinned = pinnedCookie === '1' || pinnedCookie === 'true';
  }
  if (showMonthsCookie != null) {
    cookieDefaults.journalShowMonths = showMonthsCookie === '1' || showMonthsCookie === 'true';
  }
  if (storyShowStatsCookie != null) {
    cookieDefaults.storyShowStats = storyShowStatsCookie === '1' || storyShowStatsCookie === 'true';
  }
  if (yearCookie) {
    const y = Number(yearCookie);
    if (Number.isFinite(y)) cookieDefaults.journalYear = clampYear(y);
  }
  if (monthCookie) {
    const m = Number(monthCookie);
    if (Number.isFinite(m)) cookieDefaults.journalMonth = clampMonth(m, cookieDefaults.journalYear ?? currentYear);
  }
  if (weekStartsOnCookie != null) {
    const raw = String(weekStartsOnCookie).trim().toLowerCase();
    if (raw === '0' || raw === 'sun' || raw === 'sunday') cookieDefaults.weekStartsOn = 0;
    if (raw === '1' || raw === 'mon' || raw === 'monday') cookieDefaults.weekStartsOn = 1;
  }
  if (homeHabitsStatusFiltersCookie != null) {
    cookieDefaults.homeHabitsShowStatusFilters = homeHabitsStatusFiltersCookie === '1' || homeHabitsStatusFiltersCookie === 'true';
  }

  const state = useState<UserPreferences>('user.preferences.state', () => ({
    ...baseDefaults,
    ...cookieDefaults
  }));

  const getResolvedTheme = () => {
    if (import.meta.client) {
      return (colorMode as any).value === 'dark' ? 'dark' : 'light';
    }

    const preference = state.value.theme;
    if (preference === 'dark' || preference === 'light') {
      return preference;
    }

    if (serverMode) return serverMode;
    if (serverResolvedTheme) return serverResolvedTheme;
    return 'light';
  };

  const resolveNeutralPalette = (palette: NeutralPalette) => (
    resolveThemeNeutralPalette(palette, getResolvedTheme()) as NeutralPalette
  );

  // Ensure SSR + client hydration both have the correct neutral palette attribute
  // so CSS tokens apply before any user interaction.
  useHead({
    htmlAttrs: {
      'data-neutral': computed(() => resolveNeutralPalette(state.value.neutralPalette) as unknown as string),
      style: computed(() => ({
        '--font-sans': fontFamily(state.value.bodyFont),
        '--font-display': fontFamily(state.value.titleFont)
      }))
    }
  });

  const manualUpdatedAt = useState<string | null>('user.preferences.updatedAt', () => null);
  const isHydrated = useState<boolean>('user.preferences.hydrated', () => false);
  const isFetching = useState<boolean>('user.preferences.fetching', () => false);
// The account whose server snapshot has been fetched at least once; later fetches (focus, tab return) are
// background refreshes that pages must not treat as their first load.
const serverLoadedFor = useState<string | null>('user.preferences.serverLoadedFor', () => null);
  const isSaving = useState<boolean>('user.preferences.saving', () => false);
  const isApplying = useState<boolean>('user.preferences.applying', () => false);
  const isDirty = useState<boolean>('user.preferences.dirty', () => false);
  const pendingServerPush = useState<boolean>('user.preferences.pendingServerPush', () => false);
  const pendingPatch = useState<Partial<UserPreferences>>('user.preferences.pendingPatch', () => ({}));
  const unsyncedPatch = useState<Partial<UserPreferences>>('user.preferences.unsyncedPatch', () => ({}));
  const pendingDurable = useState<boolean>('user.preferences.pendingDurable', () => false);
  const pendingWriteCount = useState<number>('user.preferences.pendingWriteCount', () => 0);
  // Monotonic sequence to guard against out-of-order server responses
  const writeSeq = useState<number>('user.preferences.writeSeq', () => 0);
  const ownerGeneration = useState<number>('user.preferences.ownerGeneration', () => 0);
  const preferenceOwnerEpoch = () => `${ownerGeneration.value}:${currentAccountClientEpoch()}`;

  const mergePendingPatch = (patch: Partial<UserPreferences>) => {
    if (!Object.keys(patch).length) return;
    pendingPatch.value = { ...pendingPatch.value, ...patch };
    unsyncedPatch.value = { ...unsyncedPatch.value, ...patch };
    const uid = authUserId.value;
    if (import.meta.client && uid) {
      pendingDurable.value = writePendingPreferences(uid, unsyncedPatch.value);
    }
  };
  const takePendingPatch = () => {
    const patch = pendingPatch.value;
    pendingPatch.value = {};
    return patch;
  };

  const applyFonts = (bodyFont: BodyFont, titleFont: TitleFont) => {
    if (!import.meta.client) return;

    const bodyFontFamily = fontFamily(bodyFont);
    const titleFontFamily = fontFamily(titleFont);

    document.documentElement.style.setProperty('--font-sans', bodyFontFamily);
    document.documentElement.style.setProperty('--font-display', titleFontFamily);
    ensureFontsLoaded(bodyFont, titleFont);

    // Persist as cookies for SSR pre-paint
    try {
      document.cookie = `tracker-font-body=${encodeURIComponent(String(bodyFont))};path=/;max-age=31536000`;
      document.cookie = `tracker-font-title=${encodeURIComponent(String(titleFont))};path=/;max-age=31536000`;
    } catch { /* ignore */ }
  };

  const ensureFontsLoaded = (bodyFont: BodyFont, titleFont: TitleFont) => {
    if (!import.meta.client) return;
    try {
      const fontSet = document.fonts;
      if (!fontSet?.load) return;

      const bodyFamily = fontMap[String(bodyFont)];
      const titleFamily = fontMap[String(titleFont)];
      for (const w of [400, 500, 600]) {
        void fontSet.load(`${w} 1em "${bodyFamily}"`);
        void fontSet.load(`${w} 1em "${titleFamily}"`);
      }
    } catch { /* ignore */ }
  };

  const getCurrentConfiguredNeutral = () => {
    if (!import.meta.client) return null;
    return typeof appConfig.ui?.colors?.neutral === 'string' ? appConfig.ui.colors.neutral : null;
  };

  const applyNeutralPalette = (palette: NeutralPalette) => {
    if (!import.meta.client) return;
    const app = appConfig;
    if (!app.ui) app.ui = {};
    const effectivePalette = resolveNeutralPalette(palette);
    const currentConfiguredNeutral = getCurrentConfiguredNeutral();
    const currentHtmlNeutral = document.documentElement.getAttribute('data-neutral') || null;

    if (currentConfiguredNeutral !== effectivePalette) {
      app.ui.colors = { ...(app.ui.colors || {}), neutral: effectivePalette };
    }
    // In light mode, "neutral" intentionally falls back to slate so the
    // light theme keeps sufficient hierarchy while dark can still use true neutral.
    // Keep SSR and pre-paint in sync
    try {
      if (currentHtmlNeutral !== effectivePalette) {
        document.documentElement.setAttribute('data-neutral', effectivePalette as unknown as string);
      }
      document.cookie = `tracker-neutral=${encodeURIComponent(String(palette))};path=/;max-age=31536000`;
    } catch { /* ignore */ }
  };

  const applyPreferences = (prefs: Partial<UserPreferences>, options: { updatedAt?: string | null } = {}) => {
    isApplying.value = true;
    const cachedDismissals = import.meta.client ? readLocalCache(authUserId.value)?.prefs.examplesDismissed : null;
    const dismissals = { ...(prefs.examplesDismissed ?? state.value.examplesDismissed) };
    for (const key of ['journal', 'story', 'habits', 'resurfacing'] as const) {
      dismissals[key] = Boolean(dismissals[key] || cachedDismissals?.[key]);
    }
    const merged = userPreferencesSchema.parse({
      ...baseDefaults,
      ...state.value,
      ...prefs,
      examplesDismissed: dismissals
    });

    state.value = merged;
    if (Object.prototype.hasOwnProperty.call(options, 'updatedAt')) {
      manualUpdatedAt.value = options.updatedAt ?? null;
    }
    isDirty.value = false;

    if (import.meta.client) {
      const html = document.documentElement;
      const expectedBody = fontFamily(merged.bodyFont);
      const expectedTitle = fontFamily(merged.titleFont);
      const currentSans = html.style.getPropertyValue('--font-sans');
      const currentDisplay = html.style.getPropertyValue('--font-display');
      const effectiveNeutral = resolveNeutralPalette(merged.neutralPalette);
      const currentNeutral = html.getAttribute('data-neutral') || 'neutral';
      const currentConfiguredNeutral = getCurrentConfiguredNeutral();

      if (typeof colorMode === 'object' && 'preference' in colorMode && colorMode.preference !== merged.theme) {
        (colorMode as { preference: ThemePreference }).preference = merged.theme;
      }
      const resolvedTheme = (colorMode as any).value === 'dark' ? 'dark' : 'light';
      try {
        document.cookie = `tracker-theme-resolved=${resolvedTheme};path=/;max-age=31536000`;
      } catch { /* ignore */ }
      // Always ensure the active fonts are requested, even when CSS vars match,
      // otherwise the browser can remain on fallback until a user-triggered change.
      ensureFontsLoaded(merged.bodyFont, merged.titleFont);

      if (currentSans.trim() !== expectedBody || currentDisplay.trim() !== expectedTitle) {
        applyFonts(merged.bodyFont, merged.titleFont);
      }
      if (currentNeutral !== effectiveNeutral || currentConfiguredNeutral !== effectiveNeutral) {
        applyNeutralPalette(merged.neutralPalette);
      }
      const uid = authUserId.value;
      if (uid) {
        writeLocalCache(uid, merged, manualUpdatedAt.value);
      }
    }
    // server: no remap

    queueMicrotask(() => {
      isApplying.value = false;
    });
  };

  const applyStorySetupCache = (userId: string | null | undefined) => {
    const storySetup = readStorySetupCache(userId ?? null);
    if (!storySetup || state.value.storyBirthDate) return;

    isApplying.value = true;
    state.value = {
      ...state.value,
      storyBirthDate: storySetup.storyBirthDate,
      storyTimeZone: storySetup.storyTimeZone,
      storyLifeExpectancyYears: storySetup.storyLifeExpectancyYears
    };
    queueMicrotask(() => {
      isApplying.value = false;
    });
  };

  if (import.meta.client && !isHydrated.value) {
    const cached = readLocalCache(authUserId.value);
    if (cached) {
      applyPreferences(cached.prefs, { updatedAt: cached.updatedAt });
    }
    if (!state.value.examplesFirstLoadedDate) {
      state.value = {
        ...state.value,
        examplesFirstLoadedDate: todayDateKey
      };
    }
    // Always rehydrate story setup from local cache (including pre-auth),
    // so refreshing the story view doesn't lose DOB/lifespan.
    applyStorySetupCache(authUserId.value ?? null);
    // Apply neutral palette immediately so tokens reflect the user's selection on first load,
    // even before theme toggles or any settings interaction.
    const effectiveNeutral = resolveNeutralPalette(state.value.neutralPalette);
    const currentNeutral = document.documentElement.getAttribute('data-neutral') || null;
    const currentConfiguredNeutral = getCurrentConfiguredNeutral();
    if (currentNeutral !== effectiveNeutral || currentConfiguredNeutral !== effectiveNeutral) {
      applyNeutralPalette(state.value.neutralPalette);
    }
    // On a true first load there may be no cache yet, and we still want the selected
    // fonts to be requested immediately (and set CSS vars for consistent rendering).
    try {
      const html = document.documentElement;
      const hasSans = html.style.getPropertyValue('--font-sans').trim().length > 0;
      const hasDisplay = html.style.getPropertyValue('--font-display').trim().length > 0;
      if (!hasSans || !hasDisplay) {
        applyFonts(state.value.bodyFont, state.value.titleFont);
      } else {
        ensureFontsLoaded(state.value.bodyFont, state.value.titleFont);
      }
    } catch { /* ignore */ }
    isHydrated.value = true;
  }

  let fetchPromise: Promise<void> | null = null;

  const performPreferencePush = async (prefs: Partial<UserPreferences>, expectedUserId: string, expectedOwnerGeneration: string) => {
    const uid = authUserId.value;
    if (!uid || uid !== expectedUserId || preferenceOwnerEpoch() !== expectedOwnerGeneration) {
      return false;
    }
    // Capture sequence for this request and mark saving state for the latest write
    const seq = ++writeSeq.value;
    isSaving.value = true;
    try {
      const response = await appApi.fetchApi<{ prefs: UserPreferences; updatedAt: string | null }>('/api/preferences', {
        method: 'PUT',
        body: prefs
      });
      if (authUserId.value !== uid || preferenceOwnerEpoch() !== expectedOwnerGeneration) return false;
      pendingPatch.value = remainingPreferencePatch(pendingPatch.value, prefs);
      unsyncedPatch.value = remainingPreferencePatch(unsyncedPatch.value, prefs);
      const durable = remainingPreferencePatch(readPendingPreferences(uid), prefs);
      pendingDurable.value = writePendingPreferences(uid, { ...durable, ...unsyncedPatch.value });
      // Ignore stale/out-of-order responses
      if (seq !== writeSeq.value) {
        // The request still reached the server successfully. A newer write now owns
        // the shared state, so this is superseded work rather than a save failure.
        return true;
      }
      // Trust local state as source of truth; only update server timestamp and cache
      const dismissals = { ...state.value.examplesDismissed };
      for (const key of ['journal', 'story', 'habits', 'resurfacing'] as const) {
        dismissals[key] ||= response.prefs.examplesDismissed[key];
      }
      if (JSON.stringify(dismissals) !== JSON.stringify(state.value.examplesDismissed)) {
        state.value = { ...state.value, examplesDismissed: dismissals };
      }
      manualUpdatedAt.value = response.updatedAt ?? manualUpdatedAt.value;
      isDirty.value = Object.keys(pendingPatch.value).length > 0 || pendingWriteCount.value > 1;
      if (!isDirty.value) pendingServerPush.value = false;
      if (import.meta.client) {
        writeLocalCache(uid, state.value, manualUpdatedAt.value);
      }
      return true;
    } catch (error) {
      if (authUserId.value !== uid || preferenceOwnerEpoch() !== expectedOwnerGeneration) return false;
      // A newer local value wins when the failed patch and pending patch touch
      // the same field.
      const status = extractStatusCode(error);
      // 409: the server lost a compare-and-swap race to other writes; keep the change and retry.
      const retryable = !status || status >= 500 || status === 408 || status === 409 || status === 429;
      if (retryable) {
        pendingPatch.value = { ...prefs, ...pendingPatch.value, ...unsyncedPatch.value };
      } else {
        pendingPatch.value = remainingPreferencePatch(pendingPatch.value, prefs);
        unsyncedPatch.value = remainingPreferencePatch(unsyncedPatch.value, prefs);
      }
      isDirty.value = Object.keys(pendingPatch.value).length > 0 || pendingWriteCount.value > 1;
      pendingServerPush.value = isDirty.value;
      pendingDurable.value = writePendingPreferences(uid, unsyncedPatch.value);
      console.error('[useUserPreferences] persist_failed');
      captureHandledError(error, {
        feature: 'preferences',
        operation: 'persist_preferences',
        level: 'error',
        statusCode: extractStatusCode(error)
      })
      return false;
    } finally {
      // Only clear saving if this was the latest write
      if (authUserId.value === uid && preferenceOwnerEpoch() === expectedOwnerGeneration && seq === writeSeq.value) {
        isSaving.value = false;
      }
    }
  };

  const preferenceWriteQueueKey = '__trackerPreferenceWriteQueue';
  const pushPreferences = (prefs: Partial<UserPreferences>) => {
    const uid = authUserId.value;
    if (!uid) return Promise.resolve(false);
    const generation = preferenceOwnerEpoch();
    unsyncedPatch.value = { ...unsyncedPatch.value, ...prefs };
    pendingDurable.value = writePendingPreferences(uid, unsyncedPatch.value);
    const app = nuxtApp as unknown as Record<string, unknown>;
    const previous = (app[preferenceWriteQueueKey] as Promise<void> | undefined) ?? Promise.resolve();
    pendingWriteCount.value += 1;
    const result = previous
      .catch(() => undefined)
      .then(() => performPreferencePush(prefs, uid, generation))
      .finally(() => {
        if (authUserId.value === uid && preferenceOwnerEpoch() === generation) pendingWriteCount.value = Math.max(0, pendingWriteCount.value - 1);
      });
    app[preferenceWriteQueueKey] = result.then(() => undefined, () => undefined);
    return result;
  };

  const persistDetectedStoryTimeZone = async () => {
    const uid = authUserId.value;
    if (!import.meta.client || !uid || state.value.storyTimeZone) return;
    const storyTimeZone = detectBrowserTimeZone();
    if (!storyTimeZone) return;
    const stamp = new Date().toISOString();
    state.value = { ...state.value, storyTimeZone };
    manualUpdatedAt.value = stamp;
    writeLocalCache(uid, state.value, stamp);
    writeStorySetupCache(uid, state.value);
    await pushPreferences({ storyTimeZone });
  };

  const loadFromServer = async () => {
    const uid = authUserId.value;
    if (!uid || isFetching.value) {
      return fetchPromise ?? Promise.resolve();
    }

    isFetching.value = true;
    const generation = preferenceOwnerEpoch();
    const localSnapshot = import.meta.client ? readLocalCache(uid) : null;
    const localUpdatedAtAtStart = manualUpdatedAt.value;

    fetchPromise = (async () => {
      try {
        const response = await appApi.fetchApi<{ prefs: UserPreferences; updatedAt: string | null }>('/api/preferences');
        if (authUserId.value !== uid || preferenceOwnerEpoch() !== generation) return;

        // If local state changed while this request was in-flight, never apply the
        // fetched snapshot over the user's latest in-memory preferences.
        // (Server timestamps can be ahead/behind in dev; use our local dirty marker.)
        if (isDirty.value && manualUpdatedAt.value !== localUpdatedAtAtStart) {
          return;
        }

        // If we currently have local edits waiting to be persisted, do not apply the
        // server snapshot (which can be ahead/behind or simply stale) over the UI.
        // We'll reconcile once the pending write completes.
        if (isDirty.value) {
          return;
        }

        if (!response.updatedAt && localSnapshot?.prefs) {
          // If the user changed preferences while this fetch was in-flight, keep the
          // current in-memory state and persist it instead of overwriting with a stale snapshot.
          if (isDirty.value && manualUpdatedAt.value !== localUpdatedAtAtStart) {
            await pushPreferences(state.value);
            return;
          }
          applyPreferences(localSnapshot.prefs, { updatedAt: localSnapshot.updatedAt ?? null });
          await pushPreferences(state.value);
          return;
        }

        // If the server already has a preferences row but story setup was only ever stored
        // locally (older clients used an anon/local cache), backfill missing story fields
        // without overriding any existing server values.
        if (!response.prefs.storyBirthDate && state.value.storyBirthDate) {
          const nextPrefs = userPreferencesSchema.parse({
            ...response.prefs,
            storyBirthDate: state.value.storyBirthDate,
            storyTimeZone: state.value.storyTimeZone
          });
          applyPreferences(nextPrefs, { updatedAt: response.updatedAt });
          await pushPreferences(state.value);
          return;
        }

        if (!response.prefs.examplesFirstLoadedDate && state.value.examplesFirstLoadedDate) {
          const nextPrefs = userPreferencesSchema.parse({
            ...response.prefs,
            examplesFirstLoadedDate: state.value.examplesFirstLoadedDate
          });
          applyPreferences(nextPrefs, { updatedAt: response.updatedAt });
          await pushPreferences(state.value);
          return;
        }

        // First-time server bootstrap: if there's no server row yet but we have meaningful
        // local state (e.g. story DOB set via local cache), persist it instead of
        // overwriting with defaults.
        if (!response.updatedAt) {
          // Only after hydration/network: if there's no persisted preference yet, allow a
          // locale-derived week start without risking SSR hydration mismatches.
          if (import.meta.client && getCookie('tracker-week-starts-on') == null && !localSnapshot?.prefs) {
            const localeDefault = detectLocaleWeekStartsOn();
            if (localeDefault !== state.value.weekStartsOn) {
              state.value = { ...state.value, weekStartsOn: localeDefault };
              try { document.cookie = `tracker-week-starts-on=${encodeURIComponent(String(localeDefault))};path=/;max-age=31536000`; } catch { /* ignore */ }
            }
          }
          // The pin cookie is per browser, so a new account would inherit whatever the previous account on this
          // browser chose; a new account starts pinned.
          if (import.meta.client && !localSnapshot?.prefs && !state.value.sidebarPinned) {
            state.value = { ...state.value, sidebarPinned: true };
            try { document.cookie = 'tracker-sidebar-pinned=1;path=/;max-age=31536000'; } catch { /* ignore */ }
          }
          const hasMeaningfulLocal = JSON.stringify(state.value) !== JSON.stringify(response.prefs);
          if (hasMeaningfulLocal) {
            const stamp = manualUpdatedAt.value ?? new Date().toISOString();
            manualUpdatedAt.value = stamp;
            if (import.meta.client) {
              writeLocalCache(uid, state.value, stamp);
            }
            await pushPreferences(state.value);
            return;
          }
        }

        const responseUpdatedAt = response.updatedAt;
        const localUpdatedAt = manualUpdatedAt.value;
        const missingDismissals = (['journal', 'story', 'habits', 'resurfacing'] as const)
          .some(key => state.value.examplesDismissed[key] && !response.prefs.examplesDismissed[key]);
        // If server snapshot is older than our local edits, prefer local and optionally re-push
        if (responseUpdatedAt && localUpdatedAt && responseUpdatedAt < localUpdatedAt) {
          if (missingDismissals) {
            await pushPreferences({ examplesDismissed: state.value.examplesDismissed });
          } else if (user.value && isDirty.value) {
            await pushPreferences(state.value);
          }
          return;
        }

        applyPreferences(response.prefs, { updatedAt: response.updatedAt });
        if (missingDismissals) {
          await pushPreferences({ examplesDismissed: state.value.examplesDismissed });
        }
      } catch (error) {
        console.error('[useUserPreferences] load_failed');
        captureHandledError(error, {
          feature: 'preferences',
          operation: 'load_preferences',
          level: 'error',
          statusCode: extractStatusCode(error)
        })
      } finally {
        if (authUserId.value === uid && preferenceOwnerEpoch() === generation) {
          isFetching.value = false;
          serverLoadedFor.value = uid;
          fetchPromise = null;
        }
      }
    })();

    return fetchPromise;
  };

  let scheduledPersistTimer: ReturnType<typeof setTimeout> | null = null;
  const cancelScheduledPersist = () => {
    if (!scheduledPersistTimer) return;
    clearTimeout(scheduledPersistTimer);
    scheduledPersistTimer = null;
  };
  const runScheduledPersist = () => {
    scheduledPersistTimer = null;
    if (!import.meta.client) {
      return;
    }
    const stamp = manualUpdatedAt.value ?? new Date().toISOString();
    manualUpdatedAt.value = stamp;

    const uid = authUserId.value;
    if (!uid) {
      // During hydration/auth transitions, user can be temporarily unavailable.
      // Keep local state and push to server once we have a real user session.
      pendingServerPush.value = true;
      return;
    }

    const patch = takePendingPatch();
    if (!Object.keys(patch).length) return;
    writeLocalCache(uid, state.value, stamp);
    void pushPreferences(patch);
  };
  const schedulePersist = () => {
    cancelScheduledPersist();
    scheduledPersistTimer = setTimeout(runScheduledPersist, 600);
  };

  // One detached scope per Nuxt app owns the background watchers. Detached from the calling component: the first
  // caller is usually a layout (layouts/default.vue on web), and leaving it (for example to /terms) must not stop
  // saving preferences. HMR stops it and clears ownership so the replacement module attaches again.
  const sideEffectsKey = '__trackerUserPreferencesSideEffectsScope';
  const ownedScope = (nuxtApp as any)[sideEffectsKey] as EffectScope | undefined;
  const sideEffectsScope = import.meta.client && !ownedScope?.active ? effectScope(true) : null;
  if (sideEffectsScope) {
    (nuxtApp as any)[sideEffectsKey] = sideEffectsScope;
    import.meta.hot?.dispose(() => {
      sideEffectsScope.stop();
      if ((nuxtApp as any)[sideEffectsKey] === sideEffectsScope) (nuxtApp as any)[sideEffectsKey] = undefined;
    });
  }

  sideEffectsScope?.run(() => {
    watch(
      () => authUserId.value,
      async (uid, prevUid) => {
        const switchedUsers = !!prevUid && !!uid && uid !== prevUid;
        const loggedOut = !!prevUid && !uid;

        if (switchedUsers || loggedOut) {
          ownerGeneration.value += 1;
          // Reset per-user state so timestamps and dirty flags never leak across logins.
          isApplying.value = true;
          isDirty.value = false;
          pendingServerPush.value = false;
          isFetching.value = false;
          serverLoadedFor.value = null;
          isSaving.value = false;
          writeSeq.value = 0;
          pendingPatch.value = {};
          unsyncedPatch.value = {};
          pendingDurable.value = false;
          pendingWriteCount.value = 0;
          manualUpdatedAt.value = null;
          fetchPromise = null;
          state.value = userPreferencesSchema.parse({
            ...baseDefaults,
            ...cookieDefaults
          });
          queueMicrotask(() => {
            isApplying.value = false;
          });
        }

        if (!uid) return;
        const durable = readPendingPreferences(uid);
        if (Object.keys(durable).length) {
          const cached = readLocalCache(uid);
          applyPreferences({ ...(cached?.prefs ?? state.value), ...durable }, { updatedAt: cached?.updatedAt ?? null });
          mergePendingPatch(durable);
          isDirty.value = true;
          pendingServerPush.value = true;
        }

        // If we had changes while the user wasn't available,
        // persist the current in-memory state first. This avoids overwriting it
        // with stale local/server snapshots before pushing.
        if (pendingServerPush.value) {
          pendingServerPush.value = false;
          const stamp = manualUpdatedAt.value ?? new Date().toISOString();
          manualUpdatedAt.value = stamp;
          writeLocalCache(uid, state.value, stamp);
          const patch = takePendingPatch();
          await pushPreferences(Object.keys(patch).length ? patch : state.value);
        } else {
          const cached = readLocalCache(uid);
          if (cached) {
            applyPreferences(cached.prefs, { updatedAt: cached.updatedAt });
          }
          applyStorySetupCache(uid);
        }

        if (authUserId.value !== uid) return;
        await loadFromServer();
        await persistDetectedStoryTimeZone();
      },
      { immediate: true }
    );

    const refreshWhenActive = () => {
      if (document.visibilityState !== 'visible' || isSaving.value) return;
      if (Object.keys(pendingPatch.value).length) {
        schedulePersist();
        return;
      }
      if (isDirty.value) return;
      void loadFromServer();
    };
    const retryPendingPreferences = () => {
      if (Object.keys(pendingPatch.value).length) schedulePersist();
    };
    const syncFromAnotherTab = (event: StorageEvent) => {
      const uid = authUserId.value;
      if (!uid || event.key !== localCacheKeyForUser(uid) || isDirty.value || isSaving.value) return;
      const cached = readLocalCache(uid);
      if (!cached) return;
      if (cached.updatedAt && manualUpdatedAt.value && cached.updatedAt <= manualUpdatedAt.value) return;
      applyPreferences(cached.prefs, { updatedAt: cached.updatedAt });
    };

    window.addEventListener('focus', refreshWhenActive);
    window.addEventListener('online', retryPendingPreferences);
    document.addEventListener('visibilitychange', refreshWhenActive);
    window.addEventListener('storage', syncFromAnotherTab);
    const removeBrowserSyncListeners = () => {
      cancelScheduledPersist();
      window.removeEventListener('focus', refreshWhenActive);
      window.removeEventListener('online', retryPendingPreferences);
      document.removeEventListener('visibilitychange', refreshWhenActive);
      window.removeEventListener('storage', syncFromAnotherTab);
    };
    import.meta.hot?.dispose(removeBrowserSyncListeners);
    let disposed = false;
    let removeResume: (() => void) | undefined;
    void useNativeLifecycle().onResume(retryPendingPreferences).then(remove => {
      if (disposed) remove();
      else removeResume = remove;
    }).catch(() => undefined);
    import.meta.hot?.dispose(() => { disposed = true; removeResume?.(); });
  });

  sideEffectsScope?.run(() => {
    watch(
      () => JSON.stringify(state.value),
      (nextJson, previousJson) => {
        if (isApplying.value) return;
        const next = JSON.parse(nextJson) as UserPreferences;
        const previous = JSON.parse(previousJson) as UserPreferences;
        const changed = Object.fromEntries(
          (Object.keys(next) as Array<keyof UserPreferences>)
            .filter(key => JSON.stringify(next[key]) !== JSON.stringify(previous[key]))
            .map(key => [key, next[key]])
        ) as Partial<UserPreferences>;
        mergePendingPatch(changed);
        const stamp = new Date().toISOString();
        manualUpdatedAt.value = stamp;
        isDirty.value = true;
        schedulePersist();
      },
      { flush: 'sync' }
    );
  });

  if (typeof colorMode === 'object' && 'preference' in colorMode) sideEffectsScope?.run(() => {
    watch(
      () => (colorMode as any).value,
      (mode) => {
        if (!mode || isApplying.value) return;
        const resolvedTheme = mode === 'dark' ? 'dark' : 'light';
        try {
          document.cookie = `tracker-theme-resolved=${resolvedTheme};path=/;max-age=31536000`;
        } catch { /* ignore */ }
        // Keep theme state and re-apply neutral palette scoped to dark only
        const pref = (colorMode as any).preference as ThemePreference | undefined;
        if (pref && state.value.theme !== pref) {
          state.value = { ...state.value, theme: pref };
        }
        applyNeutralPalette(state.value.neutralPalette);
      },
      { immediate: true }
    );
  });

  const setMode = (value: ViewMode) => {
    if (state.value.mode === value) return;
    state.value = { ...state.value, mode: value };
  };

  const setDisplayName = (value: string | null) => {
    let next: string | null = null;
    if (typeof value === 'string') {
      const normalized = value.replace(/\s+/g, ' ').slice(0, 80);
      next = normalized.trim().length > 0 ? normalized : null;
    }
    if (state.value.displayName === next) return;
    state.value = { ...state.value, displayName: next };
  };

  const coerceJournalLayout = (value: unknown): JournalLayout => {
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      // Nuxt UI components sometimes emit normalized item objects.
      if ('value' in obj) return coerceJournalLayout(obj.value);
      if ('id' in obj) return coerceJournalLayout(obj.id);
      if ('label' in obj) return coerceJournalLayout(obj.label);
    }
    const vRaw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    // Normalize common separators (some components emit the label like "Month Flow").
    const v = vRaw.replace(/[\s_]+/g, '-');
    const compact = vRaw.replace(/[^a-z]/g, ''); // handles non-ascii hyphens too
    if (v === 'calendar' || compact === 'calendar') return 'calendar';
    if (v === 'month-flow' || compact === 'monthflow') return 'month-flow';
    if (v === 'week-flow' || compact === 'weekflow') return 'week-flow';
    return 'calendar';
  };

  const setJournalLayout = (value: JournalLayout) => {
    const next = coerceJournalLayout(value);
    if (state.value.journalLayout === next) return;
    state.value = { ...state.value, journalLayout: next };
    // Ensure in-flight preference hydration can’t overwrite an immediate user action
    // (e.g. switching layout) before the deep watcher runs.
    if (import.meta.client && !isApplying.value) {
      const stamp = new Date().toISOString();
      manualUpdatedAt.value = stamp;
      isDirty.value = true;
      schedulePersist();
    }
  };

  const setJournalMobileView = (value: JournalMobileView) => {
    if (state.value.journalMobileView === value) return;
    state.value = { ...state.value, journalMobileView: value };
  };

  const setJournalSortOrder = (value: JournalSortOrder) => {
    const key = state.value.journalMobileView === 'calendar'
      ? 'journalCalendarSortOrder'
      : 'journalListSortOrder';
    if (state.value[key] === value && state.value.journalSortOrder === value) return;
    state.value = { ...state.value, [key]: value, journalSortOrder: value };
  };

  const setJournalCurrentMonthSummaryOpen = (value: boolean) => {
    if (state.value.journalCurrentMonthSummaryOpen === value) return;
    state.value = { ...state.value, journalCurrentMonthSummaryOpen: value };
  };

  const setSidebarPinned = (value: boolean) => {
    if (state.value.sidebarPinned === value) return;
    state.value = { ...state.value, sidebarPinned: value };
    if (import.meta.client) {
      try { document.cookie = `tracker-sidebar-pinned=${value ? '1' : '0'};path=/;max-age=31536000`; } catch { /* ignore */ }
    }
  };

  const setMonthFlowWeekSeparator = (value: boolean) => {
    if (state.value.showMonthFlowWeekSeparator === value) return;
    state.value = { ...state.value, showMonthFlowWeekSeparator: value };
  };

  const setWeekStartsOn = (value: WeekStartsOn) => {
    if (state.value.weekStartsOn === value) return;
    state.value = { ...state.value, weekStartsOn: value };
    if (import.meta.client) {
      try { document.cookie = `tracker-week-starts-on=${encodeURIComponent(String(value))};path=/;max-age=31536000`; } catch { /* ignore */ }
    }
  };

  const setExpandMonthsWithData = (value: boolean) => {
    if (state.value.expandMonthsWithData === value) return;
    state.value = { ...state.value, expandMonthsWithData: value };
  };

  const setHabitsShowHistoryFooter = (value: boolean) => {
    if (state.value.habitsShowHistoryFooter === value) return;
    state.value = { ...state.value, habitsShowHistoryFooter: value };
  };

  const setHabitsSectionCollapse = (value: boolean) => {
    if (state.value.habitsSectionCollapse === value) return;
    state.value = { ...state.value, habitsSectionCollapse: value };
  };

  const setMobileHabitsDivideIntoSections = (value: boolean) => {
    if (state.value.mobileHabitsDivideIntoSections === value) return;
    state.value = { ...state.value, mobileHabitsDivideIntoSections: value };
  };

  const setHabitsShowStreakPill = (value: boolean) => {
    if (state.value.habitsShowStreakPill === value) return;
    state.value = { ...state.value, habitsShowStreakPill: value };
  };

  const setHabitsUsePartialFill = (value: boolean) => {
    if (state.value.habitsUsePartialFill === value) return;
    state.value = { ...state.value, habitsUsePartialFill: value };
  };

  const setHomeHabitsShowStatusFilters = (value: boolean) => {
    if (import.meta.client) {
      try { document.cookie = `tracker-home-habits-status-filters=${value ? '1' : '0'};path=/;max-age=31536000`; } catch { /* ignore */ }
    }
    if (state.value.homeHabitsShowStatusFilters === value) return;
    state.value = { ...state.value, homeHabitsShowStatusFilters: value };
  };

  const setStoryBirthDate = (value: string | null) => {
    if (state.value.storyBirthDate === value) return;
    state.value = { ...state.value, storyBirthDate: value };
    writeStorySetupCache(authUserId.value ?? null, state.value);
  };

  const setStoryTimeZone = (value: string | null) => {
    const next = value && value.trim().length > 0 ? value.trim() : null;
    if (state.value.storyTimeZone === next) return;
    state.value = { ...state.value, storyTimeZone: next };
    writeStorySetupCache(authUserId.value ?? null, state.value);
  };

  const setStoryShowStats = (value: boolean) => {
    if (state.value.storyShowStats === value) return;
    state.value = { ...state.value, storyShowStats: value };
    if (import.meta.client) {
      try { document.cookie = `tracker-story-show-stats=${value ? '1' : '0'};path=/;max-age=31536000`; } catch { /* ignore */ }
    }
  };

  const setMobileStoryProgressMode = (value: MobileStoryProgressMode) => {
    if (!['life', 'year', 'none'].includes(value) || state.value.mobileStoryProgressMode === value) return;
    state.value = { ...state.value, mobileStoryProgressMode: value };
  };

  const setStoryLifeExpectancyYears = (value: number) => {
    const next = Math.min(130, Math.max(40, Math.round(value)));
    if (state.value.storyLifeExpectancyYears === next) return;
    state.value = { ...state.value, storyLifeExpectancyYears: next };
    writeStorySetupCache(authUserId.value ?? null, state.value);
  };

  const setStoryDescriptionDisplayMode = (value: StoryDescriptionDisplayMode) => {
    if (state.value.storyDescriptionDisplayMode === value) return;
    state.value = { ...state.value, storyDescriptionDisplayMode: value };
  };

  const setStoryCardAccentMode = (value: StoryCardAccentMode) => {
    if (!['dots', 'tint', 'none'].includes(value) || state.value.storyCardAccentMode === value) return;
    state.value = { ...state.value, storyCardAccentMode: value };
  };

  const setTheme = (value: ThemePreference) => {
    if (state.value.theme === value) return;
    state.value = { ...state.value, theme: value };
    if (import.meta.client && typeof colorMode === 'object' && 'preference' in colorMode && colorMode.preference !== value) {
      (colorMode as { preference: ThemePreference }).preference = value;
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

  const setJournalFont = (value: JournalFont) => {
    if (state.value.journalFont === value) return;
    state.value = { ...state.value, journalFont: value };
  };

  const setJournalFontSizeWeb = (value: JournalFontSize) => {
    if (state.value.journalFontSizeWeb === value) return;
    state.value = { ...state.value, journalFontSizeWeb: value };
  };

  const setJournalFontSizeMobile = (value: JournalFontSize) => {
    if (state.value.journalFontSizeMobile === value) return;
    state.value = { ...state.value, journalFontSizeMobile: value };
  };

  const setNeutralPalette = (value: NeutralPalette) => {
    if (state.value.neutralPalette === value) return;
    state.value = { ...state.value, neutralPalette: value };
    if (import.meta.client) {
      applyNeutralPalette(value);
    }
  };

  const setTintJournalCards = (value: boolean) => {
    const nextMode = value ? 'both' : 'dots';
    if (state.value.journalCardStatusColoringMode === nextMode) return;
    state.value = {
      ...state.value,
      journalCardStatusColoringMode: nextMode
    };
  };

  const setJournalCardStatusColoringMode = (value: JournalCardStatusColoringMode) => {
    const next = coerceJournalCardStatusColoringMode(value);
    if (state.value.journalCardStatusColoringMode === next) return;
    state.value = {
      ...state.value,
      journalCardStatusColoringMode: next
    };
  };

  const setMobileJournalCardStatusColoringMode = (value: 'dots' | 'tint' | 'none') => {
    if (!['dots', 'tint', 'none'].includes(value)) return;
    state.value = { ...state.value, mobileJournalCardStatusColoringMode: value };
  };

  const setJournalCardTintStatusSeriesId = (value: string | null) => {
    const next = value && value.trim().length > 0 ? value.trim() : null;
    if (state.value.journalCardTintStatusSeriesId === next) return;
    state.value = { ...state.value, journalCardTintStatusSeriesId: next };
  };

  const setJournalStatusSeries = (value: JournalStatusSeries[]) => {
    const next = cloneJournalStatusSeries(value);
    state.value = {
      ...state.value,
      journalStatusSeries: next
    };
  };

  const setJournalTags = (value: JournalTag[]) => {
    const next = cloneJournalTags(value);
    state.value = {
      ...state.value,
      journalTags: next
    };
  };

  const setStoryCategories = (value: StoryCategory[]) => {
    const next = cloneStoryCategories(value);
    state.value = {
      ...state.value,
      storyCategories: next
    };
  };

  const setJournalYear = (value: number) => {
    const nextYear = clampYear(value);
    const nextMonth = clampMonth(state.value.journalMonth, nextYear);
    if (state.value.journalYear === nextYear && state.value.journalMonth === nextMonth) return;
    state.value = { ...state.value, journalYear: nextYear, journalMonth: nextMonth };
    // Ensure in-flight preference hydration can’t overwrite an immediate user action
    // (e.g. switching month/year) before the deep watcher runs.
    if (import.meta.client && !isApplying.value) {
      const stamp = new Date().toISOString();
      manualUpdatedAt.value = stamp;
      isDirty.value = true;
      schedulePersist();
    }
    if (import.meta.client) {
      try {
        document.cookie = `tracker-journal-year=${encodeURIComponent(String(nextYear))};path=/;max-age=31536000`;
        document.cookie = `tracker-journal-month=${encodeURIComponent(String(nextMonth))};path=/;max-age=31536000`;
      } catch { /* ignore */ }
    }
  };

  const setJournalMonth = (value: number) => {
    const nextMonth = clampMonth(value, state.value.journalYear);
    if (state.value.journalMonth === nextMonth) return;
    state.value = { ...state.value, journalMonth: nextMonth };
    // Ensure in-flight preference hydration can’t overwrite an immediate user action
    // (e.g. switching month) before the deep watcher runs.
    if (import.meta.client && !isApplying.value) {
      const stamp = new Date().toISOString();
      manualUpdatedAt.value = stamp;
      isDirty.value = true;
      schedulePersist();
    }
    if (import.meta.client) {
      try { document.cookie = `tracker-journal-month=${encodeURIComponent(String(nextMonth))};path=/;max-age=31536000`; } catch { /* ignore */ }
    }
  };

  const setJournalShowMonths = (value: boolean) => {
    if (state.value.journalShowMonths === value) return;
    state.value = { ...state.value, journalShowMonths: value };
    // Ensure in-flight preference hydration can’t overwrite an immediate user action
    // (e.g. toggling “Show Entire Year”) before the deep watcher runs.
    if (import.meta.client && !isApplying.value) {
      const stamp = new Date().toISOString();
      manualUpdatedAt.value = stamp;
      isDirty.value = true;
      schedulePersist();
    }
    if (import.meta.client) {
      try { document.cookie = `tracker-journal-show-months=${value ? '1' : '0'};path=/;max-age=31536000`; } catch { /* ignore */ }
    }
  };

  const setHabitChartModalPreference = (habitId: string, value: HabitChartModalPreference) => {
    const key = habitId.trim();
    if (!key) return;

    const nextValue = habitChartModalPreferenceSchema.parse(value);
    const currentValue = state.value.habitChartModalByHabitId[key];
    if (
      currentValue
      && currentValue.mode === nextValue.mode
      && currentValue.recentPreset === nextValue.recentPreset
      && currentValue.calendarYear === nextValue.calendarYear
      && currentValue.mobileMode === nextValue.mobileMode
      && currentValue.mobileRecentPreset === nextValue.mobileRecentPreset
      && currentValue.mobileCalendarYear === nextValue.mobileCalendarYear
      && currentValue.showGoalLine === nextValue.showGoalLine
      && currentValue.showBarColors === nextValue.showBarColors
    ) {
      return;
    }

    state.value = {
      ...state.value,
      habitChartModalByHabitId: {
        ...state.value.habitChartModalByHabitId,
        [key]: nextValue
      }
    };
  };

  const setNotificationsEnabled = (value: boolean) => {
    if (state.value.notificationsEnabled === value) return;
    state.value = { ...state.value, notificationsEnabled: value };
  };

  const setDailyReminderEnabled = (value: boolean) => {
    if (state.value.dailyReminderEnabled === value) return;
    state.value = { ...state.value, dailyReminderEnabled: value };
  };

  const setDailyReminderTime = (value: string) => {
    const next = /^\d{2}:\d{2}$/.test(value) ? value : schemaDefaults.dailyReminderTime;
    if (state.value.dailyReminderTime === next) return;
    state.value = { ...state.value, dailyReminderTime: next };
  };

  const dismissExample = (key: ExampleVisibilityKey) => {
    if (state.value.examplesDismissed[key]) return;
    state.value = {
      ...state.value,
      examplesDismissed: {
        ...state.value.examplesDismissed,
        [key]: true
      }
    };
    // Persist this permanent choice immediately; local cache covers offline retry.
    void persistNow();
  };

  const dismissLifeSetup = () => {
    if (state.value.lifeSetupDismissed) return;
    state.value = { ...state.value, lifeSetupDismissed: true };
  };

  const dismissTrialNotice = () => {
    if (state.value.trialNoticeDismissed) return;
    state.value = { ...state.value, trialNoticeDismissed: true };
    void persistNow({ trialNoticeDismissed: true });
  };

  // One-time T0049 markers: set only when the step or card is actually shown; the server keeps them sticky.
  const markLifeSetupShown = async (key: 'lifeSetupFirstRunOffered' | 'lifeSetupNextStepShown') => {
    if (state.value[key]) return true;
    state.value = { ...state.value, [key]: true };
    return await persistNow({ [key]: true });
  };


  const persistNow = async (patch?: Partial<UserPreferences>) => {
    if (!import.meta.client) return false;
    cancelScheduledPersist();
    const uid = authUserId.value;
    const generation = preferenceOwnerEpoch();
    const stamp = new Date().toISOString();
    manualUpdatedAt.value = stamp;
    if (patch) mergePendingPatch(patch);

    if (!uid) {
      pendingServerPush.value = true;
      return true;
    }

    pendingServerPush.value = false;
    writeLocalCache(uid, state.value, stamp);
    const pending = takePendingPatch();
    if (!Object.keys(pending).length) return true;
    const saved = await pushPreferences(pending);
    // Callers may close an editor once the choice is durably accepted locally;
    // pendingSync distinguishes that from server confirmation.
    return saved || (authUserId.value === uid && preferenceOwnerEpoch() === generation && pendingDurable.value
      && Object.keys(pending).every(key => JSON.stringify(unsyncedPatch.value[key as keyof UserPreferences])
        === JSON.stringify(pending[key as keyof UserPreferences])));
  };

  // removed setNeutralColor

  return {
    mode: computed(() => state.value.mode),
    displayName: computed(() => state.value.displayName),
    journalLayout: computed(() => state.value.journalLayout),
    journalMobileView: computed(() => state.value.journalMobileView),
    journalListSortOrder: computed(() => state.value.journalListSortOrder),
    journalCalendarSortOrder: computed(() => state.value.journalCalendarSortOrder),
    journalSortOrder: computed(() => state.value.journalMobileView === 'calendar'
      ? state.value.journalCalendarSortOrder
      : state.value.journalListSortOrder),
    journalCurrentMonthSummaryOpen: computed(() => state.value.journalCurrentMonthSummaryOpen),
    showMonthFlowWeekSeparator: computed(() => state.value.showMonthFlowWeekSeparator),
    weekStartsOn: computed(() => state.value.weekStartsOn),
    expandMonthsWithData: computed(() => state.value.expandMonthsWithData),
    habitsShowHistoryFooter: computed(() => state.value.habitsShowHistoryFooter),
    habitsSectionCollapse: computed(() => state.value.habitsSectionCollapse),
    mobileHabitsDivideIntoSections: computed(() => state.value.mobileHabitsDivideIntoSections),
    habitsShowStreakPill: computed(() => state.value.habitsShowStreakPill),
    habitsUsePartialFill: computed(() => state.value.habitsUsePartialFill),
    homeHabitsShowStatusFilters: computed(() => state.value.homeHabitsShowStatusFilters),
    storyBirthDate: computed(() => state.value.storyBirthDate),
    storyTimeZone: computed(() => state.value.storyTimeZone),
    storyShowStats: computed(() => state.value.storyShowStats !== false),
    mobileStoryProgressMode: computed(() => state.value.mobileStoryProgressMode ?? schemaDefaults.mobileStoryProgressMode),
    storyLifeExpectancyYears: computed(() => state.value.storyLifeExpectancyYears ?? schemaDefaults.storyLifeExpectancyYears),
    storyDescriptionDisplayMode: computed(() => state.value.storyDescriptionDisplayMode ?? schemaDefaults.storyDescriptionDisplayMode),
    storyCardAccentMode: computed(() => state.value.storyCardAccentMode ?? schemaDefaults.storyCardAccentMode),
    sidebarPinned: computed(() => state.value.sidebarPinned),
    theme: computed(() => state.value.theme),
    bodyFont: computed(() => state.value.bodyFont),
    titleFont: computed(() => state.value.titleFont),
    journalFont: computed(() => state.value.journalFont),
    journalFontSizeWeb: computed(() => state.value.journalFontSizeWeb),
    journalFontSizeMobile: computed(() => state.value.journalFontSizeMobile),
    neutralPalette: computed(() => state.value.neutralPalette),
    tintJournalCards: computed(() => state.value.journalCardStatusColoringMode === 'tint' || state.value.journalCardStatusColoringMode === 'both'),
    journalCardStatusColoringMode: computed(() => state.value.journalCardStatusColoringMode),
    mobileJournalCardStatusColoringMode: computed(() => state.value.mobileJournalCardStatusColoringMode),
    setMobileJournalCardStatusColoringMode,
    journalCardTintStatusSeriesId: computed(() => state.value.journalCardTintStatusSeriesId),
    journalStatusSeries: computed(() => state.value.journalStatusSeries),
    journalTags: computed(() => state.value.journalTags),
    storyCategories: computed(() => state.value.storyCategories),
    journalYear: computed(() => state.value.journalYear),
    journalMonth: computed(() => state.value.journalMonth),
    journalShowMonths: computed(() => state.value.journalShowMonths),
    habitChartModalByHabitId: computed(() => state.value.habitChartModalByHabitId),
    notificationsEnabled: computed(() => state.value.notificationsEnabled),
    dailyReminderEnabled: computed(() => state.value.dailyReminderEnabled),
    dailyReminderTime: computed(() => state.value.dailyReminderTime),
    examplesDismissed: computed(() => state.value.examplesDismissed),
    lifeSetupDismissed: computed(() => state.value.lifeSetupDismissed),
    lifeSetupFirstRunOffered: computed(() => state.value.lifeSetupFirstRunOffered),
    lifeSetupNextStepShown: computed(() => state.value.lifeSetupNextStepShown),
    trialNoticeDismissed: computed(() => state.value.trialNoticeDismissed),
    examplesFirstLoadedDate: computed(() => state.value.examplesFirstLoadedDate ?? todayDateKey),
    // neutralColor removed
    hydrated: computed(() => isHydrated.value),
    applying: computed(() => isApplying.value),
    loading: computed(() => isFetching.value),
    /** Only the account's first server load; background refreshes keep the page as it is. */
    initialLoading: computed(() => isFetching.value && serverLoadedFor.value !== authUserId.value),
    saving: computed(() => isSaving.value),
    pendingSync: computed(() => Object.keys(unsyncedPatch.value).length > 0),
    lastSyncedAt: computed(() => manualUpdatedAt.value),
    refresh: loadFromServer,
    persistNow,
    dismissLifeSetup,
    dismissTrialNotice,
    markLifeSetupShown,
    setDisplayName,
    setMode,
    setJournalLayout,
    setJournalMobileView,
    setJournalSortOrder,
    setJournalCurrentMonthSummaryOpen,
    setSidebarPinned,
    setMonthFlowWeekSeparator,
    setWeekStartsOn,
    setExpandMonthsWithData,
    setHabitsShowHistoryFooter,
    setHabitsSectionCollapse,
    setMobileHabitsDivideIntoSections,
    setHabitsShowStreakPill,
    setHabitsUsePartialFill,
    setHomeHabitsShowStatusFilters,
    setStoryBirthDate,
    setStoryTimeZone,
    setStoryShowStats,
    setMobileStoryProgressMode,
    setStoryLifeExpectancyYears,
    setStoryDescriptionDisplayMode,
    setStoryCardAccentMode,
    setTheme,
    setBodyFont,
    setTitleFont,
    setJournalFont,
    setJournalFontSizeWeb,
    setJournalFontSizeMobile,
    setNeutralPalette,
    setTintJournalCards,
    setJournalCardStatusColoringMode,
    setJournalCardTintStatusSeriesId,
    setJournalStatusSeries,
    setJournalTags,
    setStoryCategories,
    setJournalYear,
    setJournalMonth,
    setJournalShowMonths,
    setHabitChartModalPreference,
    setNotificationsEnabled,
    setDailyReminderEnabled,
    setDailyReminderTime,
    dismissExample
  };
}
