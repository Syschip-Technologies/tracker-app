<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import { appDataSchema, type DayEntry } from '~~/lib/domain/appData';
import { buildJournalExample } from '~~/lib/domain/firstLoadExamples';
import type { JournalSwatch } from '~~/lib/domain/journal';
import { cloneJournalTags, getEnabledJournalStatusSeries } from '~~/lib/domain/journal';
import { getWeekInfoUTC, orderWeekdayLabels, startOfWeekKeyUTC, weekdayIndexUTC } from '~~/lib/domain/weekStart';

// Components are auto-imported via Nuxt components configuration (moved to /app)

// Client-only rendering for journal to avoid SSR width issues
// Use auth middleware and default layout to show email verification banner
definePageMeta({ 
  middleware: 'auth',
  appView: 'journal'
});

const {
  mode,
  journalLayout,
  expandMonthsWithData,
  weekStartsOn,
  journalStatusSeries,
  journalTags,
  examplesDismissed,
  examplesFirstLoadedDate,
  dismissExample
} = useUserPreferences();
const isMonthFlowLayout = computed(() => journalLayout.value === 'month-flow');
const isCalendarLayout = computed(() => journalLayout.value === 'calendar');
const { data, meta, dataReady, loadData, applyFetchedData, getDay, upsertDay, setData } = useJournalData();
const route = useRoute();
const router = useRouter();
const {
  journalDetailsDraft,
  clearJournalDetailsDraft
} = useHomeComposerDrafts();

const { year, month, showMonths, setAvailableYears, setContentLoading } = useJournalScope();
const editDayInput = useState<string>('journal.editDayInput', () => '');

const today = useTodayKeyState().value;
const selectedEntry = ref<string | null>(null);
const modalOpen = ref(false);
const handledHomeComposeKey = ref<string | null>(null);

// Accordion expansion state keyed by YYYY-MM
const expandedMonths = ref<Set<string>>(new Set());
const monthMetadata = ref<Map<string, MonthSummary>>(new Map());
const manualMonthOverrides = ref<Map<string, boolean>>(new Map());

