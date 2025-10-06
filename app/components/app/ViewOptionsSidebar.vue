<script setup lang="ts">
import { ref, computed } from 'vue';
import { todayKey } from '~/utils/dates';

const isOpen = defineModel<boolean>('open', { default: false });

const props = defineProps<{
  onOpenDay?: (dateKey: string) => void;
}>();

// UI-only state (no wiring yet)
type ViewMode = 'month' | 'week';
const viewMode = ref<ViewMode>('month');

// Placeholder year options (UI only)
const currentYear = new Date().getFullYear();
const years = [currentYear - 1, currentYear, currentYear + 1].map(y => ({ label: String(y), value: y }));
const selectedYear = ref<number>(years.find(y => y.value === currentYear)?.value ?? currentYear);

// Edit specific day
const specificDay = ref<string>('');
const maxDate = todayKey(); // Today's date in YYYY-MM-DD format

const canOpenDay = computed(() => {
  return specificDay.value.trim().length > 0;
});

const handleOpenDay = () => {
  if (canOpenDay.value && props.onOpenDay) {
    props.onOpenDay(specificDay.value);
    specificDay.value = ''; // Reset after opening
  }
};
</script>

<template>
  <!-- Fixed sidebar that pushes content when open -->
  <aside
    :class="[
      'fixed left-0 top-[64px] h-[calc(100vh-64px)] bg-default/95 backdrop-blur-sm border-r border-default/60',
      'dark:bg-default/98 dark:border-white/10',
      'transition-all duration-300 ease-in-out z-40 overflow-hidden',
      isOpen ? 'w-[240px]' : 'w-0'
    ]"
  >
    <!-- Content wrapper with padding, only visible when open -->
    <div
      :class="[
        'h-full flex flex-col transition-opacity duration-300',
        isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
      ]"
    >
      <!-- Header with title and collapse button -->
      <div class="flex-shrink-0 px-4 py-3 border-b border-default/60 dark:border-white/10 flex items-center gap-3">
        <h3 class="text-base font-semibold flex-1">View Options</h3>
        <UButton
          icon="i-lucide-chevron-left"
          variant="ghost"
          color="neutral"
          size="xs"
          aria-label="Collapse sidebar"
          @click="isOpen = false"
        />
      </div>

      <!-- Scrollable body -->
      <div class="flex-1 overflow-y-auto px-4 py-4 space-y-6">
        <!-- View toggle (UI only) -->
        <section class="space-y-2">
          <h4 class="text-xs font-medium text-muted-foreground uppercase tracking-wide">View Mode</h4>
          <div class="flex flex-col gap-1.5">
            <UTooltip text="Days 1→end with week dividers">
              <UButton
                :variant="viewMode === 'month' ? 'solid' : 'ghost'"
                color="neutral"
                size="xs"
                block
                class="justify-start"
                @click="viewMode = 'month'"
              >
                <template #leading>
                  <UIcon name="i-lucide-calendar-days" class="w-4 h-4" />
                </template>
                Month Flow
              </UButton>
            </UTooltip>
            <UTooltip text="Each week occupies its own row">
              <UButton
                :variant="viewMode === 'week' ? 'solid' : 'ghost'"
                color="neutral"
                size="xs"
                block
                class="justify-start"
                @click="viewMode = 'week'"
              >
                <template #leading>
                  <UIcon name="i-lucide-calendar-range" class="w-4 h-4" />
                </template>
                Week Rows
              </UButton>
            </UTooltip>
          </div>
        </section>

        <div class="border-t border-default/60 dark:border-white/5" />

        <!-- Year selector (UI only) -->
        <section class="space-y-2">
          <h4 class="text-xs font-medium text-muted-foreground uppercase tracking-wide">Year</h4>
          <USelect
            v-model="selectedYear"
            :items="years"
            option-attribute="label"
            value-attribute="value"
            size="xs"
            class="w-full"
          />
        </section>

        <div class="border-t border-default/60 dark:border-white/5" />

        <!-- Edit specific day (UI only) -->
        <section class="space-y-2">
          <h4 class="text-xs font-medium text-muted-foreground uppercase tracking-wide">Edit Day</h4>
          <div class="flex items-center gap-2">
            <UInput
              v-model="specificDay"
              type="date"
              size="xs"
              class="flex-1"
              :max="maxDate"
            />
            <UButton
              color="primary"
              variant="soft"
              size="xs"
              icon="i-lucide-arrow-right"
              :disabled="!canOpenDay"
              aria-label="Open Day"
              @click="handleOpenDay"
            />
          </div>
        </section>
      </div>
    </div>
  </aside>
</template>
