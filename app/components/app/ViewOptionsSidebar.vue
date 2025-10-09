<script setup lang="ts">
import { ref, computed } from 'vue';
import { todayKey } from '~/utils/dates';
import { useViewTab } from '~/composables/useViewTab';
import { useHabitsManager } from '~/composables/useHabitsManager';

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

const { tab } = useViewTab();
const isDiaryTab = computed(() => tab.value === 'diary');
const isHabitsTab = computed(() => tab.value === 'habits');

const { open: openHabitsManager } = useHabitsManager();

const handleEditHabits = () => {
  openHabitsManager();
};

const handleOpenDay = () => {
  if (!canOpenDay.value) {
    return;
  }

  const target = specificDay.value;

  if (props.onOpenDay) {
    props.onOpenDay(target);
  }

  if (import.meta.client) {
    window.dispatchEvent(new CustomEvent('diary:go-to-day', { detail: target }));
  }

  specificDay.value = '';
};
</script>

<template>
  <aside
    :class="[
      'fixed left-0 top-[64px] h-[calc(100vh-64px)] bg-default/95 backdrop-blur-sm border-r border-default/60',
      'dark:bg-default/98 dark:border-white/10',
      'transition-all duration-300 ease-in-out z-40 overflow-hidden',
      isOpen ? 'w-48' : 'w-0'
    ]"
  >
    <!-- Content wrapper with padding, only visible when open -->
    <div
      :class="[
        'h-full flex flex-col transition-opacity duration-300',
        isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
      ]"
    >
      <!-- Scrollable body -->
      <div class="flex-1 overflow-y-auto px-4 py-4">
        <div v-if="isDiaryTab" class="space-y-6">
          <!-- Year selector (UI only) -->
          <section class="space-y-2">
            <h4 class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Year</h4>
            <USelect
              v-model="selectedYear"
              :items="years"
              option-attribute="label"
              value-attribute="value"
              size="sm"
              class="w-full"
            />
          </section>

          <div class="border-t border-default/60 dark:border-white/5" />

          <!-- Go to specific day -->
          <section class="space-y-2">
            <h4 class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Go to Day</h4>
            <div class="flex items-center gap-2">
              <UInput
                v-model="specificDay"
                type="date"
                size="sm"
                class="flex-1"
                :max="maxDate"
              />
              <UButton
                color="primary"
                variant="soft"
                size="sm"
                icon="i-lucide-arrow-right"
                :disabled="!canOpenDay"
                aria-label="Go to selected day"
                @click="handleOpenDay"
              />
            </div>
          </section>
        </div>

        <div v-else-if="isHabitsTab" class="space-y-4">
          <section class="space-y-2">
            <h4 class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Habits</h4>
            <UButton
              color="primary"
              variant="soft"
              icon="i-lucide-list-checks"
              class="w-full justify-center"
              @click="handleEditHabits"
            >
              Edit Habits
            </UButton>
          </section>
        </div>
      </div>
    </div>
  </aside>
</template>