const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2,'0')}`;
const isMonthExpanded = (y: number, m: number) => {
  if (showMonths.value) {
    return year.value === y && month.value === m;
  }
  return expandedMonths.value.has(monthKey(y, m));
};
const defaultExpansionForMonth = (month: MonthSummary) => {
  if (month.year === todayYear && month.month === todayMonth) {
    return true;
  }
  if (month.isEmpty) {
    return false;
  }
  return expandMonthsWithData.value;
};
const applyExpansionState = () => {
  if (showMonths.value) {
    expandedMonths.value = new Set([monthKey(year.value, month.value)]);
    return;
  }
  const map = monthMetadata.value;
  const overrides = manualMonthOverrides.value;
  const final = new Set<string>();

  map.forEach((month, key) => {
    const override = overrides.get(key);
    const defaultExpanded = defaultExpansionForMonth(month);
    const shouldExpand = override !== undefined ? override : defaultExpanded;
    if (shouldExpand) {
      final.add(key);
    }
  });

  expandedMonths.value = final;
};
const toggleMonth = (y: number, m: number) => {
  if (showMonths.value) {
    return;
  }
  const key = monthKey(y, m);
  const meta = monthMetadata.value.get(key);
  if (!meta) {
    return;
  }

  const currentState = expandedMonths.value.has(key);
  const nextState = !currentState;
  const defaultState = defaultExpansionForMonth(meta);

  const overrides = new Map(manualMonthOverrides.value);
  if (nextState === defaultState) {
    overrides.delete(key);
  } else {
    overrides.set(key, nextState);
  }
  manualMonthOverrides.value = overrides;
  applyExpansionState();
};

const handleCardClick = (dateKey: string) => {
  selectedEntry.value = dateKey;
  modalOpen.value = true;
};

const modalEntry = computed<DayEntry | undefined>(() => {
  if (!selectedEntry.value) return undefined;

  const existing = getDay(selectedEntry.value);
  const draft = journalDetailsDraft.value;
  if (!draft || draft.dateKey !== selectedEntry.value) {
    return existing;
  }

  return {
    date: selectedEntry.value,
    text: draft.text,
    journalEntry: draft.journalEntry ?? existing?.journalEntry ?? '',
    color: draft.color,
    statusSelections: draft.statusSelections,
    tagIds: draft.tagIds,
    completedHabits: existing?.completedHabits ?? [],
    mediaCount: existing?.mediaCount ?? 0,
    mediaThumbUrl: existing?.mediaThumbUrl ?? null,
    mediaThumbPreviewUrl: existing?.mediaThumbPreviewUrl ?? null,
    createdAt: existing?.createdAt ?? null,
    updatedAt: existing?.updatedAt ?? null
  };
});

const openDayFromSidebar = (dateKey: string) => {
  const normalized = dateKey.trim();
  if (!normalized) {
    return;
  }

  let rangeToLoad: { from: string; to: string } | null = null;

  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const [, yStr = '0', mStr = '0'] = match;
    const y = Number.parseInt(yStr, 10);
    const m = Number.parseInt(mStr, 10);
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      year.value = y;
      month.value = m;
      // Force-load the relevant data window before opening the modal so the
      // user sees existing entries immediately when navigating via sidebar.
      const from = showMonths.value
        ? `${y}-${String(m).padStart(2, '0')}-01`
        : `${y}-01-01`;
      const to = showMonths.value
        ? (() => {
            const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
            const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
            return end <= today ? end : today;
          })()
        : (`${y}-12-31` <= today ? `${y}-12-31` : today);

      rangeToLoad = { from, to };
    }
  }

  handleCardClick(normalized);

  if (!rangeToLoad) {
    return;
  }

  void loadData({ silent: true, force: true, range: rangeToLoad }).catch(() => {
    // Ignore background load failures; modal can still open on an empty draft state.
  });
};

const handleGoToDayEvent = (event: Event) => {
  const detail = (event as CustomEvent<string>).detail;
  if (typeof detail === 'string') {
    openDayFromSidebar(detail);
  }
};

const submitEditDay = () => {
  const target = editDayInput.value.trim();
  if (!target) {
    return;
  }
  window.dispatchEvent(new CustomEvent('journal:go-to-day', { detail: target }));
  editDayInput.value = '';
};

const [todayYearStr = '0', todayMonthStr = '0'] = today.split('-');
const todayYear = Number.parseInt(todayYearStr, 10);
const todayMonth = Number.parseInt(todayMonthStr, 10);
const hasAnyJournalContent = computed(() => (
  (meta.value?.yearsWithEntries?.length ?? 0) > 0
  || data.value.days.some((day) => (
    (day.text ?? '').trim().length > 0
    || (day.journalEntry ?? '').trim().length > 0
    || Object.keys(day.statusSelections ?? {}).length > 0
    || (day.tagIds?.length ?? 0) > 0
    || (day.mediaCount ?? 0) > 0
  ))
));
const journalExample = computed(() => (
  dataReady.value && !hasAnyJournalContent.value && !examplesDismissed.value.journal
    ? buildJournalExample(examplesFirstLoadedDate.value)
    : null
));

const startTodayEntryFromExample = () => {
  selectedEntry.value = today;
  modalOpen.value = true;
};

type MonthSummary = {
  month: number;
  year: number;
  label: string;
  days: string[];
  visibleDays: string[];
  overview: {
    capturedDays: number;
    journalDays: number;
    memoryDays: number;
    topTags: Array<{ id: string; label: string; swatch: JournalSwatch; count: number }>;
    statusSeries: Array<{
      id: string;
      label: string;
      total: number;
      options: Array<{ id: string; label: string; swatch: JournalSwatch; count: number }>;
    }>;
  };
  isEmpty: boolean;
};

const enabledMonthStatusSeries = computed(() => getEnabledJournalStatusSeries(journalStatusSeries.value));
const monthTagLookup = computed(() => new Map(
  cloneJournalTags(journalTags.value).map((tag) => [tag.id, tag] as const)
));

const hasMeaningfulMonthEntry = (entry: DayEntry | null | undefined) => {
  if (!entry) return false;
  const text = (entry.text ?? '').trim();
  const journal = (entry.journalEntry ?? '').trim();
  return text.length > 0
    || journal.length > 0
    || entry.completedHabits.length > 0
    || Object.keys(entry.statusSelections ?? {}).length > 0
    || (entry.tagIds?.length ?? 0) > 0;
};

const months = computed<MonthSummary[]>(() => {
  const targetYear = year.value;
  const maxMonth = targetYear === todayYear ? todayMonth : 12;
  const ymList = showMonths.value
    ? [{ year: targetYear, month: month.value }]
    : Array.from({ length: maxMonth }, (_, idx) => ({ year: targetYear, month: idx + 1 }));

  return ymList.map(({ year: ymYear, month: ymMonth }) => {
    const days = getMonthDays(ymYear, ymMonth);

    const filteredDays = days.filter((dateKey) => {
      const entry = getDay(dateKey);
      const hasText = (entry?.text ?? '').trim().length > 0;
      const isToday = dateKey === today;
      const isPast = dateKey < today;
      return hasText || isToday || isPast;
    });

    const visibleDays = filteredDays.length > 0
      ? filteredDays
      : days.filter((dateKey) => dateKey <= today);

    const entriesThisMonth = days
      .map((dk) => getDay(dk))
      .filter((entry): entry is NonNullable<typeof entry> => !!entry);

    const capturedEntries = entriesThisMonth.filter((entry) => hasMeaningfulMonthEntry(entry));
    const hasEntries = capturedEntries.length > 0;

    const tagCounts = new Map<string, number>();
    for (const entry of entriesThisMonth) {
      for (const tagId of new Set(entry.tagIds ?? [])) {
        tagCounts.set(tagId, (tagCounts.get(tagId) ?? 0) + 1);
      }
    }

    const topTags = [...tagCounts.entries()]
      .map(([tagId, count]) => {
        const source = monthTagLookup.value.get(tagId);
        return {
          id: tagId,
          label: source?.label ?? tagId,
          swatch: source?.swatch ?? 'blue',
          count
        };
      })
      .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));

    const statusSeries = enabledMonthStatusSeries.value
      .map((series) => {
        const options = series.options.map((option) => ({
          id: option.id,
          label: option.label,
          swatch: option.swatch,
          count: entriesThisMonth.reduce((sum, entry) => (
            sum + (entry.statusSelections?.[series.id] === option.id ? 1 : 0)
          ), 0)
        }));
        const total = options.reduce((sum, option) => sum + option.count, 0);
        return {
          id: series.id,
          label: series.label,
          total,
          options
        };
      })
      .filter((series) => series.total > 0);

    const label = monthLabel(ymYear, ymMonth);
    const isEmpty = !hasEntries;

    return {
      month: ymMonth,
      year: ymYear,
      label,
      days,
      visibleDays,
      overview: {
        capturedDays: capturedEntries.length,
        journalDays: entriesThisMonth.filter((entry) => (entry.journalEntry ?? '').trim().length > 0).length,
        memoryDays: entriesThisMonth.filter((entry) => (entry.mediaCount ?? 0) > 0).length,
        topTags,
        statusSeries
      },
      isEmpty
    };
  });
});

const availableYearsFromData = computed(() => {
  const years = (meta.value?.yearsWithEntries ?? []).filter((n) => Number.isFinite(n));
  return Array.from(new Set(years)).sort((a, b) => a - b);
});

watch(availableYearsFromData, (years) => {
  setAvailableYears(years);
}, { immediate: true });

watch(dataReady, (ready) => {
  setContentLoading(!ready);
}, { immediate: true });

const startOfMonthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;
const endOfMonthKey = (y: number, m: number) => {
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};
const minDateKey = (a: string, b: string) => (a <= b ? a : b);

const desiredRange = computed(() => {
  const y = year.value;
  const m = month.value;
  if (showMonths.value) {
    const from = startOfMonthKey(y, m);
    const to = minDateKey(endOfMonthKey(y, m), today);
    return { from, to };
  }
  const from = `${y}-01-01`;
  const to = minDateKey(`${y}-12-31`, today);
  return { from, to };
});

const prefetchedRanges = useState<Record<string, boolean>>('journal.prefetchedRanges', () => ({}));
const prefetchKey = (range: { from: string; to: string }) => `${range.from}:${range.to}`;

const prevMonthRange = (y: number, m: number) => {
  let yy = y;
  let mm = m - 1;
  if (mm < 1) {
    mm = 12;
    yy -= 1;
  }
  const from = startOfMonthKey(yy, mm);
  const to = minDateKey(endOfMonthKey(yy, mm), today);
  return { from, to };
};

watch(
  desiredRange,
  async (range) => {
    await loadData({ silent: dataReady.value, range });

    // Prefetch the previous month to reduce perceived lag when paging back.
    if (!import.meta.client || !showMonths.value) return;

    const prev = prevMonthRange(year.value, month.value);
    const key = prefetchKey(prev);
    if (prefetchedRanges.value[key]) return;
    prefetchedRanges.value[key] = true;

    try {
      const payload = appDataSchema.parse(await $fetch('/api/app-data', {
        query: { from: prev.from, to: prev.to }
      }));
      applyFetchedData(payload, { range: prev });
    } catch (err: any) {
      const status = (err as { response?: { status?: number }; statusCode?: number })?.response?.status ?? err?.statusCode;
      if (status !== 401) {
        console.warn('[journal] prefetch previous month failed', err);
      }
    }
  },
  { immediate: true }
);

function ensureMonthSummary(targetYear: number, targetMonth: number): MonthSummary {
  const existing = months.value.find((m) => m.year === targetYear && m.month === targetMonth);
  if (existing) {
    return existing;
  }

  const days = getMonthDays(targetYear, targetMonth);
  const label = monthLabel(targetYear, targetMonth);

  return {
    month: targetMonth,
    year: targetYear,
    label,
    days,
    visibleDays: days,
    overview: {
      capturedDays: 0,
      journalDays: 0,
      memoryDays: 0,
      topTags: [],
      statusSeries: []
    },
    isEmpty: true
  };
}

const visibleMonths = computed<MonthSummary[]>(() => {
  if (showMonths.value) {
    return [ensureMonthSummary(year.value, month.value)];
  }
  const maxMonth = year.value === todayYear ? todayMonth : 12;
  const out: MonthSummary[] = [];
  for (let m = 1; m <= maxMonth; m += 1) {
    out.push(ensureMonthSummary(year.value, m));
  }
  return out;
});

watch(visibleMonths, (list) => {
  const nextMap = new Map<string, MonthSummary>();
  for (const month of list) {
    nextMap.set(monthKey(month.year, month.month), month);
  }
  monthMetadata.value = nextMap;

  if (showMonths.value) {
    manualMonthOverrides.value = new Map();
    expandedMonths.value = new Set([monthKey(year.value, month.value)]);
    return;
  }

  const overrides = new Map(manualMonthOverrides.value);
  overrides.forEach((_value, key) => {
    const meta = nextMap.get(key);
    if (!meta) {
      overrides.delete(key);
      return;
    }
    if (meta.isEmpty) {
      overrides.delete(key);
    }
  });
  manualMonthOverrides.value = overrides;

  applyExpansionState();
}, { deep: true, immediate: true });

watch(expandMonthsWithData, () => {
  if (showMonths.value) {
    return;
  }
  const overrides = new Map(manualMonthOverrides.value);
  overrides.forEach((value, key) => {
    const meta = monthMetadata.value.get(key);
    if (!meta) {
      overrides.delete(key);
      return;
    }
    const defaultState = defaultExpansionForMonth(meta);
    if (value === defaultState) {
      overrides.delete(key);
    }
  });
  manualMonthOverrides.value = overrides;
  applyExpansionState();
});

watch(showMonths, (value) => {
  if (value) {
    manualMonthOverrides.value = new Map();
    expandedMonths.value = new Set([monthKey(year.value, month.value)]);
  } else {
    applyExpansionState();
  }
});

watch([year, month], () => {
  if (showMonths.value) {
    expandedMonths.value = new Set([monthKey(year.value, month.value)]);
  }
});

// Week layout helpers
const WEEKDAY_LABELS_SUN_FIRST = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_LABELS = computed(() => orderWeekdayLabels(WEEKDAY_LABELS_SUN_FIRST, weekStartsOn.value));

type WeekMeta = {
  id: string;
  weekLabel: string;
  slots: (string | null)[];
  days: string[];
  direction: 'ltr' | 'rtl';
};

const getWeekdayIndex = (dateKey: string) => {
  return weekdayIndexUTC(dateKey, weekStartsOn.value);
};

const getWeekMetaForDate = (dateKey: string): { id: string; weekLabel: string } => {
  const weekStart = startOfWeekKeyUTC(dateKey, weekStartsOn.value);
  const { week } = getWeekInfoUTC(dateKey, weekStartsOn.value);
  return { id: weekStart, weekLabel: `W${week}` };
};

const weeksByMonth = computed(() => {
  const sourceMonths = visibleMonths.value;

  return sourceMonths.map((month) => {
    const weekList: WeekMeta[] = [];
    const weekMap = new Map<string, WeekMeta>();

    for (const dateKey of month.visibleDays) {
      const { id, weekLabel } = getWeekMetaForDate(dateKey);

      let weekMeta = weekMap.get(id);
      if (!weekMeta) {
        weekMeta = {
          id,
          weekLabel,
          slots: Array.from({ length: 7 }, () => null),
          days: [],
          direction: 'ltr'
        };
        weekMap.set(id, weekMeta);
        weekList.push(weekMeta);
      }

      const weekdayIdx = getWeekdayIndex(dateKey);
      weekMeta.slots[weekdayIdx] = dateKey;
      weekMeta.days.push(dateKey);
    }

    weekList.forEach((weekMeta) => {
      weekMeta.days.sort((a, b) => getWeekdayIndex(a) - getWeekdayIndex(b));
      const hasWeekStart = weekMeta.slots[0] !== null;
      const hasWeekEnd = weekMeta.slots[6] !== null;
      weekMeta.direction = !hasWeekStart && hasWeekEnd ? 'rtl' : 'ltr';
    });

    return {
      ...month,
      weeks: weekList.filter(week => week.slots.some(Boolean))
    };
  });
});

// Load data on mount
onMounted(async () => {
  if (import.meta.client) {
    window.addEventListener('journal:go-to-day', handleGoToDayEvent as EventListener);
  }
});

onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('journal:go-to-day', handleGoToDayEvent as EventListener);
  }
  setContentLoading(false);
});

const clearHomeComposeQuery = async () => {
  const nextQuery = { ...route.query };
  delete nextQuery.compose;
  delete nextQuery.modal;
  delete nextQuery.date;
  await router.replace({ query: nextQuery });
};

watch(
  () => [route.query.compose, route.query.modal, route.query.date] as const,
  async ([compose, modal, date]) => {
    if (compose !== 'home' || modal !== 'journal' || typeof date !== 'string' || !date) {
      handledHomeComposeKey.value = null;
      return;
    }

    const key = `${compose}:${modal}:${date}`;
    if (handledHomeComposeKey.value === key) return;
    handledHomeComposeKey.value = key;

    openDayFromSidebar(date);
    await clearHomeComposeQuery();
  },
  { immediate: true }
);

// Watch for layout changes and scroll to bottom if mode is 'recent'
watch(journalLayout, async () => {
  if (mode.value === 'recent') {
    await nextTick();
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
  }
});

// When data becomes ready (first load without cache), scroll for 'recent' mode
watch(dataReady, async (ready) => {
  if (ready && mode.value === 'recent') {
    await nextTick();
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
  }
});

const handleModalClose = () => {
  modalOpen.value = false;
  clearJournalDetailsDraft();
};

const handleModalSave = async (patch: Partial<DayEntry>) => {
  if (!selectedEntry.value) {
    return;
  }

  const dateKey = selectedEntry.value;

  try {
    await upsertDay(dateKey, patch);
    clearJournalDetailsDraft();
  } catch (err) {
    console.error('Failed to save:', err);
  }
};

const handleModalMediaCountChange = (payload: {
  count: number;
  firstThumbUrl: string | null;
  firstThumbKind: 'image' | 'video' | null;
  firstThumbDurationMs: number | null;
}) => {
  if (!selectedEntry.value) {
    return;
  }

  const dateKey = selectedEntry.value;
  const { count, firstThumbUrl, firstThumbKind, firstThumbDurationMs } = payload;
  const existing = getDay(dateKey);
  const now = new Date().toISOString();

  if (!existing) {
    if (count <= 0) return;

    setData({
      ...data.value,
      days: [
        ...data.value.days,
        {
          date: dateKey,
          text: '',
          journalEntry: null,
          color: 'neutral',
          statusSelections: {},
          tagIds: [],
          completedHabits: [],
          mediaCount: count,
          mediaThumbUrl: firstThumbUrl,
          mediaThumbPreviewUrl: null,
          mediaThumbKind: firstThumbKind,
          mediaThumbDurationMs: firstThumbDurationMs,
          createdAt: now,
          updatedAt: now
        }
      ]
    });
    return;
  }

  const hasOtherContent =
    (existing.text ?? '').trim().length > 0 ||
    (existing.journalEntry ?? '').trim().length > 0 ||
    existing.completedHabits.length > 0 ||
    Object.keys(existing.statusSelections ?? {}).length > 0 ||
    (existing.tagIds?.length ?? 0) > 0;

  if (count <= 0 && !hasOtherContent) {
    setData({
      ...data.value,
      days: data.value.days.filter((day) => day.date !== dateKey)
    });
    return;
  }

  setData({
    ...data.value,
    days: data.value.days.map((day) => (
      day.date === dateKey
        ? {
            ...day,
            mediaCount: count,
            mediaThumbUrl: firstThumbUrl,
            mediaThumbPreviewUrl: count > 0 && firstThumbUrl === day.mediaThumbUrl
              ? day.mediaThumbPreviewUrl ?? null
              : null,
            mediaThumbKind: count > 0 ? firstThumbKind : null,
            mediaThumbDurationMs: count > 0 ? firstThumbDurationMs : null
          }
        : day
    ))
  });
};

// Dedicated journal page; no tab state needed here
</script>

<template>
  <section>
    <ClientOnly>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="app-skeleton h-6 w-36" />
              <USkeleton class="app-skeleton h-6 w-20" />
            </div>
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-md" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-md" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-md" />
          </div>
        </div>
      </template>

      <div v-if="!dataReady" class="px-4 sm:px-6 lg:px-8 py-8">
        <div class="space-y-4">
          <div class="flex items-center gap-3">
            <USkeleton class="app-skeleton h-6 w-36" />
            <USkeleton class="app-skeleton h-4 w-20" />
          </div>
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-md" />
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-md" />
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-md" />
        </div>
      </div>
      <div v-else>
        <div v-if="journalExample" class="px-4 pb-6 pt-2 sm:px-6 lg:px-8">
          <UCard
            :ui="{ root: 'home-dashboard-card mx-auto max-w-3xl overflow-hidden rounded-md border border-transparent ring-0 shadow-none', body: 'p-5 sm:p-6' }"
          >
            <div class="space-y-5">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div class="mb-2 w-fit rounded-full bg-muted/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Example
                  </div>
                  <h2 class="font-display text-2xl font-semibold tracking-tight text-highlighted">
                    A saved day can hold the full story.
                  </h2>
                  <div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                    <span class="font-semibold text-toned">{{ journalExample.weekdayLabel }}</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ journalExample.dateLabel }}</span>
                  </div>
                </div>
                <button
                  type="button"
                  class="text-sm font-semibold text-muted transition-colors hover:text-default"
                  @click="dismissExample('journal')"
                >
                  Hide Example
                </button>
              </div>

              <div class="rounded-sm bg-[var(--home-panel-input-bg)] px-4 py-3">
                <p class="text-base leading-relaxed text-default">{{ journalExample.summary }}</p>
              </div>

              <div class="grid grid-cols-2 gap-2">
                <img
                  v-for="item in journalExample.media"
                  :key="item.id"
                  :src="item.thumbUrl"
                  alt=""
                  class="aspect-[4/3] w-full rounded-sm object-cover"
                  loading="lazy"
                >
              </div>

              <p class="line-clamp-6 text-sm leading-relaxed text-toned">{{ journalExample.journalEntry }}</p>

              <div class="flex justify-end">
                <UButton
                  color="neutral"
                  variant="outline"
                  size="lg"
                  class="app-soft-primary-action"
                  icon="i-lucide-plus"
                  @click="startTodayEntryFromExample"
                >
                  Start Today's Entry
                </UButton>
              </div>
            </div>
          </UCard>
        </div>

        <div v-if="!showMonths && visibleMonths.length === 0" class="flex items-center justify-center" style="min-height: calc(100vh - var(--app-header-h, 48px));">
          <UCard class="w-full max-w-md text-center">
            <template #header>
              <h3 class="font-display text-lg font-semibold tracking-tight">No entries for {{ year }}</h3>
            </template>
            <p class="text-sm text-muted">Choose a date to add your first entry for this year.</p>
            <div class="mt-5 flex items-center justify-center gap-3">
              <UInput
                v-model="editDayInput"
                type="date"
                size="sm"
                class="w-40"
                :max="today"
              />
              <UButton
                color="neutral"
                variant="outline"
                size="md"
                class="app-soft-primary-action"
                :disabled="!editDayInput"
                @click="submitEditDay"
              >
                Edit Day
              </UButton>
            </div>
          </UCard>
        </div>

        <!-- Month Flow Layout -->
        <div v-else-if="isMonthFlowLayout" class="space-y-8">
          <div
            v-for="monthSummary in visibleMonths"
            :key="`${monthSummary.year}-${monthSummary.month}`"
            class="space-y-4"
          >
            <MonthAccordionHeader
              :label="monthSummary.label"
              :overview="monthSummary.overview"
              :is-empty="monthSummary.isEmpty"
              :expanded="isMonthExpanded(monthSummary.year, monthSummary.month)"
              :is-current="monthSummary.year === todayYear && monthSummary.month === todayMonth"
              :disabled="showMonths"
              @toggle="toggleMonth(monthSummary.year, monthSummary.month)"
            />

            <div v-if="isMonthExpanded(monthSummary.year, monthSummary.month)" class="space-y-2">
              <MonthFlowRows
                :days="monthSummary.visibleDays"
                :get-day="getDay"
                :today="today"
                @open-day="handleCardClick"
              />
            </div>
          </div>
        </div>

        <!-- Calendar Layout -->
        <div v-else-if="isCalendarLayout" class="space-y-8">
          <div
            v-for="monthSummary in weeksByMonth"
            :key="`${monthSummary.year}-${monthSummary.month}`"
            class="space-y-6"
          >
            <MonthAccordionHeader
              :label="monthSummary.label"
              :overview="monthSummary.overview"
              :is-empty="monthSummary.isEmpty"
              :expanded="isMonthExpanded(monthSummary.year, monthSummary.month)"
              :is-current="monthSummary.year === todayYear && monthSummary.month === todayMonth"
              :disabled="showMonths"
              :class="'ml-10'"
              @toggle="toggleMonth(monthSummary.year, monthSummary.month)"
            />

            <template v-if="isMonthExpanded(monthSummary.year, monthSummary.month)">
              <div class="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center -ml-4 pr-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                <div />
                <div class="grid grid-cols-7 gap-x-2">
                  <span v-for="weekday in WEEKDAY_LABELS" :key="weekday" class="flex items-center justify-center">
                    {{ weekday }}
                  </span>
                </div>
              </div>

              <div v-if="monthSummary.weeks.length > 0" class="space-y-3">
                <div
                  v-for="week in monthSummary.weeks"
                  :key="`${week.id}-${monthSummary.year}-${monthSummary.month}`"
                  class="grid grid-cols-[3.5rem_minmax(0,1fr)] items-stretch -ml-4 pr-1"
                >
                  <div class="flex w-8 flex-shrink-0 items-center justify-center">
                    <span class="text-[11px] uppercase tracking-wide text-muted">{{ week.weekLabel }}</span>
                  </div>
                  <div class="grid grid-cols-7 gap-x-2">
                    <template v-for="(slot, slotIdx) in week.slots" :key="`${week.id}-${slotIdx}`">
                      <JournalCard
                        v-if="slot"
                        class="h-full"
                        layout="fill"
                        :show-weekday="false"
                        :date-key="slot"
                        :entry="getDay(slot)"
                        :is-today="slot === today"
                        @click="handleCardClick(slot)"
                      />
                      <div v-else class="h-full" aria-hidden="true" />
                    </template>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- Week Flow Layout -->
        <div v-else class="space-y-8">
          <div
            v-for="monthSummary in weeksByMonth"
            :key="`${monthSummary.year}-${monthSummary.month}`"
            class="space-y-4"
          >
            <MonthAccordionHeader
              :label="monthSummary.label"
              :overview="monthSummary.overview"
              :is-empty="monthSummary.isEmpty"
              :expanded="isMonthExpanded(monthSummary.year, monthSummary.month)"
              :is-current="monthSummary.year === todayYear && monthSummary.month === todayMonth"
              :disabled="showMonths"
              :class="'ml-10'"
              @toggle="toggleMonth(monthSummary.year, monthSummary.month)"
            />

            <div v-if="isMonthExpanded(monthSummary.year, monthSummary.month) && monthSummary.weeks.length > 0" class="space-y-3">
              <WeekFlowRow
                v-for="week in monthSummary.weeks"
                :key="`${week.id}-${monthSummary.year}-${monthSummary.month}`"
                :week="week"
                :get-day="getDay"
                :today="today"
                @open-day="handleCardClick"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Journal Entry Modal -->
      <JournalModal
        v-model:is-open="modalOpen"
        :date-key="selectedEntry || today"
        :entry="modalEntry"
        @close="handleModalClose"
        @media-count-change="handleModalMediaCountChange"
        @save="handleModalSave"
      />

    </ClientOnly>
  </section>
</template>
