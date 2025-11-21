<script setup lang="ts">
import HabitDayModal from '~/components/habits/HabitDayModal.vue';

definePageMeta({ appView: 'habits' });

const habitsManager = useHabitsManager();
const { items: habits, refresh } = useHabitsApi();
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

const statusFor = (habit: any, date: string) => {
  const entry = byDate.value[date]?.[habit.id];
  const cfg = habit.currentConfig;
  if (!cfg) return { color: 'neutral', badge: null, fill: 0 };
  const direction = cfg.direction || 'at-least';
  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    const val = entry?.valueCount ?? 0;
    const goal = cfg.boolean.count || 1;
    if (direction === 'at-least') {
      if (val <= 0) return { color: 'error', badge: '0' };
      if (val < goal) return { color: 'warning', badge: String(val) };
      return { color: 'success', badge: String(val) };
    } else {
      if (val <= goal) return { color: 'success', badge: String(val) };
      return { color: 'error', badge: String(val) };
    }
  }
  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const val = entry?.valueNumber ?? 0;
    const goal = cfg.measured.goalValue ?? 0;
    if (direction === 'at-least') {
      if (val === 0) return { color: 'error' };
      if (val < goal) return { color: 'warning', fill: Math.min(1, val / (goal || 1)) };
      return { color: 'success', fill: 1 };
    } else {
      if (val <= goal) return { color: 'success', fill: 1 };
      return { color: 'error', fill: 1 };
    }
  }
  return { color: 'neutral' };
};

const colorClass = (state: any) => {
  if (state.color === 'success') return 'bg-green-500/80 border-green-600';
  if (state.color === 'warning') return 'bg-amber-400/70 border-amber-500';
  if (state.color === 'error') return 'bg-red-500/80 border-red-600';
  return 'bg-transparent border-default/60';
};

function openModal(habit: any, date: string) {
  modalHabit.value = habit;
  modalDate.value = date;
  modalOpen.value = true;
}

function handleSaved() {
  // refresh entries after save
  const ids = (habits.value || []).map(h => h.id);
  if (ids.length) fetchEntries(ids, { from: days.value[0], to: days.value[days.value.length - 1] });
}
</script>

<template>
  <section class="px-4 sm:px-8 lg:px-12 py-6">
    <div class="text-lg font-semibold text-default mb-4">Habits</div>
    <div v-if="loading" class="text-sm text-muted">Loading...</div>

    <div v-else class="overflow-x-auto">
      <div class="grid" :style="{ gridTemplateColumns: `220px repeat(${days.length}, 1fr) 140px` }">
        <!-- Header row -->
        <div class="flex flex-col items-start pr-4">
          <div class="text-xs text-muted">Habit</div>
        </div>
        <div v-for="d in days" :key="d" class="text-center px-1">
          <div class="text-xs text-muted">{{ new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }) }}</div>
          <div class="text-sm font-semibold text-default">{{ new Date(d + 'T00:00:00').getDate() }}</div>
        </div>
        <div></div>

        <!-- Habits rows -->
        <template v-for="habit in habits" :key="habit.id">
          <!-- Left info -->
          <div class="border-t border-default/40 py-3 pr-4">
            <div class="text-sm font-semibold text-default leading-snug break-words">{{ habit.title }}</div>
            <div class="text-xs text-muted mt-1 leading-snug">
              <template v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig.boolean">
                {{ habit.currentConfig.direction === 'at-most' ? 'Limit to' : 'At least' }} ·
                {{ habit.currentConfig.boolean.count }} time(s) every {{ habit.currentConfig.boolean.interval }} {{ habit.currentConfig.boolean.unit }}
              </template>
              <template v-else-if="habit.currentConfig?.trackingMode === 'measured' && habit.currentConfig.measured">
                {{ habit.currentConfig.direction === 'at-most' ? 'Limit to' : 'At least' }}
                <span v-if="habit.currentConfig.measured.goalValue"> {{ habit.currentConfig.measured.goalValue }} {{ habit.currentConfig.measured.goalUnit || habit.currentConfig.measured.unit }} </span>
                · Every {{ habit.currentConfig.measured.cadenceInterval }} {{ habit.currentConfig.measured.cadenceUnit }}
              </template>
            </div>
          </div>

          <!-- Tiles -->
          <div v-for="d in days" :key="d + habit.id" class="border-t border-default/40 py-3 flex items-center justify-center">
            <button
              class="h-10 w-10 rounded-md border transition-colors flex items-center justify-center relative"
              :class="colorClass(statusFor(habit, d))"
              @click="openModal(habit, d)"
            >
              <span v-if="statusFor(habit, d).badge" class="text-[11px] font-semibold text-default">{{ statusFor(habit, d).badge }}</span>
            </button>
          </div>

          <!-- Right actions -->
          <div class="border-t border-default/40 py-3 pl-3 flex items-center gap-2">
            <UButton size="sm" color="primary" @click="openModal(habit, toKey(new Date()) )">Log Day</UButton>
            <UDropdownMenu :items="[[{ label: 'Show chart (coming soon)', disabled: true }]]">
              <UButton icon="i-lucide-more-vertical" color="neutral" variant="ghost" size="sm" />
            </UDropdownMenu>
          </div>
        </template>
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
