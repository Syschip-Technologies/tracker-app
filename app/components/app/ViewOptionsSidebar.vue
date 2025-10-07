<script setup lang="ts">
import { ref, computed } from 'vue';
import { todayKey } from '~/utils/dates';

const isOpen = defineModel<boolean>('open', { default: false });

const props = defineProps<{
  onOpenDay?: (dateKey: string) => void;
}>();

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
  <aside
    :class="[
      'fixed left-0 top-[64px] h-[calc(100vh-64px)] bg-default/95 backdrop-blur-sm border-r border-default/60',
      'dark:bg-default/98 dark:border-white/10',
      'transition-all duration-300 ease-in-out z-40 overflow-hidden',
      isOpen ? 'w-64' : 'w-0'
    ]"
  >
    <!-- Content wrapper with padding, only visible when open -->
    <div
      :class="[
        'h-full flex flex-col transition-opacity duration-300',
        isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
      ]"
    >
      <!-- Header with title -->
      <div class="flex-shrink-0 px-4 py-3 border-b border-default/60 dark:border-white/10 flex items-center gap-3">
        <h3 class="text-base font-semibold flex-1">View Options</h3>
      </div>

      <!-- Scrollable body -->
      <div class="flex-1 overflow-y-auto px-4 py-4 space-y-6">
        <!-- Year selector (UI only) -->
        <section class="space-y-2">
          <h4 class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Year</h4>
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
          <h4 class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Edit Day</h4>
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
              icon="i-lucide-corner-down-right"
              :disabled="!canOpenDay"
              aria-label="Open day editor"
              @click="handleOpenDay"
            />
          </div>
        </section>
      </div>
    </div>
  </aside>
</template>
