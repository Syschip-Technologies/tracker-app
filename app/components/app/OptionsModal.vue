<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import type { ViewMode, ThemePreference, BodyFont, TitleFont, WeekStartsOn, JournalCardStatusColoringMode } from '~~/lib/domain/userPreferences';
import { dateKeySchema } from '~~/lib/domain/appData';
import type { JournalStatusOption, JournalStatusSeries } from '~~/lib/domain/journal';
import {
  JOURNAL_MOOD_SERIES_ID,
  createDefaultJournalStatusSeries,
  createDefaultJournalTags,
  getEnabledJournalStatusSeries,
} from '~~/lib/domain/journal';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
}>();

// Auth-related
const user = useSupabaseUser()
const { signOut, signingOut } = useSignOut()
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode()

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

const activeSection = ref<TopSection>('views');
const activeViewSection = ref<ViewSection>('journal');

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
  weekStartsOn,
  setWeekStartsOn,
  storyBirthDate,
  setStoryBirthDate,
  storyShowStats,
  setStoryShowStats,
  bodyFont,
  setBodyFont,
  titleFont,
  setTitleFont,
  neutralPalette,
  displayName,
  setDisplayName,
  journalCardStatusColoringMode,
  setJournalCardStatusColoringMode,
  journalCardTintStatusSeriesId,
  setJournalCardTintStatusSeriesId,
  journalStatusSeries,
  setJournalStatusSeries,
  setJournalTags,
  setNeutralPalette,
  persistNow
} = useUserPreferences();

const newStatusGroupLabel = ref('');
const resetJournalMetadataOpen = ref(false);
const statusGroupError = ref<string | null>(null);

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
  { label: 'Dots + Tint', value: 'both' },
  { label: 'Neither', value: 'none' }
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

const makeJournalMetadataId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`.slice(0, 48);
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.round(Math.random() * 1000)}`.slice(0, 48);
};

const normalizeStatusGroupLabel = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();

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

const commitJournalStatusSeries = (nextSeries: JournalStatusSeries[]) => {
  setJournalStatusSeries(nextSeries.map((series) => ({
    ...series,
    options: series.options.map((option, optionIndex) => ({ ...option, sortOrder: optionIndex }))
  })));
  void persistNow();
};

const commitStatusGroupEnabled = (seriesId: string, enabled: boolean) => {
  commitJournalStatusSeries(journalStatusSeries.value.map((series) => (
    series.id === seriesId ? { ...series, enabled } : series
  )));
};

const commitCustomStatusGroupLabel = (seriesId: string, value: string) => {
  const label = normalizeStatusGroupLabel(value);
  if (!label) return;
  commitJournalStatusSeries(journalStatusSeries.value.map((series) => (
    series.id === seriesId ? { ...series, label } : series
  )));
};

const handleStatusGroupLabelChange = (seriesId: string, event: Event) => {
  const target = event.target instanceof HTMLInputElement ? event.target : null;
  commitCustomStatusGroupLabel(seriesId, target?.value ?? '');
};

const addStatusGroup = () => {
  const label = normalizeStatusGroupLabel(newStatusGroupLabel.value);
  if (!label) {
    statusGroupError.value = 'Add a status group name first.';
    return;
  }
  const duplicate = journalStatusSeries.value.some((series) => series.label.trim().toLocaleLowerCase() === label.toLocaleLowerCase());
  if (duplicate) {
    statusGroupError.value = `A status group named ${label} already exists.`;
    return;
  }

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

  commitJournalStatusSeries([...journalStatusSeries.value, nextGroup]);
  newStatusGroupLabel.value = '';
  statusGroupError.value = null;
};

const deleteCustomStatusGroup = (seriesId: string) => {
  const target = journalStatusSeries.value.find((series) => series.id === seriesId);
  if (!target || target.source !== 'custom') return;
  commitJournalStatusSeries(journalStatusSeries.value.filter((series) => series.id !== seriesId));
};

