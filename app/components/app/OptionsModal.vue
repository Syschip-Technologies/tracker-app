<script setup lang="ts">
import JournalSwatchPicker from '~/components/journal/JournalSwatchPicker.vue';
import { useTodayKeyState } from '~/composables/useTodayState';
import { validateJournalStatusSeries } from '~/composables/useJournalStatusSettings';
import type { ViewMode, ThemePreference, BodyFont, TitleFont, WeekStartsOn, JournalCardStatusColoringMode, StoryCardAccentMode, StoryDescriptionDisplayMode } from '~~/lib/domain/userPreferences';
import { dateKeySchema } from '~~/lib/domain/appData';
import type { JournalStatusOption, JournalStatusSeries } from '~~/lib/domain/journal';
import {
  JOURNAL_PRESET_SWATCH_VALUES,
  JOURNAL_STATUS_MAX_OPTIONS,
  JOURNAL_STATUS_MAX_SERIES,
  JOURNAL_MOOD_SERIES_ID,
  cloneJournalStatusSeries,
  createDefaultJournalStatusSeries,
  getEnabledJournalStatusSeries,
} from '~~/lib/domain/journal';

const props = defineProps<{
  open: boolean;
  pageMode?: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
}>();

// Auth-related
const user = useSupabaseUser()
const { signOut, signingOut } = useSignOut()
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode()
const toast = useToast()
const appApi = useAppApi()
const native = useNativeCapabilities()

type TopSection = 'appearance' | 'views' | 'profile' | 'account';
type ViewSection = 'journal' | 'habits' | 'story';

const topSections = [
  { value: 'appearance', label: 'Appearance' },
  { value: 'profile', label: 'Profile' },
  { value: 'account', label: 'Account' }
] as const;

const viewSections = [
  { value: 'journal', label: 'Journal' },
  { value: 'habits', label: 'Habits' },
  { value: 'story', label: 'My Story' }
] as const;

const settingsSectionCookie = useCookie<string>('tracker-settings-last-section', {
  default: () => 'views:journal',
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 365
});
const initialSettingsSection = settingsSectionCookie.value;
const initialTopSection: TopSection = initialSettingsSection.startsWith('views:')
  ? 'views'
  : topSections.some((section) => section.value === initialSettingsSection)
    ? initialSettingsSection as TopSection
    : 'views';
const initialViewSection = initialSettingsSection.startsWith('views:')
  ? initialSettingsSection.slice('views:'.length)
  : 'journal';
const activeSection = ref<TopSection>(initialTopSection);
const activeViewSection = ref<ViewSection>(
  viewSections.some((section) => section.value === initialViewSection)
    ? initialViewSection as ViewSection
    : 'journal'
);
const settingsNav = ref<HTMLElement | null>(null);

const revealActiveSettingsSection = async () => {
  if (!import.meta.client || !props.open || !props.pageMode) return;
  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const selected = settingsNav.value?.querySelector<HTMLElement>('[aria-pressed="true"]');
  selected?.focus({ preventScroll: true });
  selected?.scrollIntoView({ block: 'nearest', inline: 'center' });
};

watch(
  [() => props.open, activeSection, activeViewSection],
  () => { void revealActiveSettingsSection(); },
  { immediate: true, flush: 'post' }
);

const {
  mode,
  setMode,
  theme,
  setTheme,
  habitsShowHistoryFooter,
  setHabitsShowHistoryFooter,
  habitsSectionCollapse,
  setHabitsSectionCollapse,
  habitsShowStreakPill,
  setHabitsShowStreakPill,
  habitsUsePartialFill,
  setHabitsUsePartialFill,
  homeHabitsShowStatusFilters,
  setHomeHabitsShowStatusFilters,
  weekStartsOn,
  setWeekStartsOn,
  storyBirthDate,
  setStoryBirthDate,
  storyShowStats,
  setStoryShowStats,
  storyLifeExpectancyYears,
  setStoryLifeExpectancyYears,
  storyDescriptionDisplayMode,
  setStoryDescriptionDisplayMode,
  storyCardAccentMode,
  setStoryCardAccentMode,
  bodyFont,
  setBodyFont,
  titleFont,
  setTitleFont,
  neutralPalette,
  displayName,
  setDisplayName,
  notificationsEnabled,
  setNotificationsEnabled,
  journalCardStatusColoringMode,
  setJournalCardStatusColoringMode,
  journalCardTintStatusSeriesId,
  setJournalCardTintStatusSeriesId,
  journalStatusSeries,
  setJournalStatusSeries,
  setNeutralPalette,
  refresh: refreshPreferences,
  persistNow
} = useUserPreferences();
const { removeMetadataReferences } = useJournalData();

const resetJournalMetadataOpen = ref(false);
const statusGroupError = ref<string | null>(null);
const expandedStatusGroupId = ref<string | null>(null);
const statusGroupDragIndex = ref<number | null>(null);
const statusOptionDrag = ref<{ seriesId: string; index: number } | null>(null);
const statusGroupRowRefs = ref<Record<string, HTMLElement | null>>({});
const statusGroupDraft = ref<JournalStatusSeries | null>(null);
const deletedStatusOptionIds = ref<Array<{ seriesId: string; optionId: string }>>([]);
const statusGroupSaving = ref(false);
const nativePushRegistering = ref(false);
const nativePushTesting = ref(false);
const nativePushStatus = ref<string | null>(null);
const nativePushAvailable = computed(() => import.meta.client && isCapacitorNativeRuntime());
const showDevelopmentOptions = import.meta.dev;
const hideHomeResurfacing = useState<boolean>('dev-hide-home-resurfacing', () => false);

type StatusDeleteTarget =
  | { kind: 'option'; seriesId: string; optionId: string; label: string; used: boolean }
  | { kind: 'group'; seriesId: string; label: string; optionIds: string[]; used: boolean };

const pendingStatusDelete = ref<StatusDeleteTarget | null>(null);

const colorMode = import.meta.client ? (useColorMode() as any) : ({ value: 'light' } as any);
const effectiveTheme = computed<'light' | 'dark'>(() => (
  theme.value === 'system'
    ? ((colorMode.value === 'dark') ? 'dark' : 'light')
    : theme.value
));

const bodyFontOptions = [
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Source Sans 3', value: 'source-sans-3' },
  { label: 'Figtree', value: 'figtree' },
  { label: 'Inter', value: 'inter' },
  { label: 'Geist', value: 'geist' }
];

const titleFontOptions = [
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Source Sans 3', value: 'source-sans-3' },
  { label: 'Figtree', value: 'figtree' },
  { label: 'Inter', value: 'inter' },
  { label: 'Geist', value: 'geist' }
];


// View-specific options moved to QuickViewOptions popover

const commitOption = (apply: () => void) => {
  apply();
  void persistNow();
};

// Bridge USelect v-model to our preference setters to avoid update glitches
const bodyFontModel = computed<BodyFont>({
  get: () => bodyFont.value as BodyFont,
  set: (val) => commitOption(() => setBodyFont(val))
});

