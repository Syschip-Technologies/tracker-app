<script setup lang="ts">
import type { ViewMode, ThemePreference, BodyFont, TitleFont } from '~~/lib/domain/userPreferences';
import { dateKeySchema } from '~~/lib/domain/appData';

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

const activeCategory = ref<string>('general');

const categories = [
  { value: 'general', label: 'General' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'view', label: 'View' },
  { value: 'account', label: 'Account' }
] as const;

const {
  mode,
  setMode,
  theme,
  setTheme,
  habitsShowTotalStreak,
  setHabitsShowTotalStreak,
  habitsShowProgressRings,
  setHabitsShowProgressRings,
  habitsShowHistoryFooter,
  setHabitsShowHistoryFooter,
  habitsSectionCollapse,
  setHabitsSectionCollapse,
  habitsTileStyle,
  setHabitsTileStyle,
  habitsInfoHeight,
  setHabitsInfoHeight,
  milestonesBirthDate,
  setMilestonesBirthDate,
  milestonesExpectedLifespanYears,
  setMilestonesExpectedLifespanYears,
  milestonesShowStats,
  setMilestonesShowStats,
  bodyFont,
  setBodyFont,
  titleFont,
  setTitleFont,
  neutralPalette,
  setNeutralPalette
} = useUserPreferences();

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

// Bridge USelect v-model to our preference setters to avoid update glitches
const bodyFontModel = computed<BodyFont>({
  get: () => bodyFont.value as BodyFont,
  set: (val) => setBodyFont(val)
});

const titleFontModel = computed<TitleFont>({
  get: () => titleFont.value as TitleFont,
  set: (val) => setTitleFont(val)
});

const neutralPaletteOptions = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Slate', value: 'slate' },
  { label: 'Gray', value: 'gray' },
  { label: 'Zinc', value: 'zinc' },
  { label: 'Stone', value: 'stone' }
];

const neutralPaletteModel = computed({
  get: () => neutralPalette.value,
  set: (val) => setNeutralPalette(val as any)
});

const milestonesLifespanModel = computed<number>({
  get: () => (milestonesExpectedLifespanYears.value as number) ?? 80,
  set: (val) => setMilestonesExpectedLifespanYears(val)
});

const todayKey = new Date().toISOString().slice(0, 10);
const isEditingMilestonesDob = ref(false);
const isConfirmingMilestonesDob = ref(false);
const milestonesDobDraft = ref<string>('');
const milestonesDobError = ref<string | null>(null);
const milestonesDobTouched = ref(false);

watch(milestonesBirthDate, (value) => {
  if (!isEditingMilestonesDob.value) {
    milestonesDobDraft.value = value ?? '';
  }
}, { immediate: true });

const openMilestonesDobEditor = () => {
  isEditingMilestonesDob.value = true;
  isConfirmingMilestonesDob.value = false;
  milestonesDobTouched.value = false;
  milestonesDobError.value = null;
  milestonesDobDraft.value = milestonesBirthDate.value ?? '';
};

const cancelMilestonesDobEditor = () => {
  isEditingMilestonesDob.value = false;
  isConfirmingMilestonesDob.value = false;
  milestonesDobTouched.value = false;
  milestonesDobError.value = null;
  milestonesDobDraft.value = milestonesBirthDate.value ?? '';
};

const milestonesDobInvalid = computed(() => {
  if (!milestonesDobTouched.value) return false;
  const parsed = dateKeySchema.safeParse(milestonesDobDraft.value);
  if (!parsed.success) return true;
  return milestonesDobDraft.value > todayKey;
});

const validateMilestonesDobDraft = () => {
  milestonesDobTouched.value = true;
  milestonesDobError.value = null;

  const parsed = dateKeySchema.safeParse(milestonesDobDraft.value);
  if (!parsed.success) {
    milestonesDobError.value = 'Enter a valid date';
    return { ok: false as const };
  }
  if (milestonesDobDraft.value > todayKey) {
    milestonesDobError.value = 'Birth date cannot be in the future';
    return { ok: false as const };
  }

  return { ok: true as const };
};

