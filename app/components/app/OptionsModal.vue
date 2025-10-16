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
  setTitleFont
} = useUserPreferences();

const bodyFontOptions = [
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Source Sans Pro', value: 'source-sans-pro' }
];

const titleFontOptions = [
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Source Sans Pro', value: 'source-sans-pro' }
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
  <UModal v-model:open="open" size="2xl">
    <template #content>
      <UCard>
        <div class="flex gap-6">
          <!-- Sidebar navigation -->
          <div class="w-40 flex-shrink-0 space-y-1">
            <UButton
              v-for="category in categories"
              :key="category.value"
              :variant="activeCategory === category.value ? 'soft' : 'ghost'"
              color="neutral"
              size="sm"
              block
              class="justify-start text-sm"
              @click="activeCategory = category.value"
            >
              {{ category.label }}
            </UButton>
          </div>

          <!-- Vertical divider -->
          <div class="w-px bg-gray-200 dark:bg-gray-700" />

          <!-- Content area -->
          <div class="flex-1 min-h-[300px]">
            <div v-if="activeCategory === 'general'">
              <div class="space-y-3">
                <h4 class="text-sm font-semibold text-default">General Settings</h4>
                <p class="text-sm text-muted">General settings coming soon...</p>
              </div>
            </div>

            <div v-else-if="activeCategory === 'appearance'">
              <div class="space-y-6">
                <div class="space-y-3">
                  <h4 class="text-sm font-semibold text-default">Appearance</h4>
                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Theme</p>
                        <p class="text-xs text-muted">Match system, or force light or dark.</p>
                      </div>
                    </div>
                    <URadioGroup
                      :model-value="theme"
                      :items="[
                        { label: 'Match System', value: 'system' },
                        { label: 'Light', value: 'light' },
                        { label: 'Dark', value: 'dark' }
                      ]"
                      @update:model-value="(val) => setTheme(val as ThemePreference)"
                    />
                  </div>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Body Font</p>
                        <p class="text-xs text-muted">Font for body text and general content.</p>
                      </div>
                    </div>
                    <USelect
                      v-model="bodyFontModel"
                      :items="bodyFontOptions"
                      value-key="value"
                      label-key="label"
                      class="w-full"
                    />
                  </div>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Title Font</p>
                        <p class="text-xs text-muted">Font for headings, month names, and counters.</p>
                      </div>
                    </div>
                    <USelect
                      v-model="titleFontModel"
                      :items="titleFontOptions"
                      value-key="value"
                      label-key="label"
                      class="w-full"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="activeCategory === 'view'">
              <div class="space-y-6">
                <div class="space-y-3">
                  <h4 class="text-sm font-semibold text-default">Diary</h4>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Layout</p>
                    </div>
                    <URadioGroup
                      :model-value="diaryLayout"
                      :items="[
                        { label: 'Calendar', value: 'calendar' },
                        { label: 'Month Flow', value: 'month-flow' },
                        { label: 'Week Flow', value: 'week-flow' }
                      ]"
                      @update:model-value="(val) => setDiaryLayout(val as DiaryLayout)"
                    />
                  </div>
                  
                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Default scroll</p>
                    </div>
                    <URadioGroup
                      :model-value="mode"
                      :items="[
                        { label: 'Most Recent', value: 'recent' },
                        { label: 'No Scroll', value: 'none' }
                      ]"
                      @update:model-value="(val) => setMode(val as ViewMode)"
                    />
                  </div>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Month Flow dividers</p>
                      <USwitch v-model="monthFlowWeekDividers" />
                    </div>
                  </div>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Expand months with data</p>
                        <p class="text-xs text-muted">Open non-empty months by default.</p>
                      </div>
                      <USwitch v-model="expandMonthsDefault" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="activeCategory === 'data'">
              <div class="space-y-3">
                <h4 class="text-sm font-semibold text-default">Data Management</h4>
                <p class="text-sm text-muted">Data management options coming soon...</p>
              </div>
            </div>

            <div v-else-if="activeCategory === 'account'">
              <div class="space-y-6">
                <div class="space-y-3">
                  <h4 class="text-sm font-semibold text-default">Account Settings</h4>
                  
                  <!-- User Info -->
                  <div v-if="user" class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Signed in as</p>
                    </div>
                    <p class="text-sm text-muted">{{ user.email }}</p>
                  </div>

                  <!-- Sign Out -->
                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Sign Out</p>
                        <p class="text-xs text-muted">Sign out of your account</p>
                      </div>
                      <UButton
                        color="error"
                        variant="outline"
                        size="sm"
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
        </div>
      </UCard>
    </template>
  </UModal>
</template>