const titleFontModel = computed<TitleFont>({
  get: () => titleFont.value as TitleFont,
  set: (val) => commitOption(() => setTitleFont(val))
});

const baseNeutralPaletteOptions = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Slate', value: 'slate' },
  { label: 'Gray', value: 'gray' },
  { label: 'Zinc', value: 'zinc' },
  { label: 'Stone', value: 'stone' }
];

const neutralPaletteOptions = computed(() => baseNeutralPaletteOptions.map((option) => ({
  ...option,
  disabled: effectiveTheme.value === 'light' && option.value === 'neutral'
})));

const neutralPaletteModel = computed({
  get: () => (
    effectiveTheme.value === 'light' && neutralPalette.value === 'neutral'
      ? 'slate'
      : neutralPalette.value
  ),
  set: (val) => {
    if (effectiveTheme.value === 'light' && val === 'neutral') return;
    commitOption(() => setNeutralPalette(val as any));
  }
});

const weekStartsOnModel = computed<WeekStartsOn>({
  get: () => weekStartsOn.value as WeekStartsOn,
  set: (value) => commitOption(() => setWeekStartsOn(value))
});

const journalCardStatusColoringOptions: Array<{ label: string; value: JournalCardStatusColoringMode }> = [
  { label: 'Dots', value: 'dots' },
  { label: 'Tint', value: 'tint' },
  { label: 'Dots + tint', value: 'both' },
  { label: 'None', value: 'none' }
];

const journalCardStatusColoringModel = computed<JournalCardStatusColoringMode>({
  get: () => journalCardStatusColoringMode.value as JournalCardStatusColoringMode,
  set: (value) => commitOption(() => setJournalCardStatusColoringMode(value))
});
const journalCardUsesTint = computed(() => (
  journalCardStatusColoringMode.value === 'tint'
  || journalCardStatusColoringMode.value === 'both'
));

const enabledJournalStatusSeries = computed(() => getEnabledJournalStatusSeries(journalStatusSeries.value));
const journalTintStatusOptions = computed(() => enabledJournalStatusSeries.value.map((series) => ({
  label: series.label,
  value: series.id
})));
const effectiveJournalTintStatusSeriesId = computed(() => {
  const selected = journalCardTintStatusSeriesId.value;
  if (selected && enabledJournalStatusSeries.value.some((series) => series.id === selected)) {
    return selected;
  }
  return enabledJournalStatusSeries.value[0]?.id ?? JOURNAL_MOOD_SERIES_ID;
});
const journalTintStatusSeriesModel = computed<string>({
  get: () => effectiveJournalTintStatusSeriesId.value,
  set: (value) => commitOption(() => setJournalCardTintStatusSeriesId(value))
});

const storyDescriptionDisplayOptions: Array<{ label: string; value: StoryDescriptionDisplayMode }> = [
  { label: 'Events + phases', value: 'both' },
  { label: 'Events only', value: 'events' },
  { label: 'Phases only', value: 'phases' },
  { label: 'Neither', value: 'neither' }
];

const storyDescriptionDisplayModel = computed<StoryDescriptionDisplayMode>({
  get: () => storyDescriptionDisplayMode.value as StoryDescriptionDisplayMode,
  set: (value) => commitOption(() => setStoryDescriptionDisplayMode(value))
});

const storyCardAccentOptions: Array<{ label: string; value: StoryCardAccentMode }> = [
  { label: 'Dots', value: 'dots' },
  { label: 'Tint', value: 'tint' },
  { label: 'None', value: 'none' }
];

const storyCardAccentModel = computed<StoryCardAccentMode>({
  get: () => storyCardAccentMode.value as StoryCardAccentMode,
  set: value => commitOption(() => setStoryCardAccentMode(value))
});

const makeJournalMetadataId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`.slice(0, 48);
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.round(Math.random() * 1000)}`.slice(0, 48);
};

const normalizeStatusGroupLabel = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();
const normalizeStatusOptionLabel = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();

const reorderList = <T,>(items: T[], fromIndex: number, toIndex: number): T[] => {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return items;
  next.splice(toIndex, 0, moved);
  return next;
};

const uniqueStatusGroupLabel = () => {
  const existing = new Set(journalStatusSeries.value.map((series) => normalizeStatusGroupLabel(series.label).toLocaleLowerCase()));
  let index = journalStatusSeries.value.length + 1;
  let candidate = `Status Group #${index}`;
  while (existing.has(candidate.toLocaleLowerCase())) {
    index += 1;
    candidate = `Status Group #${index}`;
  }
  return candidate;
};

const pickStatusOptionSwatch = (seed: number): JournalStatusOption['swatch'] =>
  JOURNAL_PRESET_SWATCH_VALUES[seed % JOURNAL_PRESET_SWATCH_VALUES.length] ?? 'blue';

const buildDefaultStatusOption = (
  label: string,
  swatch: JournalStatusOption['swatch'],
  sortOrder: number
): JournalStatusOption => ({
  id: makeJournalMetadataId('option'),
  label,
  swatch,
  sortOrder
});

const validateStatusSeries = validateJournalStatusSeries;

const normalizeStatusSeriesForCommit = (nextSeries: JournalStatusSeries[]) => nextSeries.map((series) => ({
  ...series,
  label: normalizeStatusGroupLabel(series.label),
  options: series.options.map((option, optionIndex) => ({
    ...option,
    label: normalizeStatusOptionLabel(option.label),
    sortOrder: optionIndex
  }))
}));

const commitJournalStatusSeries = (nextSeries: JournalStatusSeries[]) => {
  const normalized = normalizeStatusSeriesForCommit(nextSeries);
  const validationError = validateStatusSeries(normalized);
  if (validationError) {
    statusGroupError.value = validationError;
    return false;
  }
  setJournalStatusSeries(normalized);
  statusGroupError.value = null;
  void persistNow();
  return true;
};

const cleanupDeletedStatusOptions = async (items: Array<{ seriesId: string; optionId: string }>) => {
  if (items.length === 0) return true;
  try {
    await appApi.fetchApi('/api/journal/metadata-cleanup', {
      method: 'POST',
      body: { statusOptions: items, tagIds: [] }
    });
    return true;
  } catch {
    statusGroupError.value = 'Could not clean up existing entries for that status. Try again.';
    return false;
  }
};

const hasConfirmedStatusUsage = async (seriesId: string, optionId: string) => {
  try {
    const result = await appApi.fetchApi<{ usedDays: number }>('/api/journal/metadata-usage', {
      query: { kind: 'status', seriesId, optionId }
    });
    return Number(result.usedDays) > 0;
  } catch {
    return true;
  }
};

const hasConfirmedStatusGroupUsage = async (series: JournalStatusSeries) => {
  const usages = await Promise.all(series.options.map((option) => hasConfirmedStatusUsage(series.id, option.id)));
  return usages.some(Boolean);
};

