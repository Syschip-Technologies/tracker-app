<script setup lang="ts">
import type { ViewMode, DiaryLayout, ThemePreference, BodyFont, TitleFont } from '~~/lib/domain/userPreferences';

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
  showMonthFlowWeekSeparator,
  setMonthFlowWeekSeparator,
  diaryLayout,
  setDiaryLayout,
  expandMonthsWithData,
  setExpandMonthsWithData,
  theme,
  setTheme,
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


const monthFlowWeekDividers = computed({
  get: () => showMonthFlowWeekSeparator.value,
  set: value => setMonthFlowWeekSeparator(value)
});

const expandMonthsDefault = computed({
  get: () => expandMonthsWithData.value,
  set: value => setExpandMonthsWithData(value)
});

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
  await signOut(); // useSignOut handles everything: toast, cleanup, redirect
};
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-4xl max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-4rem)] rounded-lg shadow-lg ring ring-default overflow-hidden' }">
    <template #content>
      <UCard class="w-full">
        <template #header>
          <div class="flex items-center justify-between px-2">
            <h2 class="text-xl font-semibold">Settings</h2>
            <UButton
              color="gray"
              variant="ghost"
              icon="i-lucide-x"
              size="sm"
              @click="handleClose"
            />
          </div>
        </template>

        <div class="flex h-[360px]">
          <!-- Sidebar navigation -->
          <nav class="w-36 flex-shrink-0 border-r border-default pr-6 space-y-0.5">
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
          <div class="flex-1 pl-8 pr-2 overflow-y-auto">
            <div v-if="activeCategory === 'general'" class="max-w-4xl">
              <h3 class="text-lg font-semibold mb-6">General</h3>
              <div class="text-sm text-gray-500">General settings coming soon...</div>
            </div>

            <div v-else-if="activeCategory === 'appearance'">
              <h3 class="text-lg font-semibold mb-4">Appearance</h3>
              <div class="divide-y divide-default/20">
                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Theme</label>
                  <URadioGroup
                    :model-value="theme"
                    orientation="horizontal"
                    :items="[
                      { label: 'System', value: 'system' },
                      { label: 'Light', value: 'light' },
                      { label: 'Dark', value: 'dark' }
                    ]"
                    @update:model-value="(val) => setTheme(val as ThemePreference)"
                  />
                </div>

                

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Body Font</label>
                  <USelect
                    v-model="bodyFontModel"
                    :items="bodyFontOptions"
                    value-key="value"
                    label-key="label"
                    class="w-48"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Title Font</label>
                  <USelect
                    v-model="titleFontModel"
                    :items="titleFontOptions"
                    value-key="value"
                    label-key="label"
                    class="w-48"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Dark Theme Color Mode</label>
                  <URadioGroup
                    v-model="neutralPaletteModel"
                    orientation="horizontal"
                    :items="neutralPaletteOptions"
                  />
                </div>
              </div>
            </div>

            <div v-else-if="activeCategory === 'view'">
              <h3 class="text-lg font-semibold mb-4">View</h3>
              <div class="divide-y divide-default/20">
                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Diary Layout</label>
                  <URadioGroup
                    :model-value="diaryLayout"
                    orientation="horizontal"
                    :items="[
                      { label: 'Calendar', value: 'calendar' },
                      { label: 'Month Flow', value: 'month-flow' },
                      { label: 'Week Flow', value: 'week-flow' }
                    ]"
                    @update:model-value="(val) => setDiaryLayout(val as DiaryLayout)"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Default Scroll</label>
                  <URadioGroup
                    :model-value="mode"
                    orientation="horizontal"
                    :items="[
                      { label: 'Most Recent', value: 'recent' },
                      { label: 'No Scroll', value: 'none' }
                    ]"
                    @update:model-value="(val) => setMode(val as ViewMode)"
                  />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Month Flow Dividers</label>
                  <USwitch v-model="monthFlowWeekDividers" />
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Expand Months with Data</label>
                  <USwitch v-model="expandMonthsDefault" />
                </div>
              </div>
            </div>

            <div v-else-if="activeCategory === 'account'" class="max-w-5xl">
              <h3 class="text-lg font-semibold mb-4">Account</h3>
              <div class="divide-y divide-default/20">
                <div v-if="user" class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Email</label>
                  <div class="text-sm text-gray-700 dark:text-gray-300">{{ user.email }}</div>
                </div>

                <div class="grid grid-cols-[160px_1fr] items-center gap-4 py-3">
                  <label class="text-sm font-medium">Sign Out</label>
                  <div class="flex justify-start">
                    <UButton
                      color="error"
                      variant="outline"
                      :loading="signingOut"
                      @click="handleSignOut"
                    >
                      Sign Out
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
