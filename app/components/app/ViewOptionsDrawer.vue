<script setup lang="ts">
import { ref, computed } from 'vue';
import { todayKey } from '~/utils/dates';
import { useViewTab } from '~/composables/useViewTab';
import { useHabitsManager } from '~/composables/useHabitsManager';

const isOpen = defineModel<boolean>('open', { default: false });

const props = defineProps<{
  onOpenDay?: (dateKey: string) => void;
}>();

const currentYear = new Date().getFullYear();
const years = [currentYear - 1, currentYear, currentYear + 1].map(y => ({ label: String(y), value: y }));
const selectedYear = ref<number>(years.find(y => y.value === currentYear)?.value ?? currentYear);

const specificDay = ref<string>('');
const maxDate = todayKey();

const canOpenDay = computed(() => specificDay.value.trim().length > 0);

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
      <div v-if="isDiaryTab" class="space-y-4">
        <!-- Year selector (UI only) -->
        <section class="space-y-2">
          <h4 class="text-sm font-medium text-muted-foreground">Year</h4>
          <USelect
            v-model="selectedYear"
            :items="years"
            option-attribute="label"
            value-attribute="value"
            size="sm"
            class="w-full"
          />
        </section>

        <div class="my-4 border-t border-default/60" />

        <!-- Go to specific day -->
        <section class="space-y-2">
          <h4 class="text-sm font-medium text-muted-foreground">Go to Day</h4>
          <div class="flex items-center gap-2">
            <UInput
              v-model="specificDay"
              type="date"
              size="sm"
              class="w-full"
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
        <section class="space-y-3">
          <h4 class="text-sm font-medium text-muted-foreground">Habits</h4>
          <p class="text-sm text-muted">
            Launch the Habit Manager to organize active and archived habits.
          </p>
          <UButton
            color="primary"
            variant="soft"
            size="sm"
            icon="i-lucide-list-checks"
            block
            @click="handleEditHabits"
          >
            Edit Habits
          </UButton>
        </section>
      </div>
    </template>
  </USlideover>
</template>