const updateStatusGroup = (
  seriesId: string,
  transform: (series: JournalStatusSeries) => JournalStatusSeries
) => commitJournalStatusSeries(journalStatusSeries.value.map((series) => (
  series.id === seriesId ? transform(series) : series
)));

const resetStatusGroupDraft = () => {
  statusGroupDraft.value = null;
  deletedStatusOptionIds.value = [];
  statusOptionDrag.value = null;
  statusGroupSaving.value = false;
};

const beginStatusGroupDraft = (seriesId: string) => {
  const target = journalStatusSeries.value.find((series) => series.id === seriesId);
  if (!target) return;
  statusGroupDraft.value = cloneJournalStatusSeries([target])[0] ?? null;
  deletedStatusOptionIds.value = [];
  statusOptionDrag.value = null;
  statusGroupSaving.value = false;
  statusGroupError.value = null;
};

const setStatusGroupEditorOpen = (seriesId: string, open: boolean) => {
  expandedStatusGroupId.value = open ? seriesId : expandedStatusGroupId.value === seriesId ? null : expandedStatusGroupId.value;
  if (open) {
    beginStatusGroupDraft(seriesId);
    return;
  }
  if (statusGroupDraft.value?.id === seriesId) {
    resetStatusGroupDraft();
  }
};

const setStatusGroupRowRef = (seriesId: string, element: Element | { $el?: Element } | null) => {
  const resolved = element instanceof HTMLElement
    ? element
    : element && '$el' in element && element.$el instanceof HTMLElement
      ? element.$el
      : null;
  statusGroupRowRefs.value[seriesId] = resolved;
};

const commitStatusGroupEnabled = (seriesId: string, enabled: boolean) => {
  updateStatusGroup(seriesId, (series) => ({ ...series, enabled }));
};

const addStatusGroup = () => {
  if (journalStatusSeries.value.length >= JOURNAL_STATUS_MAX_SERIES) {
    statusGroupError.value = `You can have up to ${JOURNAL_STATUS_MAX_SERIES} status groups.`;
    return;
  }
  const label = uniqueStatusGroupLabel();

  const nextGroup: JournalStatusSeries = {
    id: makeJournalMetadataId('series'),
    label,
    source: 'custom',
    enabled: true,
    options: [
      buildDefaultStatusOption('Option 1', 'blue', 0),
      buildDefaultStatusOption('Option 2', 'amber', 1)
    ]
  };

  if (!commitJournalStatusSeries([...journalStatusSeries.value, nextGroup])) return;
  setStatusGroupEditorOpen(nextGroup.id, true);
};

const applyDeleteStatusGroup = async (seriesId: string, cleanupExistingEntries = false) => {
  const target = journalStatusSeries.value.find((series) => series.id === seriesId);
  if (!target) return;
  if (cleanupExistingEntries) {
    const cleanupItems = target.options.map((option) => ({ seriesId: target.id, optionId: option.id }));
    if (!await cleanupDeletedStatusOptions(cleanupItems)) return;
  }
  if (commitJournalStatusSeries(journalStatusSeries.value.filter((series) => series.id !== seriesId)) && expandedStatusGroupId.value === seriesId) {
    expandedStatusGroupId.value = null;
    resetStatusGroupDraft();
  }
};

const deleteStatusGroup = async (seriesId: string) => {
  const target = journalStatusSeries.value.find((series) => series.id === seriesId);
  if (!target) return;
  pendingStatusDelete.value = {
    kind: 'group',
    seriesId,
    label: target.label,
    optionIds: target.options.map((option) => option.id),
    used: await hasConfirmedStatusGroupUsage(target)
  };
};

const applyDeleteStatusOption = async (seriesId: string, optionId: string, cleanupExistingEntries = false) => {
  if (cleanupExistingEntries && !await cleanupDeletedStatusOptions([{ seriesId, optionId }])) return;
  updateStatusGroup(seriesId, (series) => ({
    ...series,
    options: series.options.filter((option) => option.id !== optionId)
  }));
};

const applyDeleteDraftStatusOption = (seriesId: string, optionId: string) => {
  const draft = statusGroupDraft.value;
  if (!draft || draft.id !== seriesId) return;
  draft.options = draft.options.filter((option) => option.id !== optionId);
  statusGroupError.value = null;
  const persisted = journalStatusSeries.value
    .find((series) => series.id === seriesId)
    ?.options.some((option) => option.id === optionId);
  if (persisted && !deletedStatusOptionIds.value.some((item) => item.seriesId === seriesId && item.optionId === optionId)) {
    deletedStatusOptionIds.value = [...deletedStatusOptionIds.value, { seriesId, optionId }];
  }
};

const deleteDraftStatusOption = async (seriesId: string, optionId: string) => {
  const draft = statusGroupDraft.value;
  if (!draft || draft.id !== seriesId) return;
  if (draft.options.length <= 2) {
    statusGroupError.value = `${draft.label} needs at least two options.`;
    return;
  }
  const option = draft.options.find((item) => item.id === optionId);
  if (!option) return;
  const persisted = journalStatusSeries.value
    .find((series) => series.id === seriesId)
    ?.options.some((item) => item.id === optionId) ?? false;
  if (persisted) {
    pendingStatusDelete.value = {
      kind: 'option',
      seriesId,
      optionId,
      label: option.label,
      used: await hasConfirmedStatusUsage(seriesId, optionId)
    };
    return;
  }
  applyDeleteDraftStatusOption(seriesId, optionId);
};

const confirmDeleteStatusTarget = async () => {
  const target = pendingStatusDelete.value;
  if (!target) return;
  pendingStatusDelete.value = null;
  if (target.kind === 'group') {
    await applyDeleteStatusGroup(target.seriesId, target.used);
    return;
  }
  if (statusGroupDraft.value?.id === target.seriesId) {
    applyDeleteDraftStatusOption(target.seriesId, target.optionId);
    return;
  }
  await applyDeleteStatusOption(target.seriesId, target.optionId, target.used);
};

const startStatusGroupDrag = (index: number, event: DragEvent) => {
  statusGroupDragIndex.value = index;
  event.dataTransfer?.setData('text/plain', `status-group:${index}`);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
  }
};

const dropStatusGroup = (toIndex: number) => {
  const fromIndex = statusGroupDragIndex.value;
  statusGroupDragIndex.value = null;
  if (fromIndex === null) return;
  commitJournalStatusSeries(reorderList(journalStatusSeries.value, fromIndex, toIndex));
};

const startStatusOptionDrag = (seriesId: string, index: number, event: DragEvent) => {
  statusOptionDrag.value = { seriesId, index };
  event.dataTransfer?.setData('text/plain', `status-option:${seriesId}:${index}`);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
  }
};

