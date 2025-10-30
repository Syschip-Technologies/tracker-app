<script setup lang="ts">
import type { DiaryLayout } from '~/lib/domain/userPreferences';

const route = useRoute();
const activeView = computed<'diary' | 'habits' | 'milestones'>(() => {
  const p = route.path || '';
  if (p.startsWith('/app/habits')) return 'habits';
  if (p.startsWith('/app/milestones')) return 'milestones';
  return 'diary';
});

const {
  diaryLayout,
  setDiaryLayout,
  showMonthFlowWeekSeparator,
  setMonthFlowWeekSeparator,
  expandMonthsWithData,
  setExpandMonthsWithData
} = useUserPreferences();

const layoutItems = [
  { label: 'Calendar', value: 'calendar' },
  { label: 'Month Flow', value: 'month-flow' },
  { label: 'Week Flow', value: 'week-flow' }
] as const;

function updateLayout(v: string | number) {
  setDiaryLayout(v as DiaryLayout);
}
</script>

<template>
  <!-- Render options specific to the active view -->
  <div class="space-y-3">
    <!-- Diary view options -->
    <template v-if="activeView === 'diary'">
      <div>
        <p class="text-sm font-medium mb-1">Layout</p>
        <URadioGroup :model-value="diaryLayout" orientation="vertical" :items="layoutItems" @update:model-value="updateLayout" />
      </div>
      <div class="flex items-center justify-between">
        <span class="text-sm">Month Flow Dividers</span>
        <USwitch :model-value="showMonthFlowWeekSeparator" @update:model-value="setMonthFlowWeekSeparator" />
      </div>
      <div class="flex items-center justify-between">
        <span class="text-sm">Expand Months with Data</span>
        <USwitch :model-value="expandMonthsWithData" @update:model-value="setExpandMonthsWithData" />
      </div>
    </template>

    <!-- Other views: no options for now -->
    <template v-else>
      <!-- Intentionally blank to indicate no view-specific options -->
    </template>
  </div>
</template>
