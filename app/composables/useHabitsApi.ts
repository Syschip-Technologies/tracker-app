import type { HabitCreateInput, HabitConfigInput, Habit } from '~~/lib/domain/habits'
import { todayKey as localTodayKey } from '~/utils/dates'
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload'
import {
  readJsonFromStorage,
  readStringFromStorage,
  removeStorageKey,
  writeJsonToStorage
} from '~~/lib/utils/browserStorage'
import { captureHandledError, extractStatusCode } from '~/utils/sentryHandledError'

const HABITS_STORAGE_KEY_PREFIX = 'tracker.habits.session.v1';
const LEGACY_HABITS_STORAGE_KEY_PREFIX = 'tracker.habits.v2';
const LEGACY_HABITS_LAST_KEY_PREFIX = 'tracker.habits.last.v2';
const HABITS_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
type HabitsSnapshot = {
  items: Habit[];
  lastFetchedAt: number | null;
};

type RetryError = { response?: { status?: number }; statusCode?: number };

async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number; initialDelay?: number; maxDelay?: number; onRetry?: (attempt: number, error: unknown) => void } = {}
): Promise<T> {
  const { maxRetries = 3, initialDelay = 300, maxDelay = 3000, onRetry = () => {} } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const typedError = err as RetryError;
      const status = typedError.response?.status ?? typedError.statusCode;
      // Do not retry on 4xx or when max retries exceeded
      if (attempt >= maxRetries || (status && status >= 400 && status < 500)) {
        throw err;
      }

      const exponentialDelay = Math.min(initialDelay * Math.pow(2, attempt), maxDelay);
      const jitter = Math.random() * 0.3 * exponentialDelay;
      const delay = exponentialDelay + jitter;
      onRetry(attempt + 1, err);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}

export type ModalHabit = {
  title: string
  description?: string | null
  startDate: string
  endDate?: string | null
  missedEntryMode: 'neutral' | 'not-done'
  frequency?: { count: number, interval: number, unit: 'day'|'week'|'month' }
  tracking: {
    mode: 'boolean' | 'measured'
    direction?: 'at-least'|'at-most'
    oncePerDay?: boolean
    measurement?: Record<string, any>
  }
}