const resetJournalMetadataDefaults = () => {
  setJournalStatusSeries(createDefaultJournalStatusSeries());
  setJournalTags(createDefaultJournalTags());
  void persistNow();
  resetJournalMetadataOpen.value = false;
  newStatusGroupLabel.value = '';
  statusGroupError.value = null;
};

const commitTheme = (value: ThemePreference) => commitOption(() => setTheme(value));
const commitMode = (value: ViewMode) => commitOption(() => setMode(value));
const commitHabitsUsePartialFill = (value: boolean) => commitOption(() => setHabitsUsePartialFill(value));
const commitHabitsShowStreakPill = (value: boolean) => commitOption(() => setHabitsShowStreakPill(value));
const commitHabitsShowHistoryFooter = (value: boolean) => commitOption(() => setHabitsShowHistoryFooter(value));
const commitHabitsSectionCollapse = (value: boolean) => commitOption(() => setHabitsSectionCollapse(value));
const commitStoryShowStats = (value: boolean) => commitOption(() => setStoryShowStats(value));
const loginDefaultDisplayName = computed(() => {
  const currentUser = user.value as any;
  const fullName = String(currentUser?.user_metadata?.full_name || currentUser?.user_metadata?.name || '').trim();
  if (fullName) return fullName.split(/\s+/)[0];
  const email = String(currentUser?.email || '').trim();
  if (email.includes('@')) return email.split('@')[0];
  return 'there';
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
  await persistNow();
  displayNameDraft.value = savedName;
  displayNameSaveState.value = 'saved';
  displayNameSavedTimer = setTimeout(() => {
    displayNameSaveState.value = 'idle';
    displayNameSavedTimer = null;
  }, 1600);
};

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

const route = useRoute();

const resolveRouteViewSection = (): ViewSection => {
  const path = route.path;
  if (path.startsWith('/app/journal')) return 'journal';
  if (path.startsWith('/app/habits')) return 'habits';
  if (path.startsWith('/app/story')) return 'story';
  return 'journal';
};

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    activeSection.value = 'views';
    activeViewSection.value = resolveRouteViewSection();
  }
);

const openTopSection = (section: TopSection) => {
  activeSection.value = section;
};

const openViewSection = (section: ViewSection) => {
  activeSection.value = 'views';
  activeViewSection.value = section;
};

const todayDateKey = useTodayKeyState();
const isEditingStoryDob = ref(false);
const isConfirmingStoryDob = ref(false);
const storyDobDraft = ref<string>('');
const storyDobError = ref<string | null>(null);
const storyDobTouched = ref(false);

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
</script>