const dropStatusOption = (seriesId: string, toIndex: number) => {
  const drag = statusOptionDrag.value;
  statusOptionDrag.value = null;
  const draft = statusGroupDraft.value;
  if (!drag || drag.seriesId !== seriesId || !draft || draft.id !== seriesId) return;
  draft.options = reorderList(draft.options, drag.index, toIndex)
    .map((option, index) => ({ ...option, sortOrder: index }));
};

const addDraftStatusOption = () => {
  const draft = statusGroupDraft.value;
  if (!draft) return;
  if (draft.options.length >= JOURNAL_STATUS_MAX_OPTIONS) return;
  const nextIndex = draft.options.length;
  const existingLabels = new Set(draft.options.map((option) => option.label.toLocaleLowerCase()));
  let optionIndex = nextIndex + 1;
  let label = `Option ${optionIndex}`;
  while (existingLabels.has(label.toLocaleLowerCase())) {
    optionIndex += 1;
    label = `Option ${optionIndex}`;
  }
  draft.options = [
    ...draft.options,
    buildDefaultStatusOption(label, pickStatusOptionSwatch(nextIndex), nextIndex)
  ];
  statusGroupError.value = null;
};

const saveStatusGroupDraft = async () => {
  const draft = statusGroupDraft.value;
  if (!draft) return;
  statusGroupSaving.value = true;
  statusGroupError.value = null;
  try {
    const normalizedDraft: JournalStatusSeries = {
      ...draft,
      label: normalizeStatusGroupLabel(draft.label),
      options: draft.options.map((option, index) => ({
        ...option,
        label: normalizeStatusOptionLabel(option.label),
        sortOrder: index
      }))
    };
    const nextSeries = journalStatusSeries.value.map((series) => (
      series.id === normalizedDraft.id ? normalizedDraft : series
    ));
    const validationError = validateStatusSeries(normalizeStatusSeriesForCommit(nextSeries));
    if (validationError) {
      statusGroupError.value = validationError;
      return;
    }
    if (!await cleanupDeletedStatusOptions(deletedStatusOptionIds.value)) return;
    const committed = commitJournalStatusSeries(nextSeries);
    if (!committed) return;
    setStatusGroupEditorOpen(normalizedDraft.id, false);
  } finally {
    statusGroupSaving.value = false;
  }
};

const resetJournalMetadataDefaults = async () => {
  const defaultSeries = createDefaultJournalStatusSeries();
  const preservedOptionKeys = new Set(
    defaultSeries.flatMap((series) => series.options.map((option) => `${series.id}::${option.id}`))
  );
  const orphanStatusOptions = journalStatusSeries.value.flatMap((series) => series.options
    .filter((option) => !preservedOptionKeys.has(`${series.id}::${option.id}`))
    .map((option) => ({ seriesId: series.id, optionId: option.id })));

  statusGroupError.value = null;
  if (!await cleanupDeletedStatusOptions(orphanStatusOptions)) return;

  setJournalStatusSeries(defaultSeries);
  removeMetadataReferences({ statusOptions: orphanStatusOptions });
  await persistNow();
  resetJournalMetadataOpen.value = false;
  expandedStatusGroupId.value = null;
  resetStatusGroupDraft();
};

const commitTheme = (value: ThemePreference) => commitOption(() => setTheme(value));
const commitMode = (value: ViewMode) => commitOption(() => setMode(value));
const commitHabitsUsePartialFill = (value: boolean) => commitOption(() => setHabitsUsePartialFill(value));
const commitHabitsShowStreakPill = (value: boolean) => commitOption(() => setHabitsShowStreakPill(value));
const commitHabitsShowHistoryFooter = (value: boolean) => commitOption(() => setHabitsShowHistoryFooter(value));
const commitHabitsSectionCollapse = (value: boolean) => commitOption(() => setHabitsSectionCollapse(value));
const commitHomeHabitsShowStatusFilters = (value: boolean) => commitOption(() => setHomeHabitsShowStatusFilters(value));
const commitStoryShowStats = (value: boolean | undefined) => commitOption(() => setStoryShowStats(value === true));
const commitStoryLifeExpectancyYears = (value: number | string) => {
  const parsed = typeof value === 'number' ? value : Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return;
  commitOption(() => setStoryLifeExpectancyYears(parsed));
};
const loginDefaultDisplayName = computed(() => {
  return resolveAccountDisplayName(user.value);
});
const currentDisplayName = computed(() => displayName.value ?? loginDefaultDisplayName.value);
const displayNameDraft = ref('');
const displayNameSaveState = ref<'idle' | 'saving' | 'saved'>('idle');
let displayNameSavedTimer: ReturnType<typeof setTimeout> | null = null;
const normalizedDisplayNameDraft = computed(() => displayNameDraft.value.replace(/\s+/g, ' ').trim());
const displayNameHasChanges = computed(() => normalizedDisplayNameDraft.value !== currentDisplayName.value.trim());
const displayNameCanSave = computed(() => (
  displayNameHasChanges.value
  && normalizedDisplayNameDraft.value.length > 0
  && displayNameSaveState.value !== 'saving'
));
const displayNameSaveButtonLabel = computed(() => displayNameSaveState.value === 'saved' ? 'Saved' : 'Save');
const displayNameSaveButtonIcon = computed(() => displayNameSaveState.value === 'saved' ? 'i-lucide-check' : undefined);

const resetDisplayNameDraft = () => {
  displayNameDraft.value = currentDisplayName.value;
  displayNameSaveState.value = 'idle';
};

const saveDisplayName = async () => {
  if (!displayNameCanSave.value) return;
  const savedName = normalizedDisplayNameDraft.value;
  if (displayNameSavedTimer) {
    clearTimeout(displayNameSavedTimer);
    displayNameSavedTimer = null;
  }
  displayNameSaveState.value = 'saving';
  setDisplayName(savedName);
  await persistNow({ displayName: savedName });
  displayNameDraft.value = savedName;
  displayNameSaveState.value = 'saved';
  displayNameSavedTimer = setTimeout(() => {
    displayNameSaveState.value = 'idle';
    displayNameSavedTimer = null;
  }, 1600);
};

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) void refreshPreferences();
  }
);

watch(
  () => [props.open, activeSection.value, currentDisplayName.value] as const,
  ([isOpen, section]) => {
    if (!isOpen) return;
    if (displayNameSaveState.value !== 'idle') return;
    if (section === 'profile' || !displayNameHasChanges.value) {
      resetDisplayNameDraft();
    }
  },
  { immediate: true }
);

const openTopSection = (section: TopSection) => {
  activeSection.value = section;
  settingsSectionCookie.value = section;
};

const openViewSection = (section: ViewSection) => {
  activeSection.value = 'views';
  activeViewSection.value = section;
  settingsSectionCookie.value = `views:${section}`;
};

const todayDateKey = useTodayKeyState();
const isEditingStoryDob = ref(false);
const isConfirmingStoryDob = ref(false);
const storyDobDraft = ref<string>('');
const storyDobError = ref<string | null>(null);
const storyDobTouched = ref(false);
const storyLifeExpectancyDraft = ref<number>(80);

