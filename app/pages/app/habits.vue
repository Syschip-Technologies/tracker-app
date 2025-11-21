<script setup lang="ts">
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import type { HabitV2 } from '~~/lib/domain/habits';
import { getHabitDayTileState, type HabitTileState } from '~~/lib/domain/habitProgress';

definePageMeta({ appView: 'habits' });

const habitsManager = useHabitsManager();
const { items: habits } = useHabitsApi();
const { map: entryMap, byDate, fetchEntries, upsertLocal } = useHabitEntries();

const toKey = (d: Date) => d.toISOString().slice(0, 10);
const days = computed(() => {
  const list: string[] = [];
  const now = new Date();
  for (let i = 0; i < 14; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    list.unshift(toKey(d));
  }
  return list;
});

const todayKey = computed(() => toKey(new Date()));

const loading = ref(false);
const modalOpen = ref(false);
const modalHabit = ref<any | null>(null);
const modalDate = ref<string | null>(null);

onMounted(async () => {
  loading.value = true;
  await habitsManager.open();
  const ids = (habits.value || []).map(h => h.id);
  if (ids.length) await fetchEntries(ids, { from: days.value[0], to: days.value[days.value.length - 1] });
  loading.value = false;
});

watch(days, async () => {
  const ids = (habits.value || []).map(h => h.id);
  if (ids.length) await fetchEntries(ids, { from: days.value[0], to: days.value[days.value.length - 1] });
});

const tileStateFor = (habit: HabitV2, date: string): HabitTileState => {
  const entry = byDate.value[date]?.[habit.id];
  return getHabitDayTileState(habit, entry, date, todayKey.value);
};

const colorClass = (state: HabitTileState) => {
  if (state.color === 'success') return 'bg-green-500/80 border-green-600';
  if (state.color === 'warning') return 'bg-amber-400/70 border-amber-500';
  if (state.color === 'error') return 'bg-red-500/80 border-red-600';
  return 'bg-transparent border-default/60';
};

function openModal(habit: HabitV2, date: string) {
  modalHabit.value = habit;
  modalDate.value = date;
  modalOpen.value = true;
}

function handleSaved() {
  // Entries map is already updated via upsertLocal in HabitDayModal.
}
</script>

<template>
  <section class="-mt-6 pb-6 sm:-mt-8">
    <div v-if="loading" class="px-4 sm:px-6 lg:px-8 py-8 text-sm text-muted">
      Loading habits…
    </div>

    <div v-else class="-mx-3 sm:-mx-8 lg:-mx-12">
      <div
        class="overflow-x-auto"
      >
        <div
          class="min-w-max grid"
          :style="{ gridTemplateColumns: `220px repeat(${days.length}, 1fr) 140px` }"
        >
        <!-- Header row -->
        <div
          class="flex flex-col justify-end pr-4 pb-2 sticky left-0 z-20 bg-default/95 backdrop-blur border-r border-default/60"
        >
          <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            Habit
          </div>
        </div>
        <div
          v-for="d in days"
          :key="d"
          class="text-center px-1 pb-2 border-b border-default/40"
        >
          <div class="text-[11px] text-muted">
            {{ new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }) }}
          </div>
          <div class="text-sm font-semibold text-default">
            {{ new Date(d + 'T00:00:00').getDate() }}
          </div>
        </div>
        <div
          class="flex items-end justify-end pl-3 pb-2 sticky right-0 z-20 bg-default/95 backdrop-blur border-l border-default/60"
        >
          <span class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            Actions
          </span>
        </div>

          <!-- Habits rows -->
          <template v-for="habit in habits" :key="habit.id">
            <!-- Left info -->
            <div
              class="border-t border-default/40 py-3 pr-4 sticky left-0 z-10 bg-default/90 backdrop-blur border-r border-default/60"
            >
              <div class="text-sm font-semibold text-default leading-snug break-words">
                {{ habit.title }}
              </div>
              <div class="text-xs text-muted mt-1 leading-snug">
                <template
                  v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig.boolean"
                >
                  {{ habit.currentConfig.direction === 'at-most' ? 'Limit to' : 'At least' }} ·
                  {{ habit.currentConfig.boolean.count }} time(s) every
                  {{ habit.currentConfig.boolean.interval }} {{ habit.currentConfig.boolean.unit }}
                </template>
                <template
                  v-else-if="habit.currentConfig?.trackingMode === 'measured' && habit.currentConfig.measured"
                >
                  {{ habit.currentConfig.direction === 'at-most' ? 'Limit to' : 'At least' }}
                  <span v-if="habit.currentConfig.measured.goalValue">
                    {{ ' ' }}
                    {{ habit.currentConfig.measured.goalValue }}
                    {{ ' ' }}
                    {{ habit.currentConfig.measured.goalUnit || habit.currentConfig.measured.unit }}
                  </span>
                  · Every
                  {{ habit.currentConfig.measured.cadenceInterval }}
                  {{ habit.currentConfig.measured.cadenceUnit }}
                </template>
              </div>
            </div>

            <!-- Tiles -->
            <div
              v-for="d in days"
              :key="d + habit.id"
              class="border-t border-default/40 py-3 flex items-center justify-center"
            >
              <button
                class="h-9 w-9 rounded-md border transition-colors flex items-center justify-center relative"
                :class="colorClass(tileStateFor(habit, d))"
                @click="openModal(habit, d)"
              >
                <span
                  v-if="tileStateFor(habit, d).badge"
                  class="text-[11px] font-semibold text-default"
                >
                  {{ tileStateFor(habit, d).badge }}
                </span>
              </button>
            </div>

            <!-- Right actions -->
            <div
              class="border-t border-default/40 py-3 pl-3 flex items-center gap-2 sticky right-0 z-10 bg-default/90 backdrop-blur border-l border-default/60"
            >
              <UButton size="sm" color="primary" @click="openModal(habit, toKey(new Date()))">
                Log Day
              </UButton>
              <UDropdownMenu :items="[[{ label: 'Show chart (coming soon)', disabled: true }]]">
                <UButton
                  icon="i-lucide-more-vertical"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                />
              </UDropdownMenu>
            </div>
          </template>
        </div>
      </div>
    </div>

    <HabitDayModal
      v-model:open="modalOpen"
      :habit="modalHabit"
      :date="modalDate"
      @saved="handleSaved"
    />
  </section>
</template>
