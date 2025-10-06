<script setup lang="ts">
import { ref } from 'vue';

const isOpen = defineModel<boolean>('open', { default: false });

// UI-only state (no wiring yet)
type ViewMode = 'month' | 'week';
const viewMode = ref<ViewMode>('month');

// Placeholder year options (UI only)
const currentYear = new Date().getFullYear();
const years = [currentYear - 1, currentYear, currentYear + 1].map(y => ({ label: String(y), value: y }));
const selectedYear = ref<number>(years.find(y => y.value === currentYear)?.value ?? currentYear);

// Placeholder specific day (UI only)
const specificDay = ref<string>('');
</script>

<template>
  <!-- Left slideover, full height, UI-only -->
  <USlideover
    v-model:open="isOpen"
    side="left"
    :ui="{
      header: 'px-4 py-3 border-b border-default/60',
      body: 'px-4 py-4'
    }"
  >
    <!-- Custom header to show title and right-aligned collapse arrow -->
    <template #header>
      <div class="flex items-center gap-3 w-full">
        <h3 class="text-base font-semibold flex-1">View Options</h3>
        <UButton
          icon="i-lucide-chevron-left"
          variant="ghost"
          color="neutral"
          aria-label="Collapse"
          class="ml-auto"
          @click="isOpen = false"
        />
      </div>
    </template>

    <template #body>
      <!-- View toggle (UI only) -->
      <section class="space-y-2">
        <h4 class="text-sm font-medium text-muted-foreground">View Mode</h4>
        <div class="inline-flex items-center gap-2">
          <UButtonGroup size="xs" class="rounded-full bg-muted/60 p-0.5">
            <UTooltip text="Days 1→end with week dividers">
              <UButton
                :variant="viewMode === 'month' ? 'solid' : 'ghost'"
                color="neutral"
                class="rounded-l-full rounded-r-none px-3"
                @click="viewMode = 'month'"
              >
                Month Flow
              </UButton>
            </UTooltip>
            <UTooltip text="Each week occupies its own row">
              <UButton
                :variant="viewMode === 'week' ? 'solid' : 'ghost'"
                color="neutral"
                class="rounded-r-full rounded-l-none px-3"
                @click="viewMode = 'week'"
              >
                Week Rows
              </UButton>
            </UTooltip>
          </UButtonGroup>
        </div>
      </section>

      <div class="my-4 border-t border-default/60" />

      <!-- Year selector (UI only) -->
      <section class="space-y-2">
        <h4 class="text-sm font-medium text-muted-foreground">Year</h4>
        <USelect
          v-model="selectedYear"
          :items="years"
          option-attribute="label"
          value-attribute="value"
          class="w-40"
        />
      </section>

      <div class="my-4 border-t border-default/60" />

      <!-- Edit specific day (UI only) -->
      <section class="space-y-2">
        <h4 class="text-sm font-medium text-muted-foreground">Edit Specific Day</h4>
        <div class="flex items-center gap-2">
          <UInput v-model="specificDay" type="date" class="w-48" />
          <UButton color="primary" variant="soft" disabled>Open Day</UButton>
        </div>
      </section>
    </template>
  </USlideover>
</template>