watch(storyLifeExpectancyYears, (value) => {
  storyLifeExpectancyDraft.value = value ?? 80;
}, { immediate: true });

watch(storyBirthDate, (value) => {
  if (!isEditingStoryDob.value) {
    storyDobDraft.value = value ?? '';
  }
}, { immediate: true });

const openStoryDobEditor = () => {
  isEditingStoryDob.value = true;
  isConfirmingStoryDob.value = false;
  storyDobTouched.value = false;
  storyDobError.value = null;
  storyDobDraft.value = storyBirthDate.value ?? '';
};

const cancelStoryDobEditor = () => {
  isEditingStoryDob.value = false;
  isConfirmingStoryDob.value = false;
  storyDobTouched.value = false;
  storyDobError.value = null;
  storyDobDraft.value = storyBirthDate.value ?? '';
};

const storyDobInvalid = computed(() => {
  if (!storyDobTouched.value) return false;
  const parsed = dateKeySchema.safeParse(storyDobDraft.value);
  if (!parsed.success) return true;
  return storyDobDraft.value > todayDateKey.value;
});

const validateStoryDobDraft = () => {
  storyDobTouched.value = true;
  storyDobError.value = null;

  const parsed = dateKeySchema.safeParse(storyDobDraft.value);
  if (!parsed.success) {
    storyDobError.value = 'Enter a valid date';
    return { ok: false as const };
  }
  if (storyDobDraft.value > todayDateKey.value) {
    storyDobError.value = 'Birth date cannot be in the future';
    return { ok: false as const };
  }

  return { ok: true as const };
};

const startConfirmStoryDobEditor = () => {
  const validation = validateStoryDobDraft();
  if (!validation.ok) return;

  if (storyDobDraft.value === (storyBirthDate.value ?? '')) {
    isEditingStoryDob.value = false;
    isConfirmingStoryDob.value = false;
    return;
  }

  isConfirmingStoryDob.value = true;
};

const confirmStoryDobEditor = () => {
  const validation = validateStoryDobDraft();
  if (!validation.ok) return;

  commitOption(() => setStoryBirthDate(storyDobDraft.value));
  isEditingStoryDob.value = false;
  isConfirmingStoryDob.value = false;
};

const backStoryDobEditor = () => {
  isConfirmingStoryDob.value = false;
};


const handleClose = (skipPersist = false) => {
  if (!skipPersist) {
    void persistNow();
  }
  emit('update:open', false);
  emit('close');
};

const open = computed({
  get: () => props.open,
  set: (value) => {
    emit('update:open', value);
  }
});

const handleSignOut = async () => {
  await persistNow();
  handleClose(true); // Close modal before signing out
  if (isDemoMode.value) {
    await exitDemo();
  } else {
    await signOut();
  }
};

const enableNativePushNotifications = async () => {
  if (!nativePushAvailable.value || nativePushRegistering.value) return;

  nativePushRegistering.value = true;
  nativePushStatus.value = null;
  try {
    const result = await native.requestAndRegisterPushDevice();
    if (result.ok) {
      setNotificationsEnabled(true);
      await persistNow();
      nativePushStatus.value = 'Notifications are enabled for this device.';
      toast.add({
        title: 'Notifications enabled',
        description: 'This device is registered for push notification tests.',
        color: 'success',
        icon: 'i-lucide-bell'
      });
      return;
    }

    const message = result.reason === 'permission-denied'
      ? 'Notification permission was not granted.'
      : result.message || 'Could not register this device for notifications.';
    nativePushStatus.value = message;
    toast.add({
      title: 'Notifications not enabled',
      description: message,
      color: 'warning',
      icon: 'i-lucide-bell-off'
    });
  } catch (error) {
    const message = String((error as any)?.message || error || 'Could not enable notifications.');
    nativePushStatus.value = message;
    toast.add({
      title: 'Notifications not enabled',
      description: message,
      color: 'error',
      icon: 'i-lucide-circle-alert'
    });
  } finally {
    nativePushRegistering.value = false;
  }
};

const sendNativePushTest = async () => {
  if (!nativePushAvailable.value || nativePushTesting.value) return;

  nativePushTesting.value = true;
  nativePushStatus.value = null;
  try {
    const result = await appApi.fetchApi<{
      ok: boolean;
      attempted: number;
      sent: number;
      disabled?: boolean;
    }>('/api/native/push-test', {
      method: 'POST',
      body: {
        title: 'All My Days test',
        body: 'Push notifications are connected.'
      }
    });

    if (result.ok) {
      nativePushStatus.value = `Sent ${result.sent} of ${result.attempted} test notification${result.attempted === 1 ? '' : 's'}.`;
      toast.add({
        title: 'Test notification sent',
        description: 'Check this device notification shade if it was in the background.',
        color: 'success',
        icon: 'i-lucide-send'
      });
      return;
    }

    const message = result.disabled
      ? 'FCM server credentials are not configured for this environment.'
      : 'No test notification was accepted by FCM.';
    nativePushStatus.value = message;
    toast.add({
      title: 'Test notification not sent',
      description: message,
      color: 'warning',
      icon: 'i-lucide-circle-alert'
    });
  } catch (error) {
    const statusMessage = (error as any)?.statusMessage || (error as any)?.data?.statusMessage;
    const message = String(statusMessage || (error as any)?.message || error || 'Could not send a test notification.');
    nativePushStatus.value = message;
    toast.add({
      title: 'Test notification failed',
      description: message,
      color: 'error',
      icon: 'i-lucide-circle-alert'
    });
  } finally {
    nativePushTesting.value = false;
  }
};
</script>