<template>
  <UModal
    v-model:open="open"
    title="Settings"
    description="Update your tracker preferences."
    :ui="{ header: 'sr-only', content: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-3xl h-[70dvh] max-h-[90dvh] rounded-lg border-0 ring-0 shadow-none overflow-hidden' }"
  >
    <template #content>
      <UCard :ui="{ root: 'flex flex-col w-full h-full min-h-0 border-0 ring-0 shadow-none', header: 'p-3', body: 'flex-1 min-h-0 p-0' }">
        <template #header>
          <div class="flex items-center justify-between px-2 py-2">
            <h2 class="text-xl font-semibold">Settings</h2>
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              size="sm"
              @click="() => handleClose()"
            />
          </div>
        </template>

        <div class="flex h-full min-h-0">
          <nav class="flex pr-8 h-full w-max shrink-0 flex-col overflow-y-auto border-r border-default min-h-0">
            <div class="space-y-1">
              <button
                v-for="section in topSections"
                :key="section.value"
                :class="[
                  'block w-fit rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-widest text-muted text-left transition-colors',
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
                  :class="[
                    'block w-fit rounded-md px-3 py-2 text-left text-xs font-semibold uppercase tracking-widest text-muted transition-colors',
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

          <div class="flex-1 h-full overflow-y-auto pl-8 pr-2 pt-2 min-h-0">
            <div v-if="activeSection === 'appearance'">
              <div class="space-y-6">
                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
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

                <div class="grid grid-cols-[160px_1fr] items-start gap-4">
                  <label class="pt-2 text-sm font-medium">Base Palette</label>
                  <USelect
                    v-model="neutralPaletteModel"
                    :items="neutralPaletteOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">Body Font</label>
                  <USelect
                    v-model="bodyFontModel"
                    :items="bodyFontOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">Title Font</label>
                  <USelect
                    v-model="titleFontModel"
                    :items="titleFontOptions"
                    value-key="value"
                    label-key="label"
                    class="w-fit min-w-0"
                  />
                </div>
              </div>
            </div>

            <div v-else-if="activeSection === 'views'">
              <div v-if="activeViewSection === 'journal'" class="space-y-6">
                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">Default Scroll</label>
                  <URadioGroup
                    :model-value="mode"
                    orientation="horizontal"
                    :items="[
                      { label: 'Most Recent', value: 'recent' },
                      { label: 'No Scroll', value: 'none' }
                    ]"
                    :ui="{ wrapper: 'flex gap-4' }"
                    @update:model-value="(val) => commitMode(val as ViewMode)"
                  />
                </div>
                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">Week Starts On</label>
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
                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Status Coloring</label>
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
                <div v-if="journalCardUsesTint" class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Tint Source</label>
                    <UTooltip text="This status determines the tint color for journal cards on both Journal and Home." :content="{ side: 'top' }">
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
                <div class="grid grid-cols-[160px_1fr] items-start gap-4">
                  <div class="flex items-center gap-1.5 pt-2">
                    <label class="text-sm font-medium">Status Groups</label>
                    <UTooltip text="Enable groups here. Edit each group's options from the Journal status dropdown." :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <div class="space-y-3">
                    <div class="space-y-2">
                      <div
                        v-for="series in journalStatusSeries"
                        :key="series.id"
                        class="flex items-center gap-2 rounded-md border border-default/60 bg-default/45 px-2.5 py-2"
                      >
                        <USwitch
                          :model-value="series.enabled"
                          :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                          @update:model-value="(value) => commitStatusGroupEnabled(series.id, Boolean(value))"
                        />
                        <UInput
                          v-if="series.source === 'custom'"
                          :model-value="series.label"
                          placeholder="Status group"
                          class="min-w-0 flex-1"
                          :ui="{ base: 'h-8' }"
                          @change="handleStatusGroupLabelChange(series.id, $event)"
                        />
                        <div v-else class="min-w-0 flex-1">
                          <div class="truncate text-sm font-medium text-default">{{ series.label }}</div>
                          <div class="text-xs text-muted">Preset group</div>
                        </div>
                        <UBadge v-if="series.enabled" color="primary" variant="soft">On</UBadge>
                        <UBadge v-else color="neutral" variant="soft">Off</UBadge>
                        <UButton
                          v-if="series.source === 'custom'"
                          color="error"
                          variant="ghost"
                          size="xs"
                          icon="i-lucide-x"
                          aria-label="Delete status group"
                          @click="deleteCustomStatusGroup(series.id)"
                        />
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 border-t border-[color:var(--ui-border)] pt-3">
                      <UInput
                        v-model="newStatusGroupLabel"
                        placeholder="New status group"
                        class="min-w-[12rem]"
                        :ui="{ base: 'h-9' }"
                        @keydown.enter.prevent="addStatusGroup"
                      />
                      <UButton color="primary" variant="soft" size="sm" @click="addStatusGroup">
                        Add group
                      </UButton>
                      <UButton color="neutral" variant="outline" size="sm" @click="resetJournalMetadataOpen = true">
                        Reset metadata defaults
                      </UButton>
                    </div>
                    <p class="text-xs leading-5 text-muted">
                      Manage status options and tags directly from the Journal entry dropdowns.
                    </p>
                    <UAlert v-if="statusGroupError" color="error" variant="soft" :title="statusGroupError" />
                  </div>
                </div>
              </div>

              <div v-else-if="activeViewSection === 'habits'" class="space-y-6">
                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Partial Fill</label>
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

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Streak Pill</label>
                    <UTooltip text="Show the streak indicator on habit cards" :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="habitsShowStreakPill"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitHabitsShowStreakPill"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Card Footer</label>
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

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Divide Into Sections</label>
                    <UTooltip text="Split habits into Due Today, Current, and Behind sections" :content="{ side: 'top' }">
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
                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <div class="flex items-center gap-1.5">
                    <label class="text-sm font-medium">Life Progress</label>
                    <UTooltip text="Show the life progress bar in the My Story Year panel" :content="{ side: 'top' }">
                      <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                    </UTooltip>
                  </div>
                  <USwitch
                    :model-value="storyShowStats"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @update:model-value="commitStoryShowStats"
                  />
                </div>
              </div>
            </div>

            <div v-else-if="activeSection === 'profile'" class="max-w-5xl">
              <div class="space-y-6">
                <div class="grid grid-cols-[160px_1fr] items-start gap-4">
                  <label class="pt-2 text-sm font-medium">Display Name</label>
                  <div class="flex max-w-xl flex-col gap-2">
                    <UInput
                      v-model="displayNameDraft"
                      placeholder="Display name"
                      maxlength="80"
                      @keydown.enter.prevent="saveDisplayName"
                    />
                    <div class="flex items-center justify-end gap-2">
                      <UButton
                        size="sm"
                        variant="outline"
                        color="neutral"
                        class="app-soft-secondary-action"
                        :disabled="!displayNameHasChanges || displayNameSaveState === 'saving'"
                        @click="resetDisplayNameDraft"
                      >
                        Reset
                      </UButton>
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="outline"
                        class="app-soft-primary-action min-w-20 justify-center"
                        :loading="displayNameSaveState === 'saving'"
                        :icon="displayNameSaveButtonIcon"
                        :disabled="!displayNameCanSave"
                        @click="saveDisplayName"
                      >
                        {{ displayNameSaveButtonLabel }}
                      </UButton>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-[160px_1fr] gap-4">
                  <div class="space-y-1">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Birth Date</label>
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
                          <UButton size="sm" color="neutral" variant="outline" class="app-soft-primary-action" @click="confirmStoryDobEditor">
                            Confirm change
                          </UButton>
                          <UButton size="sm" variant="outline" color="neutral" class="app-soft-secondary-action" @click="backStoryDobEditor">
                            Back
                          </UButton>
                        </div>
                      </div>

                      <div v-else class="flex items-center gap-2">
                        <UButton size="sm" color="neutral" variant="outline" class="app-soft-primary-action" @click="startConfirmStoryDobEditor">
                          Continue
                        </UButton>
                        <UButton size="sm" variant="outline" color="neutral" class="app-soft-secondary-action" @click="cancelStoryDobEditor">
                          Cancel
                        </UButton>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="activeSection === 'account'" class="max-w-5xl">
              <div class="space-y-6">
                <div v-if="user && !isDemoMode" class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">Email</label>
                  <div class="text-sm text-gray-700 dark:text-gray-300">{{ user.email }}</div>
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">{{ isDemoMode ? 'Exit Demo' : 'Sign Out' }}</label>
                  <div class="flex justify-start">
                    <UButton
                      :color="isDemoMode ? 'primary' : 'error'"
                      :variant="isDemoMode ? 'solid' : 'outline'"
                      :loading="isDemoMode ? exitingDemo : signingOut"
                      @click="handleSignOut"
                    >
                      {{ isDemoMode ? 'Exit Demo' : 'Sign Out' }}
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
    v-model:open="resetJournalMetadataOpen"
    title="Reset journal metadata?"
    description="Reset status groups and tags to the default set."
    :ui="{
      content: 'w-[calc(100vw-2rem)] max-w-sm border-0 ring-0 shadow-none rounded-lg',
      header: 'p-4',
      body: 'p-4',
      footer: 'p-4'
    }"
  >
    <template #body>
      <p class="text-sm leading-6 text-muted">
        This resets status groups and tags to the default set. Existing journal entries are not deleted.
      </p>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton color="neutral" variant="outline" @click="resetJournalMetadataOpen = false">
          Cancel
        </UButton>
        <UButton color="primary" variant="solid" @click="resetJournalMetadataDefaults">
          Reset defaults
        </UButton>
      </div>
    </template>
  </UModal>
</template>
