<!--
  Invariants:
  Mobile day flow: a day tap opens the quick drawer; openMobileDay ignores future dates and awaits prepareForDateChange (flushes autosave; asks to stop a running upload; blocked after a failed save). Drawer -> page uses router replace plus entryReturn=drawer so Back/down returns to the drawer; closing a directly opened page, and leaving the route, pass the same upload check. Search and resurfacing open the page at the matching tab; Back returns to the launching surface.
  The today first-use example is built here outside day data (never persisted or counted); a stale example URL must never become an editable real day.
-->
<script setup lang="ts">
import type { DayEntry } from '~~/lib/domain/appData';
import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import { buildJournalExample, buildJournalExampleDayEntry } from '~~/lib/domain/firstLoadExamples';
import type { JournalSwatch } from '~~/lib/domain/journal';
import { cloneJournalTags, deriveLegacyColorFromStatusSelections, getEnabledJournalStatusSeries } from '~~/lib/domain/journal';
import { addDaysKeyUTC, getWeekInfoUTC, orderWeekdayLabels, startOfWeekKeyUTC, weekdayIndexUTC } from '~~/lib/domain/weekStart';
import type { MobileJournalDay, MobileJournalEntryPresentation, MobileJournalEntryTab, MobileJournalMonth } from '~/types/mobileJournal';
import type { JournalSearchResult } from '~/composables/useJournalSearch';
import type { LocationQueryRaw } from 'vue-router';
import { monthLabel } from '~/utils/dates';
import { endOfMonthKey, journalViewRange, minDateKey, startOfMonthKey } from '~/utils/journalViewRange';

// Components are auto-imported via Nuxt components configuration (moved to /app)

// Client-only rendering for journal to avoid SSR width issues
// Use auth middleware and default layout to show email verification banner
definePageMeta({ 
  middleware: ['auth', 'first-run'],
  appView: 'journal'
});
const {
  mode,
  journalLayout,
  journalMobileView,
  journalSortOrder,
  setJournalMobileView,
  setJournalSortOrder,
  expandMonthsWithData,
  weekStartsOn,
  journalStatusSeries,
  journalTags,
  examplesDismissed,
  dismissExample
} = useUserPreferences();
const { useMobileShell } = useMobileShellRuntime();
const contextualReminderOffer = useContextualReminderOffer();
const isMonthFlowLayout = computed(() => journalLayout.value === 'month-flow');
const isCalendarLayout = computed(() => journalLayout.value === 'calendar');
const { data, meta, dataReady, hasRangeCoverage, loadData, prefetchRange, getDay, upsertDay, latestWriteGuard, setData } = useJournalData();
const route = useRoute();
const router = useRouter();
const {
  journalDetailsDraft,
  clearJournalDetailsDraft
} = useHomeComposerDrafts();

const {
  year: persistedYear,
  month: persistedMonth,
  showMonths,
  setAvailableYears,
  setContentLoading
} = useJournalScope();
const {
  listYear: mobileListYear,
  listMonth: mobileListMonth,
  calendarYear: mobileCalendarYear,
  setListCursor: setMobileListCursor,
  setCalendarYear: setMobileCalendarYear
} = useMobileJournalBrowseScope();
const year = computed<number>({
  get: () => {
    if (!useMobileShell.value) return persistedYear.value;
    return journalMobileView.value === 'list' ? mobileListYear.value : mobileCalendarYear.value;
  },
  set: (value) => {
    if (!useMobileShell.value) {
      persistedYear.value = value;
      return;
    }
    if (journalMobileView.value === 'list') {
      setMobileListCursor(value, mobileListMonth.value);
    } else {
      setMobileCalendarYear(value);
    }
  }
});
const month = computed<number>({
  get: () => useMobileShell.value ? mobileListMonth.value : persistedMonth.value,
  set: (value) => {
    if (!useMobileShell.value) {
      persistedMonth.value = value;
      return;
    }
    if (journalMobileView.value === 'list') {
      setMobileListCursor(mobileListYear.value, value);
    }
  }
});
const editDayInput = useState<string>('journal.editDayInput', () => '');

const today = useExampleTodayKey();
const selectedEntry = ref<string | null>(null);
const webExampleOpen = ref(false);
const modalOpen = ref(false);
const webInitialPanel = ref<'overview' | 'journal' | 'memories' | null>(null);
const mobileSearchOpen = computed(() => useMobileShell.value && route.query.search === '1');
const mobileEntryModal = ref<{ prepareForDateChange: () => Promise<boolean>; confirmLeaveWhileUploading: () => Promise<boolean> } | null>(null);