<template>
  <UModal
    v-model:open="open"
    title="Settings"
    description="Update your All My Days preferences."
    :overlay="!props.pageMode"
    :transition="!props.pageMode"
    :modal="!props.pageMode"
    :dismissible="!props.pageMode"
    :ui="{
      header: 'sr-only',
      content: props.pageMode
        ? 'options-page-modal ring-0 shadow-none'
        : 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-3xl h-[70dvh] max-h-[90dvh] rounded-lg border-0 ring-0 shadow-none overflow-hidden'
    }"
  >
    <template #content>
      <UCard
        :class="{ 'options-page-panel': props.pageMode }"
        :ui="{ root: 'flex flex-col w-full h-full min-h-0 border-0 ring-0 shadow-none', header: 'p-3', body: 'flex-1 min-h-0 p-0' }"
      >
        <template #header>
          <div class="flex items-center justify-between px-2 py-2">
            <h2 class="text-xl font-semibold">Settings</h2>
            <UButton
              v-if="!props.pageMode"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              size="sm"
              @click="() => handleClose()"
            />
          </div>
        </template>

        <div class="flex h-full min-h-0" :class="{ 'options-page-layout': props.pageMode }">
          <nav ref="settingsNav" class="flex pr-8 h-full w-max shrink-0 flex-col overflow-y-auto border-r border-default min-h-0" :class="{ 'options-page-nav': props.pageMode }">
            <div class="space-y-1">
              <button
                v-for="section in topSections"
                :key="section.value"
                type="button"
                :aria-pressed="activeSection === section.value"
                :class="[
                  'block w-fit rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-widest text-muted text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35',
                  activeSection === section.value
                    ? 'bg-muted text-default'
                    : 'text-muted hover:bg-muted/60'
                ]"
                @click="openTopSection(section.value)"
              >
                {{ section.label }}
              </button>
            </div>

            <div class="pt-3">
              <div class="px-3 pb-2 text-xs font-semibold uppercase tracking-widest text-muted">
                Views
              </div>
              <div class="ml-4 mt-1 space-y-1 border-l border-default/70 pl-2">
                <button
                  v-for="view in viewSections"
                  :key="view.value"
                  type="button"
                  :aria-pressed="activeSection === 'views' && activeViewSection === view.value"
                  :class="[
                    'block w-fit rounded-md px-3 py-2 text-left text-xs font-semibold uppercase tracking-widest text-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35',
                    activeSection === 'views' && activeViewSection === view.value
                      ? 'bg-muted text-default font-medium'
                      : 'text-muted hover:bg-muted/50 hover:text-default'
                  ]"
                  @click="openViewSection(view.value)"
                >
                  {{ view.label }}
                </button>
              </div>
            </div>
          </nav>

          <div class="flex-1 h-full overflow-y-auto pl-8 pr-2 pt-2 min-h-0" :class="{ 'options-page-content': props.pageMode }">
            <div v-if="activeSection === 'appearance'">
              <div class="space-y-6">
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">Theme</label>
                  <URadioGroup
                    :model-value="theme"
                    orientation="horizontal"
                    :items="[
                      { label: 'System', value: 'system' },
                      { label: 'Light', value: 'light' },
                      { label: 'Dark', value: 'dark' }
                    ]"
                    :ui="{ wrapper: 'flex gap-4' }"
                    @update:model-value="(val) => commitTheme(val as ThemePreference)"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-start gap-2 sm:gap-4">
                  <label class="pt-2 text-sm font-medium">Base palette</label>
                  <USelect
                    v-model="neutralPaletteModel"
                    :items="neutralPaletteOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">Body font</label>
                  <USelect
                    v-model="bodyFontModel"
                    :items="bodyFontOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">Title font</label>
                  <USelect
                    v-model="titleFontModel"
                    :items="titleFontOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>

                <div
                  v-if="showDevelopmentOptions"
                  class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4 border-t border-default pt-5"
                >
                  <div>
                    <label class="text-sm font-medium">Hide resurfacing</label>
                    <p class="mt-0.5 text-xs text-muted">Development only</p>
                  </div>
                  <USwitch
                    v-model="hideHomeResurfacing"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                  />
                </div>
              </div>
            </div>

            <div v-else-if="activeSection === 'views'">
              <div v-if="activeViewSection === 'journal'" class="space-y-6">
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">Default scroll</label>
                  <URadioGroup
                    :model-value="mode"
                    orientation="horizontal"
                    :items="[
                      { label: 'Most recent', value: 'recent' },
                      { label: 'No scroll', value: 'none' }
                    ]"
                    :ui="{ wrapper: 'flex gap-4' }"
                    @update:model-value="(val) => commitMode(val as ViewMode)"
                  />
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">Week starts on</label>
                  <URadioGroup
                    v-model="weekStartsOnModel"
                    orientation="horizontal"
                    :items="[
                      { label: 'Monday', value: 1 },
                      { label: 'Sunday', value: 0 }
                    ]"
                    :ui="{ wrapper: 'flex gap-4' }"
                  />
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Status coloring</label>
                    <UTooltip text="Choose whether journal cards show status dots, a status-based card tint, both, or neither." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USelect
                    v-model="journalCardStatusColoringModel"
                    :items="journalCardStatusColoringOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>
                <div v-if="journalCardUsesTint" class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Tint source</label>
                    <UTooltip text="This status determines the tint color for the Today journal card and for tinted cards in Journal." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USelect
                    v-if="journalTintStatusOptions.length > 0"
                    v-model="journalTintStatusSeriesModel"
                    :items="journalTintStatusOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                  <span v-else class="text-sm text-muted">Enable a journal status to use card tinting.</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-start gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5 pt-2">
                    <label class="text-sm font-medium">Status groups</label>
                    <UTooltip text="Enable, reorder, and edit the status groups used by Journal and Home." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <div class="space-y-3">
                    <div class="space-y-2">
                      <div
                        v-for="(series, seriesIndex) in journalStatusSeries"
                        :key="series.id"
                        class="overflow-hidden rounded-md border border-default/60 bg-default/45"
                        @dragover.prevent
                        @drop.prevent="dropStatusGroup(seriesIndex)"
                      >
                        <div
                          :ref="(element) => setStatusGroupRowRef(series.id, element)"
                          class="flex min-h-12 items-center gap-2 px-2.5 py-2"
                        >
                          <button
                            type="button"
                            draggable="true"
                            class="inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted transition-colors hover:bg-muted/25 hover:text-default"
                            aria-label="Drag to reorder status group"
                            @dragstart="startStatusGroupDrag(seriesIndex, $event)"
                            @dragend="statusGroupDragIndex = null"
                          >
                            <UIcon name="i-lucide-grip-vertical" class="size-4" />
                          </button>
                          <USwitch
                            :model-value="series.enabled"
                            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                            @update:model-value="(value) => commitStatusGroupEnabled(series.id, Boolean(value))"
                          />
                          <button
                            type="button"
                            class="min-w-0 flex-1 pl-2 text-left"
                          >
                            <span class="block truncate text-sm font-medium text-default">{{ series.label }}</span>
                          </button>
                          <UButton
                            color="error"
                            variant="soft"
                            size="sm"
                            @click="deleteStatusGroup(series.id)"
                          >
                            Delete
                          </UButton>
                          <UPopover
                            :open="expandedStatusGroupId === series.id"
                            :reference="statusGroupRowRefs[series.id] ?? undefined"
                            :content="{
                              side: 'bottom',
                              align: 'end',
                              sideOffset: 6,
                              collisionPadding: 12,
                              onOpenAutoFocus: (event: Event) => event.preventDefault()
                            }"
                            @update:open="setStatusGroupEditorOpen(series.id, $event)"
                          >
                            <UButton
                              color="primary"
                              variant="soft"
                              size="sm"
                              :aria-label="expandedStatusGroupId === series.id ? 'Close status group editor' : 'Open status group editor'"
                            >
                              Edit
                            </UButton>

                            <template #content>
                              <div class="w-[min(28rem,calc(100vw-2rem))] space-y-3 rounded-md bg-default p-3 shadow-lg ring ring-default">
                                <div class="flex justify-center">
                                  <UInput
                                    v-if="statusGroupDraft?.id === series.id"
                                    v-model="statusGroupDraft.label"
                                    placeholder="Status group"
                                    class="w-[14rem] max-w-full"
                                    :ui="{ base: 'h-9 text-center font-medium', trailing: 'hidden' }"
                                  />
                                </div>
                                <div class="border-t border-dotted border-default/70" />

                                <div
                                  v-if="statusGroupDraft?.id === series.id"
                                  class="max-h-80 space-y-2 overflow-y-auto overscroll-contain"
                                >
                                  <div
                                    v-for="(option, optionIndex) in statusGroupDraft.options"
                                    :key="option.id"
                                    class="flex items-center gap-2 rounded-md border border-default/70 bg-[color:var(--home-panel-elevated-bg)] px-2 py-2"
                                    @dragover.prevent
                                    @drop.prevent="dropStatusOption(series.id, optionIndex)"
                                  >
                                    <JournalSwatchPicker
                                      v-model="option.swatch"
                                    />
                                    <UInput
                                      v-model="option.label"
                                      placeholder="Option name"
                                      class="min-w-0 flex-1"
                                      :ui="{ base: 'h-9' }"
                                    />
                                    <UButton
                                      color="error"
                                      variant="ghost"
                                      size="xs"
                                      icon="i-lucide-x"
                                      aria-label="Delete option"
                                      :disabled="statusGroupDraft.options.length <= 2"
                                      @click="deleteDraftStatusOption(series.id, option.id)"
                                    />
                                    <button
                                      type="button"
                                      draggable="true"
                                      class="inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted transition-colors hover:bg-muted/25 hover:text-default"
                                      aria-label="Drag to reorder option"
                                      @dragstart="startStatusOptionDrag(series.id, optionIndex, $event)"
                                      @dragend="statusOptionDrag = null"
                                    >
                                      <UIcon name="i-lucide-grip-vertical" class="size-4" />
                                    </button>
                                  </div>
                                </div>
                                <UAlert v-if="statusGroupError" color="error" variant="soft" :title="statusGroupError" />

                                <div class="flex min-w-full items-center justify-between gap-2 border-t border-[color:var(--ui-border)] pt-2">
                                  <UTooltip
                                    text="Only 10 options allowed per status group"
                                    :disabled="(statusGroupDraft?.id === series.id ? statusGroupDraft.options.length : 0) < JOURNAL_STATUS_MAX_OPTIONS"
                                    :content="{ side: 'top' }"
                                  >
                                    <span class="inline-flex">
                                      <UButton
                                        color="primary"
                                        variant="subtle"
                                        size="sm"
                                        class="text-sm"
                                        :disabled="(statusGroupDraft?.id === series.id ? statusGroupDraft.options.length : 0) >= JOURNAL_STATUS_MAX_OPTIONS"
                                        @click="addDraftStatusOption"
                                      >
                                        Add option
                                      </UButton>
                                    </span>
                                  </UTooltip>
                                  <div class="flex items-center gap-1.5">
                                    <UButton color="neutral" variant="ghost" size="sm" class="text-sm" @click="setStatusGroupEditorOpen(series.id, false)">
                                      Cancel
                                    </UButton>
                                    <UButton
                                      color="primary"
                                      variant="solid"
                                      size="sm"
                                      class="text-sm"
                                      :loading="statusGroupSaving"
                                      @click="saveStatusGroupDraft"
                                    >
                                      Save
                                    </UButton>
                                  </div>
                                </div>
                              </div>
                            </template>
                          </UPopover>
                        </div>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <UButton color="neutral" variant="outline" size="md" @click="resetJournalMetadataOpen = true">
                        Reset to defaults
                      </UButton>
                      <UButton color="primary" variant="soft" size="md" :disabled="journalStatusSeries.length >= JOURNAL_STATUS_MAX_SERIES" @click="addStatusGroup">
                        Add status group
                      </UButton>
                    </div>
                    <UAlert v-if="statusGroupError && !expandedStatusGroupId" color="error" variant="soft" :title="statusGroupError" />
                  </div>
                </div>
              </div>

              <div v-else-if="activeViewSection === 'habits'" class="space-y-6">
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Home status filters</label>
                    <UTooltip text="Show Due, Active, Done, and Behind filters above habits on Today" :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="homeHabitsShowStatusFilters"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitHomeHabitsShowStatusFilters"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Partial fill</label>
                    <UTooltip text="Use proportional fill in cadence/day tiles. Turn off for simpler full-fill states." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="habitsUsePartialFill"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitHabitsUsePartialFill"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Streak pill</label>
                    <UTooltip text="Show continuous streaks for habits." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="habitsShowStreakPill"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitHabitsShowStreakPill"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Card footer</label>
                    <UTooltip text="Show the history footer at the bottom of each habit card" :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="habitsShowHistoryFooter"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitHabitsShowHistoryFooter"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Divide into sections</label>
                    <UTooltip text="Split habits into sections based on their completion status." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="habitsSectionCollapse"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitHabitsSectionCollapse"
                  />
                </div>
              </div>

              <div v-else-if="activeViewSection === 'story'" class="space-y-6">
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Card accents</label>
                    <UTooltip text="Show category color as a dot, a soft card tint, or not at all." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USelect
                    v-model="storyCardAccentModel"
                    :items="storyCardAccentOptions"
                    class="max-w-xs"
                    :ui="{ base: 'h-10 min-h-10 rounded-md border border-default/70 bg-[color:var(--habit-modal-flat-bg)] shadow-none focus:ring-0 focus-visible:ring-2 focus-visible:ring-primary/30' }"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Life progress bar</label>
                    <UTooltip text="Show the progress bar under Life So Far. Phase and memory counts stay visible." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="storyShowStats"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="(value) => commitStoryShowStats(value)"
                  />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Descriptions</label>
                    <UTooltip text="Choose which My Story cards show description snippets" :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USelect
                    v-model="storyDescriptionDisplayModel"
                    :items="storyDescriptionDisplayOptions"
                    class="max-w-xs"
                    :ui="{ base: 'h-10 min-h-10 rounded-md border border-default/70 bg-[color:var(--habit-modal-flat-bg)] shadow-none focus:ring-0 focus-visible:ring-2 focus-visible:ring-primary/30' }"
                  />
                </div>

              </div>
            </div>

            <div v-else-if="activeSection === 'profile'" class="max-w-5xl">
              <div class="space-y-6">
                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-start gap-2 sm:gap-4">
                  <label class="pt-2 text-sm font-medium">Display name</label>
                  <div class="flex max-w-xl flex-col gap-2">
                    <UInput
                      v-model="displayNameDraft"
                      placeholder="Display name"
                      maxlength="80"
                      @keydown.enter.prevent="saveDisplayName"
                    />
                    <div class="flex items-center justify-end gap-2">
                      <AppButton
                        tone="secondary"
                        size="sm"
                        :disabled="!displayNameHasChanges || displayNameSaveState === 'saving'"
                        @click="resetDisplayNameDraft"
                      >
                        Reset
                      </AppButton>
                      <AppButton
                        size="sm"
                        class="min-w-20 justify-center"
                        :loading="displayNameSaveState === 'saving'"
                        :icon="displayNameSaveButtonIcon"
                        :disabled="!displayNameCanSave"
                        @click="saveDisplayName"
                      >
                        {{ displayNameSaveButtonLabel }}
                      </AppButton>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] gap-2 sm:gap-4">
                  <div class="space-y-1">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Birth date</label>
                    </div>
                    <div class="text-xs text-muted">
                      Current: {{ storyBirthDate || 'Not set' }}
                    </div>
                  </div>

                  <div class="flex flex-col gap-2">
                    <div v-if="!isEditingStoryDob" class="flex items-center justify-start">
                      <UButton size="sm" variant="soft" color="neutral" @click="openStoryDobEditor">
                        Change
                      </UButton>
                    </div>

                    <div v-else class="space-y-2">
                      <UInput
                        v-model="storyDobDraft"
                        type="date"
                        :ui="storyDobInvalid ? { base: 'ring-2 ring-error' } : undefined"
                      />
                      <div v-if="storyDobError" class="text-xs text-error">
                        {{ storyDobError }}
                      </div>

                      <div v-if="isConfirmingStoryDob" class="space-y-2">
                        <div class="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted">
                          This will re-anchor the life-weeks grid. Existing story data is not deleted.
                        </div>
                        <div class="flex items-center gap-2">
                          <AppButton size="sm" @click="confirmStoryDobEditor">
                            Confirm change
                          </AppButton>
                          <AppButton tone="secondary" size="sm" @click="backStoryDobEditor">
                            Back
                          </AppButton>
                        </div>
                      </div>

                      <div v-else class="flex items-center gap-2">
                        <AppButton size="sm" @click="startConfirmStoryDobEditor">
                          Continue
                        </AppButton>
                        <AppButton tone="secondary" size="sm" @click="cancelStoryDobEditor">
                          Cancel
                        </AppButton>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <div class="space-y-1">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Life span estimate</label>
                    <UTooltip text="Used only for the optional life progress bar in My Story." :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <div class="text-xs text-muted">
                      Default: 80 years
                    </div>
                  </div>

                  <div class="flex max-w-40 items-center gap-2">
                    <UInput
                      v-model.number="storyLifeExpectancyDraft"
                      type="number"
                      min="40"
                      max="130"
                      step="1"
                      class="w-24"
                      @blur="commitStoryLifeExpectancyYears(storyLifeExpectancyDraft)"
                      @keydown.enter.prevent="commitStoryLifeExpectancyYears(storyLifeExpectancyDraft)"
                    />
                    <span class="text-sm text-muted">years</span>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="activeSection === 'account'" class="max-w-5xl">
              <div class="space-y-6">
                <div v-if="user && !isDemoMode" class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">Email</label>
                  <div class="text-sm text-gray-700 dark:text-gray-300">{{ user.email }}</div>
                </div>

                <div v-if="nativePushAvailable && user && !isDemoMode" class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-start gap-2 sm:gap-4">
                  <label class="pt-2 text-sm font-medium">Notifications</label>
                  <div class="space-y-2">
                    <div class="flex flex-wrap gap-2">
                      <UButton
                        color="neutral"
                        variant="outline"
                        icon="i-lucide-bell"
                        :loading="nativePushRegistering"
                        @click="enableNativePushNotifications"
                      >
                        {{ notificationsEnabled ? 'Refresh Device Registration' : 'Enable Notifications' }}
                      </UButton>
                      <UButton
                        color="neutral"
                        variant="outline"
                        icon="i-lucide-send"
                        :loading="nativePushTesting"
                        @click="sendNativePushTest"
                      >
                        Send Test
                      </UButton>
                    </div>
                    <p v-if="nativePushStatus" class="text-xs text-muted">
                      {{ nativePushStatus }}
                    </p>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] items-center gap-2 sm:gap-4">
                  <label class="text-sm font-medium">{{ isDemoMode ? 'Exit demo' : 'Sign out' }}</label>
                  <div class="flex justify-start">
                    <UButton
                      :color="isDemoMode ? 'primary' : 'error'"
                      :variant="isDemoMode ? 'solid' : 'outline'"
                      :loading="isDemoMode ? exitingDemo : signingOut"
                      @click="handleSignOut"
                    >
                      {{ isDemoMode ? 'Exit demo' : 'Sign out' }}
                    </UButton>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </UCard>
    </template>
  </UModal>

  <UModal
    :open="!!pendingStatusDelete"
    :title="pendingStatusDelete?.kind === 'group' ? 'Delete status group?' : 'Delete journal option?'"
    :description="pendingStatusDelete?.kind === 'group' ? 'Confirm status group deletion.' : 'Confirm journal option deletion.'"
    :ui="{
      content: 'w-[calc(100vw-2rem)] max-w-sm border-0 ring-0 shadow-none rounded-lg',
      header: 'p-4',
      body: 'p-4',
      footer: 'p-4'
    }"
    @update:open="(value) => { if (!value) pendingStatusDelete = null }"
  >
    <template #body>
      <p class="text-sm leading-6 text-muted">
        <template v-if="pendingStatusDelete?.kind === 'group' && pendingStatusDelete.used">
          The {{ pendingStatusDelete.label }} status group is used in previous entries. Deleting it will also remove its options from those entries.
        </template>
        <template v-else-if="pendingStatusDelete?.kind === 'group'">
          Delete the {{ pendingStatusDelete.label }} status group? This cannot be undone.
        </template>
        <template v-else-if="pendingStatusDelete?.used">
          The {{ pendingStatusDelete?.label }} option is used in previous entries. Deleting it will also remove it from those entries.
        </template>
        <template v-else>
          Delete the {{ pendingStatusDelete?.label }} option? This cannot be undone.
        </template>
      </p>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton color="neutral" variant="outline" @click="pendingStatusDelete = null">
          Cancel
        </UButton>
        <UButton color="error" variant="soft" icon="i-lucide-trash-2" @click="confirmDeleteStatusTarget">
          Delete
        </UButton>
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="resetJournalMetadataOpen"
    title="Reset status groups"
    :ui="{
      content: 'w-[calc(100vw-2rem)] max-w-sm border-0 ring-0 shadow-none rounded-lg',
      header: 'p-4',
      body: 'p-4',
      footer: 'p-4'
    }"
  >
    <template #body>
      <p class="text-sm leading-6 text-muted">
        This will reset status groups to preset defaults. Journal data that maps to the defaults will be preserved, but the rest will be deleted.
      </p>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton color="neutral" variant="outline" @click="resetJournalMetadataOpen = false">
          Cancel
        </UButton>
        <UButton color="primary" variant="solid" @click="resetJournalMetadataDefaults">
          Confirm
        </UButton>
      </div>
    </template>
  </UModal>
</template>

<style src="./options-modal.css"></style>