export function useHabitsApi(options: { appApi?: ReturnType<typeof useAppApi> } = {}) {
  const nuxtApp = useNuxtApp();
  const appApi = options.appApi ?? useAppApi();
  const items = useState<Habit[]>('habits.api.items', () => []);
  const loading = useState<boolean>('habits.api.loading', () => false);
  const error = useState<string | null>('habits.api.error', () => null);
  const hasLoaded = useState<boolean>('habits.api.hasLoaded', () => false);
  const lastFetchedAt = useState<number | null>('habits.api.lastFetched', () => null);
  const lastAuthUid = useState<string | null>('habits.api.lastAuthUid', () => null);
  // Guards against in-flight refreshes overwriting newer optimistic/local changes.
  const lastLocalMutationAt = useState<number>('habits.api.lastLocalMutationAt', () => 0);
  const mutationsInFlight = useState<number>('habits.api.mutationsInFlight', () => 0);
  const hydratedForUid = useState<string | null>('habits.api.hydratedForUid', () => null);
  // NOTE: Never store a Promise in useState (it will be serialized into the SSR payload and crash).
  // Keep the in-flight promise on the Nuxt app instance (per-request on SSR, persistent on client).
  const inflightKey = '__trackerHabitsRefreshInFlight';
  const getInFlight = (): Promise<void> | null => ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as Promise<void> | null) ?? null;
  const setInFlight = (p: Promise<void> | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = p;
  };

  const { isDemoMode } = useDemoMode();
  const { weekStartsOn } = useUserPreferences();
  const habitEntries = useHabitEntries();
  const chartCache = useHabitChartCache();
  const user = useSupabaseUser();
  const isClient = import.meta.client;

  const authUserId = computed<string | null>(() => {
    const u = user.value as any;
    const id = (u?.sub ?? u?.id ?? null) as string | null;
    return typeof id === 'string' && id.length > 0 ? id : null;
  });

  const storageKey = (uid: string) => `${HABITS_STORAGE_KEY_PREFIX}.${uid}`;
  const legacyStorageKeys = (uid: string) => ({
    data: `${LEGACY_HABITS_STORAGE_KEY_PREFIX}.${uid}`,
    last: `${LEGACY_HABITS_LAST_KEY_PREFIX}.${uid}`
  });

  const readPersisted = (uid: string | null): HabitsSnapshot | null => {
    if (!isClient || isDemoMode.value) return null;
    if (!uid) return null;

    const snapshot = readJsonFromStorage<HabitsSnapshot>('session', storageKey(uid));
    if (snapshot && Array.isArray(snapshot.items)) {
      return {
        items: snapshot.items,
        lastFetchedAt: Number.isFinite(snapshot.lastFetchedAt) ? snapshot.lastFetchedAt : null
      };
    }

    try {
      const keys = legacyStorageKeys(uid);
      const raw = readStringFromStorage('local', keys.data);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Habit[];
      if (!Array.isArray(parsed)) return null;
      const rawLast = readStringFromStorage('local', keys.last);
      const last = rawLast ? Number(rawLast) : null;
      return {
        items: parsed,
        lastFetchedAt: Number.isFinite(last) ? last : null
      };
    } catch (err) {
      console.warn('[useHabitsApi] Failed to read cached habits', err);
      return null;
    }
  };

  const persist = () => {
    if (!isClient || isDemoMode.value) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    const didPersist = writeJsonToStorage('session', storageKey(uid), {
      items: items.value,
      lastFetchedAt: lastFetchedAt.value
    } satisfies HabitsSnapshot);
    if (!didPersist) {
      console.warn('[useHabitsApi] Failed to persist habits cache');
    }
  };

  const markLocalMutation = () => {
    lastLocalMutationAt.value = Date.now();
  };

  const beginMutation = () => {
    mutationsInFlight.value += 1;
    markLocalMutation();
  };

  const endMutation = () => {
    mutationsInFlight.value = Math.max(0, mutationsInFlight.value - 1);
  };

  const resetLocal = (uidOverride?: string | null) => {
    items.value = [];
    hasLoaded.value = false;
    lastFetchedAt.value = null;
    hydratedForUid.value = null;
    if (isClient && !isDemoMode.value) {
      const uid = uidOverride ?? authUserId.value ?? lastAuthUid.value;
      try {
        if (uid) {
          removeStorageKey('session', storageKey(uid));
          const keys = legacyStorageKeys(uid);
          removeStorageKey('local', keys.data);
          removeStorageKey('local', keys.last);
        }
        // Back-compat cleanup (old unscoped keys).
        removeStorageKey('local', 'tracker.habits');
        removeStorageKey('local', 'tracker.habits.last');
      } catch (err) {
        console.warn('[useHabitsApi] Failed to clear habits cache', err);
      }
    }
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > HABITS_CACHE_TTL_MS;
  };

  const setItems = (nextItems: Habit[], options: { fetchedAt?: number; persistCache?: boolean } = {}) => {
    items.value = nextItems;
    hasLoaded.value = true;
    loading.value = false;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
    if (options.persistCache !== false) {
      persist();
    }
  };

  const markEntryPreloadWarmForNewHabit = (habit: Habit) => {
    if (!isClient || isDemoMode.value) return;
    const requests = buildHabitEntryPreloadRequests([habit], localTodayKey(), weekStartsOn.value);
    if (!requests.length) return;
    habitEntries.setEntries({ [habit.id]: [] }, { requests });
  };

  const hydrateFromStorage = (uid: string) => {
    if (!isClient || isDemoMode.value) return;
    if (hydratedForUid.value === uid) return;
    hydratedForUid.value = uid;
    const cached = readPersisted(uid);
    if (cached) {
      if (
        items.value.length > 0
        && lastFetchedAt.value != null
        && cached.lastFetchedAt != null
        && lastFetchedAt.value >= cached.lastFetchedAt
      ) {
        return;
      }
      items.value = cached.items;
      hasLoaded.value = true;
      lastFetchedAt.value = cached.lastFetchedAt;
    }
  };

  if (isClient) {
    watch(
      () => authUserId.value,
      (uid) => {
        if (!uid) return;
        hydrateFromStorage(uid);
      },
      { immediate: true }
    );
  }

  const refresh = async (opts: { silent?: boolean; force?: boolean } = {}) => {
    const existingInFlight = getInFlight();
    if (existingInFlight) return existingInFlight;

    const mustFetch = !!opts.force || items.value.length === 0 || isStale();
    if (!mustFetch) {
      return Promise.resolve();
    }

    const silent = !!opts.silent || items.value.length > 0;
    if (!silent) loading.value = true;
    error.value = null;

    const p = (async () => {
      const startedAt = Date.now();
      try {
        const res = await retryWithBackoff(
          () => appApi.fetchApi<Habit[]>('/api/habits'),
          {
            maxRetries: 3,
            initialDelay: 300,
            onRetry: (attempt, err) => {
              const message = err instanceof Error ? err.message : String(err ?? '');
              console.warn(`[useHabitsApi] Retry attempt ${attempt}/3 after error:`, message);
            }
          }
        );
        // If a local mutation happened while this request was in-flight, do not
        // overwrite local state (it can revert a freshly reordered/created habit).
        if (mutationsInFlight.value > 0 || lastLocalMutationAt.value > startedAt) {
          return;
        }

        items.value = res;
        hasLoaded.value = true;
        lastFetchedAt.value = Date.now();
        persist();
      } catch (e) {
        const status = (e as { response?: { status?: number }; statusCode?: number })?.response?.status ?? (e as any)?.statusCode;
        if (status === 401) {
          // During auth transitions in local dev, we can momentarily hit 401s.
          // Keep existing state instead of blanking the UI.
          return;
        }
        const dataMessage = (e as { data?: string })?.data;
        const message = e instanceof Error ? e.message : undefined;
        error.value = dataMessage ?? message ?? 'Failed to load habits (after retries)';
        console.error('[useHabitsApi] refresh failed after all retries:', e);
        captureHandledError(e, {
          feature: 'habits',
          operation: 'refresh',
          level: 'error',
          statusCode: extractStatusCode(e)
        })
      } finally {
        if (!silent) loading.value = false;
        setInFlight(null);
      }
    })();

    setInFlight(p);
    await p;
  };

  const mapModalToCreate = (habit: ModalHabit): HabitCreateInput => {
    const mode = habit.tracking.mode
    const base: HabitCreateInput = {
      title: habit.title,
      description: habit.description ?? null,
      startDate: habit.startDate,
      endDate: habit.endDate ?? null,
      missedEntryMode: habit.missedEntryMode,
      config: {
        trackingMode: mode,
        direction: 'at-least',
        applyScope: 'future',
      }
    }

    if (mode === 'boolean') {
      const dir = (habit.tracking.direction ?? 'at-least') as 'at-least' | 'at-most'
      const freq = habit.frequency ?? { count: 1, interval: 1, unit: 'day' as const }
      base.config.direction = dir
      base.config.boolean = {
        count: Number(freq.count) || 1,
        interval: Number(freq.interval) || 1,
        unit: freq.unit,
        oncePerDay: Boolean(habit.tracking.oncePerDay)
      }
      base.config.effectiveFrom = habit.startDate
      return base
    }

    const m = (habit.tracking.measurement ?? {}) as Record<string, any>
    const goal = (m.goal ?? {}) as Record<string, any>

    const isCategory = (value: string): value is NonNullable<HabitConfigInput['measured']>['category'] =>
      (['time', 'distance', 'volume', 'weight', 'energy', 'money', 'count'] as const).includes(value as any)
    const isCadenceUnit = (value: string): value is 'day' | 'week' | 'month' =>
      (['day', 'week', 'month'] as const).includes(value as any)

    const catRaw = String(m.category ?? 'count')
    const category = isCategory(catRaw) ? catRaw : 'count'

    // The web quantity editor stores cadence alongside its count labels while
    // the other editors use a dedicated cadence object. Accept both shapes at
    // this shared boundary so web and mobile produce the same domain config.
    const count = (m.count ?? {}) as Record<string, any>
    const cadence = (category === 'count' && (count.interval != null || count.unit != null)
      ? count
      : (m.cadence ?? { interval: 1, unit: 'day' })) as Record<string, any>

    const cadenceUnitRaw = String(cadence.unit ?? 'day')
    const cadenceUnit = isCadenceUnit(cadenceUnitRaw) ? cadenceUnitRaw : 'day'

    const direction = (habit.tracking.direction ?? goal.direction ?? 'at-least') as 'at-least' | 'at-most'
    base.config.direction = direction

    const out: NonNullable<HabitConfigInput['measured']> = {
      category,
      unit: typeof m.unit === 'string' ? m.unit : (typeof goal.unit === 'string' ? goal.unit : undefined),
      cadenceInterval: Number(cadence.interval) || 1,
      cadenceUnit
    }

    if (category === 'time') {
      const fmt = typeof m.timeFormat === 'string' ? m.timeFormat : (typeof m.format === 'string' ? m.format : undefined)
      if (fmt) out.timeFormat = fmt as any
      if (fmt === 'minutes' || fmt === 'hours') {
        out.goalValue = Number(goal.value ?? m.goalValue ?? 0)
        out.goalUnit = typeof goal.unit === 'string' ? goal.unit : out.unit
      } else {
        const parts = m.parts ?? goal.parts
        if (parts && typeof parts === 'object') out.goalParts = parts as any
      }
    } else if (category === 'count') {
      const labels = (count.labels ?? {}) as Record<string, any>
      if (count.amount != null || count.everyCount != null) {
        const every = Number(count.amount ?? count.everyCount)
        if (Number.isFinite(every)) out.everyCount = every
      }
      if (typeof labels.singular === 'string') out.countLabelSingular = labels.singular
      if (typeof labels.plural === 'string') out.countLabelPlural = labels.plural
      out.customCountLabel = Boolean(labels.singular || labels.plural)
    } else {
      if (goal.value != null) out.goalValue = Number(goal.value)
      if (typeof goal.unit === 'string') out.goalUnit = goal.unit
    }

    base.config.measured = out
    base.config.effectiveFrom = habit.startDate
    return base
  }

  const measuredConfigSignature = (cfg?: HabitConfigInput['measured']) => {
    if (!cfg) return 'none';
    const singular = cfg.countLabelSingular?.trim() || '';
    const plural = cfg.countLabelPlural?.trim() || '';
    return JSON.stringify({
      category: cfg.category,
      unit: cfg.unit ?? cfg.goalUnit ?? '',
      timeFormat: cfg.timeFormat ?? '',
      goalValue: cfg.goalValue ?? null,
      goalParts: cfg.goalParts ?? null,
      goalUnit: cfg.goalUnit ?? cfg.unit ?? '',
      cadenceInterval: cfg.cadenceInterval || 1,
      cadenceUnit: cfg.cadenceUnit || 'day',
      everyCount: cfg.everyCount ?? null,
      countLabelSingular: singular,
      countLabelPlural: plural,
      customCountLabel: Boolean(cfg.customCountLabel || singular || plural)
    });
  };

  const updateHabitFromModal = async (
    habitId: string,
    modalHabit: ModalHabit,
    opts: { applyScope?: 'future' | 'history'; original?: Habit }
  ) => {
    const orig = opts.original;
    if (!orig) {
      return null;
    }

    beginMutation();
    try {

      // Snapshot for rollback
      const snapshot = [...items.value];

    // Build optimistic next habit
    const nextCreate = mapModalToCreate(modalHabit);
    const nextConfig = nextCreate.config;
    nextConfig.applyScope = opts.applyScope ?? 'future';
    // Align config effective dates to the user's local day key.
    // Otherwise UTC-based effectiveFrom can be off by ~1 day for some users,
    // causing charts (and other dateKey-based views) to pick an older config.
    nextConfig.effectiveFrom = nextConfig.applyScope === 'history'
      ? (modalHabit.startDate ?? orig.startDate)
      : localTodayKey();

    const patch: Partial<HabitCreateInput> = {};
    if (modalHabit.title && modalHabit.title !== orig.title) patch.title = modalHabit.title;
    if ((modalHabit.description ?? null) !== (orig.description ?? null)) patch.description = modalHabit.description ?? null;
    if (modalHabit.startDate && modalHabit.startDate !== orig.startDate) patch.startDate = modalHabit.startDate;
    if (modalHabit.endDate !== undefined && modalHabit.endDate !== orig.endDate) patch.endDate = modalHabit.endDate ?? null;
    if (modalHabit.missedEntryMode && modalHabit.missedEntryMode !== orig.missedEntryMode) {
      patch.missedEntryMode = modalHabit.missedEntryMode;
    }

    const currentConfig = orig.currentConfig;
    const currentDir = currentConfig?.direction ?? 'at-least';
    const nextDir = nextConfig.direction ?? currentDir;
    const directionChanged = currentDir !== nextDir;

    let shouldCreateConfig = false;

    if (modalHabit.tracking.mode === 'measured') {
      const currentMeasured = currentConfig?.measured ? {
        ...currentConfig.measured,
        goalUnit: currentConfig.measured.goalUnit ?? currentConfig.measured.unit
      } as HabitConfigInput['measured'] : undefined;
      const nextMeasured = nextConfig.measured;
      const currentSignature = measuredConfigSignature(currentMeasured);
      const nextSignature = measuredConfigSignature(nextMeasured);
      const configChanged = currentSignature !== nextSignature;
      shouldCreateConfig = configChanged || directionChanged;
	    } else if (modalHabit.tracking.mode === 'boolean') {
	      const normalizeBoolean = (b: HabitConfigInput['boolean'] | null | undefined) => {
	        if (!b) return null;
	        return {
	          count: b.count ?? 1,
	          interval: b.interval ?? 1,
	          unit: b.unit ?? 'day',
	          oncePerDay: Boolean((b as any).oncePerDay)
	        };
	      };

	      const currentBoolean = normalizeBoolean(currentConfig?.boolean ?? null);
	      const nextBoolean = normalizeBoolean(nextConfig.boolean ?? null);
	      const booleanChanged = JSON.stringify(currentBoolean) !== JSON.stringify(nextBoolean);
	      shouldCreateConfig = booleanChanged || directionChanged;
	    }

    // Apply optimistic update to local items
    const idx = items.value.findIndex((h) => h.id === habitId);
    if (idx !== -1) {
      const existing = items.value[idx];
      if (!existing) {
        return null;
      }
      const nowIso = new Date().toISOString();
      const optimisticConfig: Habit['currentConfig'] | null = shouldCreateConfig
        ? (() => {
            const seed: NonNullable<Habit['currentConfig']> =
              existing.currentConfig ?? {
                id: `temp-config-${Date.now()}`,
                habitId: existing.id,
                effectiveFrom: nextConfig.effectiveFrom ?? existing.startDate,
                trackingMode: nextConfig.trackingMode,
                direction: nextConfig.direction ?? currentDir,
                boolean: nextConfig.boolean ?? null,
                measured: nextConfig.measured ?? null,
                createdAt: nowIso,
                updatedAt: nowIso
              };
            return {
              ...seed,
              trackingMode: nextConfig.trackingMode,
              direction: nextConfig.direction ?? currentDir,
              boolean: nextConfig.boolean ?? null,
              measured: nextConfig.measured ?? null,
              effectiveFrom: nextConfig.effectiveFrom ?? seed.effectiveFrom,
              updatedAt: nowIso
            };
          })()
        : existing.currentConfig;
      const optimistic: Habit = {
        ...existing,
        title: patch.title ?? existing.title,
        description: patch.description ?? existing.description,
        startDate: patch.startDate ?? existing.startDate,
        endDate: patch.endDate ?? existing.endDate,
        missedEntryMode: patch.missedEntryMode ?? existing.missedEntryMode,
        currentConfig: optimisticConfig
      };
      const nextItems = [...items.value];
      nextItems.splice(idx, 1, optimistic);
      items.value = nextItems;
      lastFetchedAt.value = Date.now();
      persist();
    }

    try {
      let updatedHabit: Habit | null = null;
      if (Object.keys(patch).length > 0) {
        updatedHabit = await appApi.fetchApi<Habit>(`/api/habits/${habitId}`, { method: 'PUT', body: patch });
      }

      if (shouldCreateConfig) {
        const createdConfig = await appApi.fetchApi<Habit['currentConfig']>(`/api/habits/${habitId}/configs`, {
          method: 'POST',
          body: nextConfig
        });

        // Reconcile local store with the server-provided config version (id, timestamps, etc).
        const idx2 = items.value.findIndex((h) => h.id === habitId);
        if (idx2 !== -1 && createdConfig) {
          const existing = items.value[idx2];
          if (existing) {
            const nextItems = [...items.value];
            nextItems.splice(idx2, 1, { ...existing, currentConfig: createdConfig });
            items.value = nextItems;
            lastFetchedAt.value = Date.now();
            persist();
          }
        }

        // Config changes affect chart meta + goal interpretation; invalidate so
        // the chart modal refetches immediately (even within TTL).
        chartCache.invalidate(habitId);
      }

      // Reconcile local store with server canonical habit fields (missedEntryMode, dates, etc).
      // Keep the currentConfig from local state unless the server returns one (it usually won't
      // reflect a newly created config in the same request flow).
        if (updatedHabit) {
          const idx2 = items.value.findIndex((h) => h.id === habitId);
          if (idx2 !== -1) {
            const existing = items.value[idx2];
            if (existing) {
              const nextItems = [...items.value];
              nextItems.splice(idx2, 1, { ...existing, ...updatedHabit, currentConfig: existing.currentConfig });
              items.value = nextItems;
              lastFetchedAt.value = Date.now();
              persist();
            }
          }
        }
      } catch (err) {
        // Roll back optimistic update
        console.error('[useHabitsApi] updateHabitFromModal failed, rolling back', err);
        captureHandledError(err, {
          feature: 'habits',
          operation: 'update_habit',
          level: 'error',
          statusCode: extractStatusCode(err)
        })
        items.value = snapshot;
        persist();
        throw err;
      }

      return items.value.find((h) => h.id === habitId) || null;
    } finally {
      endMutation();
    }
  };

  const createFromModal = async (modalHabit: ModalHabit) => {
    beginMutation();
    try {
      const habitId = globalThis.crypto?.randomUUID?.() ?? `local-habit-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const payload = {
        ...mapModalToCreate(modalHabit),
        id: habitId
      };
      const nowIso = new Date().toISOString();
      const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
      const nextSortOrder = (items.value || []).reduce((max, h) => Math.max(max, h.sortOrder ?? 0), -1) + 1;

      // Optimistic create: use the final client-generated id so downstream actions
      // (entries, charts, etc.) never target a placeholder habit id.
      const optimistic: Habit = {
        id: habitId,
        title: payload.title,
        description: payload.description ?? null,
        startDate: payload.startDate ?? modalHabit.startDate,
        endDate: payload.endDate ?? null,
        missedEntryMode: payload.missedEntryMode ?? 'neutral',
        sortOrder: nextSortOrder,
        createdAt: nowIso,
        updatedAt: nowIso,
        archivedAt: null,
        hasEntries: false,
        currentConfig: {
          id: `temp-config-${tempSuffix}`,
          habitId,
          effectiveFrom: payload.config.effectiveFrom ?? (payload.startDate ?? modalHabit.startDate),
          trackingMode: payload.config.trackingMode,
          direction: payload.config.direction ?? 'at-least',
          boolean: payload.config.boolean ?? null,
          measured: payload.config.measured ?? null,
          createdAt: nowIso,
          updatedAt: nowIso
        }
      };

      items.value = [...(items.value || []), optimistic];
      hasLoaded.value = true;
      lastFetchedAt.value = Date.now();
      markEntryPreloadWarmForNewHabit(optimistic);
      persist();

      try {
        const created = await appApi.fetchApi<Habit>('/api/habits', { method: 'POST', body: payload });
        items.value = (items.value || []).map((h) => (h.id === habitId ? created : h));
        lastFetchedAt.value = Date.now();
        persist();
        return created;
      } catch (err) {
        // Roll back optimistic create (targeted rollback to avoid clobbering other local edits).
        captureHandledError(err, {
          feature: 'habits',
          operation: 'create_habit',
          level: 'error',
          statusCode: extractStatusCode(err)
        })
        items.value = (items.value || []).filter((h) => h.id !== habitId);
        habitEntries.removeHabitEntries(habitId);
        lastFetchedAt.value = Date.now();
        persist();
        throw err;
      }
    } finally {
      endMutation();
    }
  }

  const deleteHabit = async (id: string) => {
    beginMutation();
    try {
      const snapshot = [...items.value];
      const next = items.value.filter(h => h.id !== id);
      items.value = next;
      lastFetchedAt.value = Date.now();
      persist();

      try {
        await appApi.fetchApi(`/api/habits/${id}`, { method: 'DELETE' });
      } catch (err) {
        console.error('[useHabitsApi] deleteHabit failed, rolling back', err);
        captureHandledError(err, {
          feature: 'habits',
          operation: 'delete_habit',
          level: 'error',
          statusCode: extractStatusCode(err)
        })
        items.value = snapshot;
        persist();
        throw err;
      }
    } finally {
      endMutation();
    }
  }

  const reorderItems = async (nextItems: Habit[], snapshot: Habit[]) => {
    const ids = (nextItems || []).map((habit) => String(habit?.id || '')).filter(Boolean);
    if (!ids.length) return;

    beginMutation();
    items.value = nextItems;
    hasLoaded.value = true;
    lastFetchedAt.value = Date.now();
    persist();

    try {
      await appApi.fetchApi('/api/habits/order', { method: 'PUT', body: { order: ids } });
      lastFetchedAt.value = Date.now();
      persist();
    } catch (err) {
      console.error('[useHabitsApi] reorderItems failed, rolling back', err);
      captureHandledError(err, {
        feature: 'habits',
        operation: 'persist_order',
        level: 'error',
        statusCode: extractStatusCode(err)
      });
      items.value = snapshot;
      lastFetchedAt.value = Date.now();
      persist();
      throw err;
    } finally {
      endMutation();
    }
  }

  const setItemsFromSnapshot = (
    nextItems: Habit[],
    options: { fetchedAt?: number; persistCache?: boolean; requestStartedAt?: number } = {}
  ) => {
    const requestStartedAt = options.requestStartedAt ?? null;
    if (
      requestStartedAt != null
      && (mutationsInFlight.value > 0 || lastLocalMutationAt.value > requestStartedAt)
    ) {
      return false;
    }

    setItems(nextItems, {
      fetchedAt: options.fetchedAt,
      persistCache: options.persistCache
    });
    return true;
  };

  const setArchived = async (habitId: string, archivedAt: string | null) => {
    beginMutation();
    const snapshot = items.value.slice();
    const existing = snapshot.find(habit => habit.id === habitId);
    if (!existing) {
      endMutation();
      throw new Error('Habit not found');
    }
    items.value = snapshot.map(habit => habit.id === habitId ? { ...habit, archivedAt } : habit);
    persist();
    try {
      const updated = await appApi.fetchApi<Habit>(`/api/habits/${habitId}`, {
        method: 'PUT',
        body: { archivedAt }
      });
      items.value = items.value.map(habit => habit.id === habitId ? { ...habit, ...updated } : habit);
      lastFetchedAt.value = Date.now();
      persist();
      return updated;
    } catch (error) {
      items.value = items.value.map(habit => habit.id === habitId ? existing : habit);
      persist();
      throw error;
    } finally {
      endMutation();
    }
  };

  // Auth integration: mirror journal behavior so caches reset per session
  if (isClient) {
    const authListenerKey = '__trackerHabitsAuthListenerAttached';
    const supabase = useSupabaseClient();
    const user = useSupabaseUser();

    if (!(nuxtApp as any)[authListenerKey]) {
      (nuxtApp as any)[authListenerKey] = true;

      supabase.auth.onAuthStateChange((event, session) => {
        const evt = String(event || '').toUpperCase();
        const uid =
          (session as any)?.user?.id ??
          (session as any)?.user?.sub ??
          (user.value as any)?.id ??
          (user.value as any)?.sub ??
          null;
        const nextUid = typeof uid === 'string' && uid.length > 0 ? uid : null;

        if (evt === 'SIGNED_OUT') {
          const prevUid = lastAuthUid.value ?? authUserId.value;
          lastAuthUid.value = null;
          hydratedForUid.value = null;
          resetLocal(prevUid ?? null);
          return;
        }

        if (evt === 'SIGNED_IN') {
          const prevUid = lastAuthUid.value;
          lastAuthUid.value = nextUid;
          if (prevUid && nextUid && prevUid !== nextUid) {
            resetLocal(prevUid);
          }
          if (nextUid) {
            hydrateFromStorage(nextUid);
          }
          // Supabase runs auth callbacks while holding its session lock.
          setTimeout(() => {
            void refresh({ silent: true, force: true }).catch((err) => {
              console.warn('[useHabitsApi] Auth-triggered refresh failed', err);
            });
          }, 0);
        }
      });
    }
  }

  return {
    items,
    loading,
    hasLoaded,
    error,
    refresh,
    setArchived,
    setItems,
    setItemsFromSnapshot,
    createFromModal,
    deleteHabit,
    updateHabitFromModal,
    reorderItems
  }
}