const firstQueryValue = (value: unknown) => Array.isArray(value) ? value[0] : value;
const queryString = (value: unknown) => {
  const candidate = firstQueryValue(value);
  return typeof candidate === 'string' ? candidate : '';
};
const mobileEntryDate = computed(() => {
  const value = queryString(route.query.date);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today.value ? value : null;
});
const mobileEntryPresentation = computed<MobileJournalEntryPresentation>(() => (
  queryString(route.query.entry) === 'page' ? 'page' : 'drawer'
));
const mobileEntryTab = computed<MobileJournalEntryTab>(() => {
  const value = queryString(route.query.tab);
  return value === 'journal' || value === 'media' ? value : 'summary';
});
const mobileEntryOpen = computed(() => (
  useMobileShell.value
  && mobileEntryDate.value !== null
  && ['drawer', 'page'].includes(queryString(route.query.entry))
));
const mobileExampleRequested = computed(() => useMobileShell.value && queryString(route.query.entryExample) === 'journal');

const withoutMobileEntryQuery = () => {
  const query = { ...route.query };
  delete query.entry;
  delete query.tab;
  delete query.entryReturn;
  delete query.entryExample;
  delete query.date;
  delete query.compose;
  delete query.modal;
  delete query.panel;
  return query;
};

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
  if (month.year === todayYear.value && month.month === todayMonth.value) {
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
  webExampleOpen.value = false;
  selectedEntry.value = dateKey;
  modalOpen.value = true;
};

const openWebExample = () => {
  if (!journalExampleDayEntry.value) return;
  selectedEntry.value = journalExampleDayEntry.value.date;
  webExampleOpen.value = true;
  modalOpen.value = true;
};

const handleGridCardClick = (dateKey: string) => {
  if (dateKey === journalExampleDayEntry.value?.date) {
    openWebExample();
    return;
  }
  handleCardClick(dateKey);
};

const setMobileEntryRoute = async (options: {
  dateKey: string;
  presentation: MobileJournalEntryPresentation;
  tab?: MobileJournalEntryTab;
  returnToDrawer?: boolean;
  replace?: boolean;
  example?: boolean;
}) => {
  const query: LocationQueryRaw = {
    ...route.query,
    date: options.dateKey,
    entry: options.presentation,
    ...(options.presentation === 'page' ? { tab: options.tab ?? 'summary' } : {}),
    ...(options.returnToDrawer ? { entryReturn: 'drawer' } : {})
  };
  delete query.compose;
  delete query.modal;
  delete query.panel;
  if (options.example) query.entryExample = 'journal';
  else delete query.entryExample;
  if (options.presentation === 'drawer') {
    delete query.tab;
    delete query.entryReturn;
  }
  if (options.replace) {
    await router.replace({ query });
    return;
  }
  await router.push({ query });
};

const closeMobileEntry = async () => {
  if (import.meta.client && window.history.state?.back) {
    router.back();
    return;
  }
  await router.replace({ query: withoutMobileEntryQuery() });
};

const requestMobileEntryPage = async (tab: MobileJournalEntryTab) => {
  if (!mobileEntryDate.value) return;
  await setMobileEntryRoute({
    dateKey: mobileEntryDate.value,
    example: mobileExampleRequested.value,
    presentation: 'page',
    tab,
    returnToDrawer: mobileEntryPresentation.value === 'drawer',
    replace: mobileEntryPresentation.value === 'drawer'
  });
};

const requestMobileEntryDrawer = async () => {
  if (queryString(route.query.entryReturn) === 'drawer' && mobileEntryDate.value) {
    await setMobileEntryRoute({
      dateKey: mobileEntryDate.value,
      example: mobileExampleRequested.value,
      presentation: 'drawer',
      replace: true
    });
    return;
  }
  // Closing a page opened directly (not from the drawer) leaves the day: same checks as the entry's own close.
  if (await mobileEntryModal.value?.prepareForDateChange() === false) return;
  await closeMobileEntry();
};
// Another tab, or a history step (browser Back) that closes the entry or changes its day, while the day's media is
// uploading: ask before stopping it. Routes this page sets itself have already asked (nothing is uploading then).
onBeforeRouteLeave(async () => {
  if (mobileEntryOpen.value && await mobileEntryModal.value?.confirmLeaveWhileUploading() === false) return false;
});
onBeforeRouteUpdate(async (to) => {
  if (!mobileEntryOpen.value) return;
  const staysOnDay = ['drawer', 'page'].includes(queryString(to.query.entry)) && queryString(to.query.date) === mobileEntryDate.value;
  if (!staysOnDay && await mobileEntryModal.value?.confirmLeaveWhileUploading() === false) return false;
});