const startConfirmMilestonesDobEditor = () => {
  const validation = validateMilestonesDobDraft();
  if (!validation.ok) return;

  if (milestonesDobDraft.value === (milestonesBirthDate.value ?? '')) {
    isEditingMilestonesDob.value = false;
    isConfirmingMilestonesDob.value = false;
    return;
  }

  isConfirmingMilestonesDob.value = true;
};

const confirmMilestonesDobEditor = () => {
  const validation = validateMilestonesDobDraft();
  if (!validation.ok) return;

  setMilestonesBirthDate(milestonesDobDraft.value);
  isEditingMilestonesDob.value = false;
  isConfirmingMilestonesDob.value = false;
};

const backMilestonesDobEditor = () => {
  isConfirmingMilestonesDob.value = false;
};


const handleClose = () => {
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
	  handleClose(); // Close modal before signing out
	  if (isDemoMode.value) {
	    await exitDemo();
	  } else {
	    await signOut();
	  }
	};
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-3xl h-[70dvh] max-h-[90dvh] rounded-lg shadow-lg ring ring-default overflow-hidden' }">
    <template #content>
      <UCard :ui="{ root: 'flex flex-col w-full h-full min-h-0', header: 'p-3', body: 'flex-1 min-h-0 p-0' }">
        <template #header>
          <div class="flex items-center justify-between px-2 py-2">
            <h2 class="text-xl font-semibold">Settings</h2>
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              size="sm"
              @click="handleClose"
            />
          </div>
        </template>

        <div class="flex h-full min-h-0">
          <!-- Sidebar navigation -->
          <nav class="w-36 h-full shrink-0 border-r border-default pr-6 space-y-1.5 overflow-y-auto min-h-0">
            <button
              v-for="category in categories"
              :key="category.value"
              :class="[
                'w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                activeCategory === category.value
                  ? 'bg-muted text-default'
                  : 'text-muted hover:bg-muted/60'
              ]"
              @click="activeCategory = category.value"
            >
              {{ category.label }}
            </button>
          </nav>

          <!-- Content area -->
          <div class="flex-1 h-full pl-8 pr-2 pt-2 overflow-y-auto min-h-0">
            <div v-if="activeCategory === 'general'" class="max-w-4xl">
              <div class="text-sm text-gray-500">General settings coming soon...</div>
            </div>

            <div v-else-if="activeCategory === 'appearance'">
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
                    @update:model-value="(val) => setTheme(val as ThemePreference)"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                  <label class="text-sm font-medium">Dark Theme Palette</label>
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

            <div v-else-if="activeCategory === 'view'">
              <div class="space-y-0">
                <div class="pb-6 space-y-4">
                  <div class="text-xs font-semibold uppercase tracking-wide text-muted">Journal</div>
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
                      @update:model-value="(val) => setMode(val as ViewMode)"
                    />
                  </div>
                </div>

                <div class="py-6 border-t border-default space-y-4">
                  <div class="text-xs font-semibold uppercase tracking-wide text-muted">Habits</div>
                  <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Tile Style</label>
                      <UTooltip text="Choose how day tiles are rendered in the Habits view" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <URadioGroup
                      :model-value="habitsTileStyle"
                      orientation="horizontal"
                      :items="[
                        { label: 'Fill', value: 'fill' },
                        { label: 'Ring', value: 'ring' }
                      ]"
                      :ui="{ wrapper: 'flex gap-4' }"
                      @update:model-value="(val) => setHabitsTileStyle(val as 'ring' | 'fill')"
                    />
                  </div>

                  <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Info Height</label>
                      <UTooltip text="Adjust the height of each habit's title/goal row" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <URadioGroup
                      :model-value="habitsInfoHeight"
                      orientation="horizontal"
                      :items="[
                        { label: 'Short', value: 'short' },
                        { label: 'Normal', value: 'normal' },
                        { label: 'Tall', value: 'tall' }
                      ]"
                      :ui="{ wrapper: 'flex gap-4' }"
                      @update:model-value="(val) => setHabitsInfoHeight(val as 'short' | 'normal' | 'tall')"
                    />
                  </div>

                  <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Total Streak</label>
                      <UTooltip text="Show the total streak in the Habits header" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <USwitch
                      :model-value="habitsShowTotalStreak"
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-primary-500' }"
                      @update:model-value="setHabitsShowTotalStreak"
                    />
                  </div>

                  <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Show Progress</label>
                      <UTooltip text="Show partial progress visualization for habits" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <USwitch
                      :model-value="habitsShowProgressRings"
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-primary-500' }"
                      @update:model-value="setHabitsShowProgressRings"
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
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-primary-500' }"
                      @update:model-value="setHabitsShowHistoryFooter"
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
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-primary-500' }"
                      @update:model-value="setHabitsSectionCollapse"
                    />
                  </div>
                </div>

                <div class="py-6 border-t border-default space-y-4">
                  <div class="text-xs font-semibold uppercase tracking-wide text-muted">Milestones</div>
                  <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Lifespan</label>
                      <UTooltip text="Years shown in the Milestones life flow" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <UInput
                      v-model.number="milestonesLifespanModel"
                      type="number"
                      :min="40"
                      :max="120"
                      class="w-24"
                    />
                  </div>

                  <div class="grid grid-cols-[160px_1fr] items-center gap-4">
                    <div class="flex items-center gap-1.5">
                      <label class="text-sm font-medium">Life Progress</label>
                      <UTooltip text="Show the life progress bar in the Milestones Year panel" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <USwitch
                      :model-value="milestonesShowStats"
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-primary-500' }"
                      @update:model-value="setMilestonesShowStats"
                    />
                  </div>

                  <div class="grid grid-cols-[160px_1fr] gap-4">
                    <div class="space-y-1">
                      <div class="flex items-center gap-1.5">
                        <label class="text-sm font-medium">Birth Date</label>
                      </div>
                      <div class="text-xs text-muted">
                        Current: {{ milestonesBirthDate || 'Not set' }}
                      </div>
                    </div>

                    <div class="flex flex-col gap-2">
                      <div v-if="!isEditingMilestonesDob" class="flex items-center justify-start">
                        <UButton size="sm" variant="soft" color="neutral" @click="openMilestonesDobEditor">
                          Change
                        </UButton>
                      </div>

                      <div v-else class="space-y-2">
                        <UInput
                          v-model="milestonesDobDraft"
                          type="date"
                          :ui="milestonesDobInvalid ? { base: 'ring-2 ring-error' } : undefined"
                        />
                        <div v-if="milestonesDobError" class="text-xs text-error">
                          {{ milestonesDobError }}
                        </div>

                        <div v-if="isConfirmingMilestonesDob" class="space-y-2">
                          <div class="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted">
                            This will re-anchor the life-weeks grid. Existing milestone data is not deleted.
                          </div>
                          <div class="flex items-center gap-2">
                            <UButton size="sm" color="primary" variant="solid" @click="confirmMilestonesDobEditor">
                              Confirm change
                            </UButton>
                            <UButton size="sm" variant="ghost" color="neutral" @click="backMilestonesDobEditor">
                              Back
                            </UButton>
                          </div>
                        </div>

                        <div v-else class="flex items-center gap-2">
                          <UButton size="sm" color="primary" variant="solid" @click="startConfirmMilestonesDobEditor">
                            Continue
                          </UButton>
                          <UButton size="sm" variant="ghost" color="neutral" @click="cancelMilestonesDobEditor">
                            Cancel
                          </UButton>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="activeCategory === 'account'" class="max-w-5xl">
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
</template>