const requestMobileEntryTab = async (tab: MobileJournalEntryTab) => {
  if (!mobileEntryDate.value || mobileEntryPresentation.value !== 'page') return;
  await setMobileEntryRoute({
    dateKey: mobileEntryDate.value,
    example: mobileExampleRequested.value,
    presentation: 'page',
    tab,
    returnToDrawer: queryString(route.query.entryReturn) === 'drawer',
    replace: true
  });
};

const modalEntry = computed<DayEntry | undefined>(() => {
  if (!selectedEntry.value) return undefined;

  if (isSelectedEntryExample.value) {
    return journalExampleDayEntry.value ?? undefined;
  }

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

// T0056: when Today handed over unsaved text, the editors diff against what was confirmed, so that text is still saved.
const modalBaseEntry = computed<DayEntry | undefined>(() => {
  const draft = journalDetailsDraft.value;
  const entry = modalEntry.value;
  if (!entry || isSelectedEntryExample.value || !draft || draft.dateKey !== selectedEntry.value) return undefined;
  const existing = getDay(draft.dateKey);
  return {
    ...entry,
    text: draft.baseline?.text ?? existing?.text ?? '',
    statusSelections: { ...(draft.baseline?.statusSelections ?? existing?.statusSelections ?? {}) },
    // Colour only restates a mood; neutral keeps the baseline's statuses as they are.
    color: 'neutral'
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
            return end <= today.value ? end : today.value;
          })()
        : (`${y}-12-31` <= today.value ? `${y}-12-31` : today.value);

      rangeToLoad = { from, to };
    }
  }

  if (useMobileShell.value) {
    void setMobileEntryRoute({ dateKey: normalized, presentation: 'drawer' });
  } else {
    handleCardClick(normalized);
  }

  if (!rangeToLoad) {
    return;
  }

  void loadData({ silent: true, force: true, range: rangeToLoad }).catch(() => {
    // Ignore background load failures; modal can still open on an empty draft state.
  });
};

const handleGoToDayEvent = (event: Event) => {
  const detail = (event as CustomEvent<string | { date: string; panel?: 'overview' | 'journal' | 'memories' | null }>).detail;
  if (typeof detail === 'string') {
    openDayFromSidebar(detail);
    return;
  }
  if (detail?.date) {
    webInitialPanel.value = detail.panel ?? null;
    openDayFromSidebar(detail.date);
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

const todayYear = computed(() => Number.parseInt(today.value.slice(0, 4), 10));
const todayMonth = computed(() => Number.parseInt(today.value.slice(5, 7), 10));
watch(today, (current, previous) => {
  if (year.value !== Number.parseInt(previous.slice(0, 4), 10)) return;
  const wasCurrentMonth = month.value === Number.parseInt(previous.slice(5, 7), 10);
  year.value = Number.parseInt(current.slice(0, 4), 10);
  if (wasCurrentMonth) month.value = Number.parseInt(current.slice(5, 7), 10);
});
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
    ? buildJournalExample(today.value)
    : null
));
const journalExampleDayEntry = computed(() => {
  if (!journalExample.value) return null;
  const entry = buildJournalExampleDayEntry(today.value);
  const statusSeries = getEnabledJournalStatusSeries(journalStatusSeries.value);
  const selectedSeries = statusSeries.find(series => series.id === 'mood' && series.options.some(option => option.id === 'great')) ?? statusSeries[0];
  const selectedOption = selectedSeries?.options.find(option => option.id === 'great') ?? selectedSeries?.options[0];
  const statusSelections: Record<string, string> = selectedSeries && selectedOption ? { [selectedSeries.id]: selectedOption.id } : {};
  const selectedTag = journalTags.value.find(tag => tag.id === 'friends' && tag.enabled)
    ?? journalTags.value.find(tag => tag.enabled);
  return {
    ...entry,
    color: deriveLegacyColorFromStatusSelections(statusSelections),
    statusSelections,
    tagIds: selectedTag ? [selectedTag.id] : []
  };
});
let examplePositionInitialized = false;
watch(journalExampleDayEntry, (entry) => {
  if (!entry || useMobileShell.value || examplePositionInitialized) return;
  examplePositionInitialized = true;
  year.value = Number.parseInt(entry.date.slice(0, 4), 10);
  if (showMonths.value) month.value = Number.parseInt(entry.date.slice(5, 7), 10);
}, { immediate: true });
const isSelectedEntryExample = computed(() => useMobileShell.value
  ? mobileExampleRequested.value
  : webExampleOpen.value);
const getDisplayDay = (dateKey: string) => {
  const example = journalExampleDayEntry.value;
  return example?.date === dateKey ? example : getDay(dateKey);
};
const openTodayEntry = () => {
  handleCardClick(today.value);
};
const clearJournalExample = () => {
  const wasSelected = isSelectedEntryExample.value;
  dismissExample('journal');
  if (wasSelected) {
    if (useMobileShell.value) void closeMobileEntry();
    else modalOpen.value = false;
    selectedEntry.value = null;
  }
  webExampleOpen.value = false;
};

watch(journalExampleDayEntry, (entry) => {
  if (!useMobileShell.value && webExampleOpen.value && (!entry || entry.date !== selectedEntry.value)) {
    handleModalClose();
  }
});

// A stale sample URL must never turn into an editable real day after dismissal or first save.
watch([dataReady, journalExampleDayEntry, mobileEntryOpen, mobileExampleRequested, mobileEntryDate], ([ready, example, open, requested, date]) => {
  if (ready && open && requested && (!example || date !== example.date)) void router.replace({ query: withoutMobileEntryQuery() });
});

type MonthSummary = {
  month: number;
  year: number;
  label: string;
  days: string[];
  visibleDays: string[];
  overview: {
    entries: number;
    journaled: number;
    captures: number;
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
    || (entry.tagIds?.length ?? 0) > 0
    || (entry.mediaCount ?? 0) > 0;
};

const hasWrittenMonthEntry = (entry: DayEntry) => (
  (entry.text ?? '').trim().length > 0
  || (entry.journalEntry ?? '').trim().length > 0
);

const months = computed<MonthSummary[]>(() => {
  const targetYear = year.value;
  const maxMonth = targetYear === todayYear.value ? todayMonth.value : 12;
  const ymList = showMonths.value
    ? [{ year: targetYear, month: month.value }]
    : Array.from({ length: maxMonth }, (_, idx) => ({ year: targetYear, month: idx + 1 }));

  return ymList.map(({ year: ymYear, month: ymMonth }) => {
    const days = getMonthDays(ymYear, ymMonth);

    const filteredDays = days.filter((dateKey) => {
      const entry = getDay(dateKey);
      const hasText = (entry?.text ?? '').trim().length > 0;
      const isToday = dateKey === today.value;
      const isPast = dateKey < today.value;
      return hasText || isToday || isPast;
    });

    const visibleDays = filteredDays.length > 0
      ? filteredDays
      : days.filter((dateKey) => dateKey <= today.value);

    const entriesThisMonth = days
      .map((dk) => getDay(dk))
      .filter((entry): entry is NonNullable<typeof entry> => !!entry);

    const writtenEntries = entriesThisMonth.filter(hasWrittenMonthEntry);
    const hasEntries = entriesThisMonth.some((entry) => hasMeaningfulMonthEntry(entry));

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
        entries: writtenEntries.length,
        journaled: entriesThisMonth.filter((entry) => (entry.journalEntry ?? '').trim().length > 0).length,
        captures: entriesThisMonth.reduce((total, entry) => total + (entry.mediaCount ?? 0), 0),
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

const desiredRange = computed(() => journalViewRange({
  year: year.value,
  month: month.value,
  today: today.value,
  monthView: useMobileShell.value ? journalMobileView.value === 'list' : showMonths.value
}));

const prevMonthRange = (y: number, m: number) => {
  let yy = y;
  let mm = m - 1;
  if (mm < 1) {
    mm = 12;
    yy -= 1;
  }
  const from = startOfMonthKey(yy, mm);
  const to = minDateKey(endOfMonthKey(yy, mm), today.value);
  return { from, to };
};

const earlierMobileMonthsRange = (y: number, m: number) => {
  if (m === 1) return prevMonthRange(y, m);
  return {
    from: `${y}-01-01`,
    to: endOfMonthKey(y, m - 1)
  };
};

const periodLoading = ref(false);
const mobileEntryLoading = computed(() => mobileEntryOpen.value && (!dataReady.value || (!mobileExampleRequested.value && periodLoading.value)));
let periodLoadSequence = 0;

watch([dataReady, periodLoading], ([ready, loadingPeriod]) => {
  setContentLoading(!ready || loadingPeriod);
}, { immediate: true });

watch(
  desiredRange,
  async (range) => {
    const loadSequence = ++periodLoadSequence;
    periodLoading.value = dataReady.value && !hasRangeCoverage(range);

    try {
      await loadData({ silent: dataReady.value, range });
    } finally {
      if (loadSequence === periodLoadSequence) {
        periodLoading.value = false;
      }
    }

    // Once the visible mobile month has settled, warm all prior months in this
    // year as one bounded range. January instead warms the adjacent December.
    // `loadData` owns coverage, freshness, and in-flight de-duplication, so a
    // failed prefetch is never incorrectly remembered as complete.
    if (!import.meta.client || !useMobileShell.value || journalMobileView.value !== 'list') return;
    if (desiredRange.value.from !== range.from || desiredRange.value.to !== range.to) return;

    const [rangeYear = 0, rangeMonth = 0] = range.from.split('-').map((value) => Number.parseInt(value, 10));
    if (!Number.isFinite(rangeYear) || !Number.isFinite(rangeMonth)) return;
    const earlierRange = earlierMobileMonthsRange(rangeYear, rangeMonth);
    if (earlierRange.to < earlierRange.from) return;

    void prefetchRange(earlierRange).catch(() => {
      console.warn('[journal] history_prefetch_failed');
    });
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
      entries: 0,
      journaled: 0,
      captures: 0,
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
  const maxMonth = year.value === todayYear.value ? todayMonth.value : 12;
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

const buildMobileMonth = (targetYear: number, targetMonth: number): MobileJournalMonth => {
  const days = getMonthDays(targetYear, targetMonth);
  const entries = days
    .map((dateKey) => getDay(dateKey))
    .filter((entry): entry is DayEntry => Boolean(entry));
  const tagCounts = new Map<string, number>();
  for (const entry of entries) {
    for (const tagId of new Set(entry.tagIds ?? [])) {
      tagCounts.set(tagId, (tagCounts.get(tagId) ?? 0) + 1);
    }
  }
  const statusSeries = enabledMonthStatusSeries.value
    .map((series) => {
      const options = series.options.map((option) => ({
        id: option.id,
        label: option.label,
        swatch: option.swatch,
        count: entries.filter((entry) => entry.statusSelections?.[series.id] === option.id).length
      }));
      return {
        id: series.id,
        label: series.label,
        total: options.reduce((sum, option) => sum + option.count, 0),
        options
      };
    })
    .filter((series) => series.total > 0);
  const overview = {
    entries: entries.filter(hasWrittenMonthEntry).length,
    journaled: entries.filter((entry) => (entry.journalEntry ?? '').trim().length > 0).length,
    captures: entries.reduce((sum, entry) => sum + (entry.mediaCount ?? 0), 0),
    topTags: [...tagCounts.entries()]
      .map(([id, count]) => {
        const tag = monthTagLookup.value.get(id);
        return { id, label: tag?.label ?? id, swatch: tag?.swatch ?? 'blue' as JournalSwatch, count };
      })
      .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)),
    statusSeries
  };
  return {
    key: monthKey(targetYear, targetMonth),
    month: targetMonth,
    year: targetYear,
    label: monthLabel(targetYear, targetMonth),
    days,
    overview,
    isCurrent: targetYear === todayYear.value && targetMonth === todayMonth.value,
    isEmpty: !entries.some(hasMeaningfulMonthEntry)
  };
};

const mobileCurrentMonth = computed(() => buildMobileMonth(year.value, month.value));
const mobileCalendarMonths = computed(() => {
  const maxMonth = year.value === todayYear.value ? todayMonth.value : 12;
  const result = Array.from({ length: maxMonth }, (_, index) => buildMobileMonth(year.value, index + 1))
    .filter((item) => item.isCurrent || !item.isEmpty);
  return journalSortOrder.value === 'desc' ? result.reverse() : result;
});
const mobileEntryRecord = computed<Record<string, DayEntry>>(() => {
  const record: Record<string, DayEntry> = {};
  for (const day of data.value.days) record[day.date] = day;
  return record;
});
const mobileListDays = computed<MobileJournalDay[]>(() => {
  const items = mobileCurrentMonth.value.days
    .filter((dateKey) => dateKey <= today.value)
    .map((dateKey) => ({ dateKey, entry: getDay(dateKey) ?? null, isToday: dateKey === today.value }));
  return journalSortOrder.value === 'desc' ? items.reverse() : items;
});
const mobilePeriodLabel = computed(() => journalMobileView.value === 'list'
  ? monthLabel(year.value, month.value)
  : String(year.value));
const mobileCanMoveForward = computed(() => journalMobileView.value === 'list'
  ? year.value < todayYear.value || (year.value === todayYear.value && month.value < todayMonth.value)
  : year.value < todayYear.value);
const moveMobilePeriod = (direction: -1 | 1) => {
  if (direction > 0 && !mobileCanMoveForward.value) return;
  if (journalMobileView.value === 'calendar') {
    year.value += direction;
    return;
  }
  let nextMonth = month.value + direction;
  let nextYear = year.value;
  if (nextMonth < 1) { nextMonth = 12; nextYear -= 1; }
  if (nextMonth > 12) { nextMonth = 1; nextYear += 1; }
  year.value = nextYear;
  month.value = nextMonth;
};
const openMobileSearch = () => router.push({ query: { ...route.query, search: '1' } });
const closeMobileSearch = async () => {
  const query = { ...route.query };
  delete query.search;
  await router.replace({ query });
};
const openMobileDay = async (dateKey: string) => {
  if (dateKey > today.value) return;
  if (mobileEntryOpen.value && dateKey !== mobileEntryDate.value) {
    const ready = await mobileEntryModal.value?.prepareForDateChange();
    if (ready === false) return;
  }
  const [targetYear, targetMonth] = dateKey.split('-').map(Number);
  if (Number.isFinite(targetYear)) year.value = targetYear;
  if (Number.isFinite(targetMonth)) month.value = targetMonth;
  await setMobileEntryRoute({
    dateKey,
    presentation: mobileEntryOpen.value ? mobileEntryPresentation.value : 'drawer',
    tab: mobileEntryTab.value,
    returnToDrawer: queryString(route.query.entryReturn) === 'drawer',
    replace: mobileEntryOpen.value
  });
};

// A tapped media preview goes straight to the day's media as a full page, not the summary drawer.
const openMobileDayMedia = async (dateKey: string) => {
  if (dateKey > today.value) return;
  if (mobileEntryOpen.value && dateKey !== mobileEntryDate.value) {
    const ready = await mobileEntryModal.value?.prepareForDateChange();
    if (ready === false) return;
  }
  await setMobileEntryRoute({ dateKey, presentation: 'page', tab: 'media', replace: mobileEntryOpen.value });
};

const openMobileExample = async () => {
  const example = journalExampleDayEntry.value;
  if (!example) return;
  if (mobileEntryOpen.value && await mobileEntryModal.value?.prepareForDateChange() === false) return;
  await setMobileEntryRoute({ dateKey: example.date, presentation: 'drawer', example: true, replace: mobileEntryOpen.value });
};

const writeMobileToday = async () => {
  if (mobileEntryOpen.value && await mobileEntryModal.value?.prepareForDateChange() === false) return;
  await setMobileEntryRoute({ dateKey: today.value, presentation: 'drawer', replace: mobileEntryOpen.value });
};

const openMobileSearchResult = async (result: JournalSearchResult) => {
  const tab: MobileJournalEntryTab = result.matchKind === 'journal' ? 'journal' : 'summary';
  await setMobileEntryRoute({ dateKey: result.date, presentation: 'page', tab });
};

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

watch(
  () => [useMobileShell.value, route.query.compose, route.query.modal, route.query.date, route.query.entry, route.query.panel] as const,
  async ([mobile, compose, modal, date, entry, panel]) => {
    if (entry || compose !== 'home' || modal !== 'journal' || typeof date !== 'string' || !date) return;
    if (mobile) {
      await setMobileEntryRoute({ dateKey: date, presentation: 'drawer', replace: true });
      return;
    }
    webInitialPanel.value = panel === 'journal' || panel === 'memories' ? panel : null;
    openDayFromSidebar(date);
    const query = { ...route.query };
    delete query.compose;
    delete query.modal;
    delete query.date;
    delete query.panel;
    await router.replace({ query });
  },
  { immediate: true }
);

watch(
  () => [mobileEntryOpen.value, mobileEntryDate.value] as const,
  async ([open, dateKey]) => {
    if (!open || !dateKey) return;
    selectedEntry.value = dateKey;
    if (mobileExampleRequested.value) return;
    const [targetYear, targetMonth] = dateKey.split('-').map(Number);
    if (Number.isFinite(targetYear)) year.value = targetYear;
    if (Number.isFinite(targetMonth)) month.value = targetMonth;
  },
  { immediate: true }
);

watch(mobileEntryOpen, (open, wasOpen) => {
  if (open || !wasOpen) return;
  clearJournalDetailsDraft();
  selectedEntry.value = null;
});

// Web only: the web list keeps the latest entries at the bottom; the mobile shell manages its own scroll.
// Watch for layout changes and scroll to bottom if mode is 'recent'
watch(journalLayout, async () => {
  if (mode.value === 'recent' && !useMobileShell.value) {
    await nextTick();
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
  }
});

// When data becomes ready (first load without cache), scroll for 'recent' mode
watch(dataReady, async (ready) => {
  if (ready && mode.value === 'recent' && !useMobileShell.value) {
    await nextTick();
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
  }
});

const handleModalClose = () => {
  modalOpen.value = false;
  webExampleOpen.value = false;
  webInitialPanel.value = null;
  clearJournalDetailsDraft();
};

// Web modal saves: a failure is never silent. The cache rolls back while the modal keeps the draft, so a persistent
// toast holds the failed patch with Retry (it survives closing the modal). Retry is dropped once any newer write for
// the same day ran (from any page) or the account changed, so an older draft never overwrites newer text. A refusal
// because the trial ended is answered by the app-wide archive offer instead.
const toast = useToast();

// Resolves true once the server confirmed the patch; the modal advances its baseline only then (T0056).
const saveModalPatch = async (dateKey: string, patch: Partial<DayEntry>): Promise<boolean> => {
  const toastId = `journal-save-failed-${dateKey}`;
  const write = upsertDay(dateKey, patch);
  const isLatest = latestWriteGuard(dateKey);
  try {
    await write;
    if (isLatest()) toast.remove(toastId);
    clearJournalDetailsDraft();
    void contextualReminderOffer.checkAfterMeaningfulAction('journal');
    return true;
  } catch (error) {
    if (billingMutationProblem(error)?.code === 'access_archived') return false;
    console.error('[journal] save_failed');
    if (!isLatest()) return false;
    toast.add({
      id: toastId,
      title: 'Journal entry not saved',
      description: 'Check your connection and try again.',
      color: 'error',
      duration: 0,
      actions: [{
        label: 'Retry',
        onClick: () => {
          if (isLatest()) void saveModalPatch(dateKey, patch);
        }
      }]
    });
    return false;
  }
};

const handleModalSave = async (patch: Partial<DayEntry>, dateKey: string): Promise<boolean> => {
  if (!dateKey || isSelectedEntryExample.value) return false;
  return await saveModalPatch(dateKey, patch);
};

const saveMobileEntry = async (patch: Partial<DayEntry>) => {
  if (!selectedEntry.value || isSelectedEntryExample.value) return;
  await upsertDay(selectedEntry.value, patch);
  clearJournalDetailsDraft();
  void contextualReminderOffer.checkAfterMeaningfulAction('journal');
};

const navigateMobileEntry = async (direction: -1 | 1) => {
  if (!selectedEntry.value) return;
  const target = addDaysKeyUTC(selectedEntry.value, direction);
  if (target > today.value) return;
  await setMobileEntryRoute({
    dateKey: target,
    presentation: mobileEntryPresentation.value,
    tab: mobileEntryTab.value,
    returnToDrawer: queryString(route.query.entryReturn) === 'drawer',
    replace: true
  });
};

const handleModalMediaCountChange = (payload: {
  count: number;
  firstThumbUrl: string | null;
  firstThumbKind: 'image' | 'video' | null;
  firstThumbDurationMs: number | null;
  firstThumbWidth: number | null;
  firstThumbHeight: number | null;
}) => {
  if (!selectedEntry.value || isSelectedEntryExample.value) {
    return;
  }

  const dateKey = selectedEntry.value;
  const { count, firstThumbUrl, firstThumbKind, firstThumbDurationMs, firstThumbWidth, firstThumbHeight } = payload;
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
          mediaThumbWidth: firstThumbWidth,
          mediaThumbHeight: firstThumbHeight,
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
            mediaThumbDurationMs: count > 0 ? firstThumbDurationMs : null,
            mediaThumbWidth: count > 0 ? firstThumbWidth : null,
            mediaThumbHeight: count > 0 ? firstThumbHeight : null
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

      <MobileJournalView
        v-if="useMobileShell"
        :ready="dataReady"
        :period-loading="periodLoading"
        :view="journalMobileView"
        :sort-order="journalSortOrder"
        :entry-open="mobileEntryOpen"
        :entry-presentation="mobileEntryPresentation"
        :period-label="mobilePeriodLabel"
        :can-move-forward="mobileCanMoveForward"
        :current-month="mobileCurrentMonth"
        :calendar-months="mobileCalendarMonths"
        :list-days="mobileListDays"
        :entries="mobileEntryRecord"
        :example-entry="journalExampleDayEntry"
        @open-example="openMobileExample"
        @create-entry="writeMobileToday"
        @dismiss-example="clearJournalExample"
        :status-series="enabledMonthStatusSeries"
        :tags="journalTags"
        :today="today"
        :week-starts-on="weekStartsOn"
        :search-open="mobileSearchOpen"
        @previous="moveMobilePeriod(-1)"
        @next="moveMobilePeriod(1)"
        @open="openMobileDay"
        @open-media="openMobileDayMedia"
        @go-to-day="openMobileDay"
        @open-search-result="openMobileSearchResult"
        @dismiss-entry="closeMobileEntry"
        @search="openMobileSearch"
        @close-search="closeMobileSearch"
        @update:view="setJournalMobileView"
        @update:sort-order="setJournalSortOrder"
      />

      <template v-else>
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
      <div v-else-if="periodLoading" class="px-4 py-8 sm:px-6 lg:px-8" role="status" aria-live="polite">
        <span class="sr-only">Loading {{ showMonths ? monthLabel(year, month) : year }}</span>
        <div class="mx-auto max-w-5xl space-y-5">
          <USkeleton class="app-skeleton mx-auto h-6 w-32" />
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-md" />
          <USkeleton class="app-skeleton app-skeleton-card h-64 w-full rounded-md" />
          <USkeleton class="app-skeleton app-skeleton-card h-48 w-full rounded-md" />
        </div>
      </div>
      <div v-else>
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
              <AppButton
                size="md"
                :disabled="!editDayInput"
                @click="submitEditDay"
              >
                Edit Day
              </AppButton>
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
                :get-day="getDisplayDay"
                :today="today"
                :example-date-key="journalExampleDayEntry?.date ?? null"
                @open-day="handleGridCardClick"
                @add-today-entry="openTodayEntry"
                @clear-example="clearJournalExample"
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
              <div class="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center -ml-4 pr-1 text-eyebrow uppercase text-muted">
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
                    <span class="text-eyebrow uppercase text-muted">{{ week.weekLabel }}</span>
                  </div>
                  <div class="grid grid-cols-7 gap-x-2">
                    <template v-for="(slot, slotIdx) in week.slots" :key="`${week.id}-${slotIdx}`">
                      <JournalCard
                        v-if="slot"
                        class="h-full"
                        layout="fill"
                        :show-weekday="false"
                        :date-key="slot"
                        :entry="getDisplayDay(slot)"
                        :is-today="slot === today"
                        :example="slot === journalExampleDayEntry?.date"
                        :example-guide-align="slotIdx >= 5 ? 'end' : 'center'"
                        @click="handleGridCardClick(slot)"
                        @add-today-entry="openTodayEntry"
                        @clear-example="clearJournalExample"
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
                :get-day="getDisplayDay"
                :today="today"
                :example-date-key="journalExampleDayEntry?.date ?? null"
                @open-day="handleGridCardClick"
                @add-today-entry="openTodayEntry"
                @clear-example="clearJournalExample"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Journal Entry Modal -->
      <LazyJournalModal
        v-model:is-open="modalOpen"
        :date-key="selectedEntry || today"
        :entry="modalEntry"
        :example="isSelectedEntryExample"
        :example-media="journalExample?.media ?? []"
        :initial-panel="webInitialPanel"
        :base-entry="modalBaseEntry"
        :save-entry="handleModalSave"
        @close="handleModalClose"
        @create-entry="openTodayEntry"
        @clear-example="clearJournalExample"
        @media-count-change="handleModalMediaCountChange"
      />
      </template>

      <LazyMobileJournalEntryModal
        v-if="useMobileShell"
        ref="mobileEntryModal"
        :open="mobileEntryOpen"
        :date-key="selectedEntry || today"
        :entry="modalEntry"
        :base-entry="modalBaseEntry"
        :example="isSelectedEntryExample"
        :loading="mobileEntryLoading"
        :example-media="journalExample?.media ?? []"
        @create-entry="writeMobileToday"
        @dismiss-example="clearJournalExample"
        :presentation="mobileEntryPresentation"
        :tab="mobileEntryTab"
        :save-entry="saveMobileEntry"
        @update:open="value => { if (!value) closeMobileEntry() }"
        @navigate="navigateMobileEntry"
        @request-page="requestMobileEntryPage"
        @request-drawer="requestMobileEntryDrawer"
        @request-tab="requestMobileEntryTab"
        @media-change="handleModalMediaCountChange"
      />

    </ClientOnly>
  </section>
</template>
