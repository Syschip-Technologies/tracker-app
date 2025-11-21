<script setup lang="ts">
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import type { HabitV2 } from '~~/lib/domain/habits';
import { getHabitDayTileState, type HabitTileState } from '~~/lib/domain/habitProgress';

definePageMeta({ appView: 'habits' });

const habitsManager = useHabitsManager();
const { items: habits } = useHabitsApi();
const { map: entryMap, byDate, fetchEntries, upsertLocal } = useHabitEntries();

const normalizeDirection = (dir: any): 'at-least' | 'at-most' => {
  const d = String(dir || '').toLowerCase().replace(/_/g, '-').trim();
  if (['at-most', 'most', 'max', 'maximum', '<='].includes(d)) return 'at-most';
  return 'at-least';
};

const formatBooleanFrequency = (cfg: any) => {
  if (!cfg) return '';
  const count = Number(cfg.count || 0);
  const interval = Number(cfg.interval || 1);
  const unit = String(cfg.unit || 'day');
  const timesLabel = count === 1 ? 'time' : 'times';
  const periodUnit = interval === 1 ? unit : `${interval} ${unit}s`;
  return `${count} ${timesLabel} every ${periodUnit}`;
};

const formatMeasuredGoal = (cfg: any, dir: any) => {
  if (!cfg) return '';
  const direction = normalizeDirection(dir);
  const dirText = direction === 'at-least' ? 'At least' : 'At most';

  if (cfg.category === 'time') {
    if (cfg.goalValue != null && (cfg.goalUnit || cfg.unit)) {
      return `${dirText} ${cfg.goalValue} ${(cfg.goalUnit || cfg.unit)}`;
    }
    if (cfg.goalParts) {
      const hh = cfg.goalParts.hh ?? 0;
      const mm = cfg.goalParts.mm ?? 0;
      const ss = cfg.goalParts.ss ?? 0;
      const fmt = (cfg.timeFormat || '').toLowerCase();
      const rendered =
        fmt === 'hh:mm:ss'
          ? `${hh}h ${mm}m ${ss}s`
          : fmt === 'hh:mm'
            ? `${hh}h ${mm}m`
            : fmt === 'mm:ss'
              ? `${mm}m ${ss}s`
              : `${hh}h ${mm}m ${ss}s`;
      return `${dirText} ${rendered}`;
    }
  }

  if (cfg.goalValue != null && (cfg.goalUnit || cfg.unit)) {
    return `${dirText} ${cfg.goalValue} ${(cfg.goalUnit || cfg.unit)}`;
  }

  if (cfg.category === 'count' && cfg.everyCount) {
    const label = cfg.everyCount === 1 ? (cfg.countLabelSingular || 'time') : (cfg.countLabelPlural || 'times');
    const periodUnit = cfg.cadenceInterval === 1 ? cfg.cadenceUnit : `${cfg.cadenceInterval} ${cfg.cadenceUnit}s`;
    return `${cfg.everyCount} ${label} / ${periodUnit}`;
  }

  return `${dirText} ${cfg.category}`;
};

const formatMeasuredCadence = (cfg: any) => {
  if (!cfg) return '';
  const interval = Number(cfg.cadenceInterval || 1);
  const unit = String(cfg.cadenceUnit || 'day');
  const unitLabel = interval === 1 ? unit : `${interval} ${unit}s`;
  return `Every ${unitLabel}`;
};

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
      <div class="overflow-x-auto">
        <div
          class="min-w-max grid"
          :style="{ gridTemplateColumns: `auto repeat(${days.length}, minmax(0,1fr))` }"
        >
          <!-- Header row -->
          <div
            class="flex flex-col justify-end pr-4 pb-2 sticky left-0 z-20 bg-default/95 backdrop-blur border-r border-default/60"
          />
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

          <!-- Habits rows -->
          <template v-for="habit in habits" :key="habit.id">
            <!-- Info + actions (sticky) -->
            <div
              class="border-t border-default/40 py-3 pr-4 sticky left-0 z-10 bg-default/90 backdrop-blur border-r border-default/60"
            >
              <div class="flex items-stretch gap-3">
                <div class="min-w-0 flex-1">
                  <div class="text-sm font-semibold text-default leading-snug break-words">
                    {{ habit.title }}
                  </div>
                  <div class="mt-1 text-xs text-muted flex flex-wrap items-center gap-2 leading-snug">
                    <template
                      v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig.boolean"
                    >
                      <span>
                        {{ normalizeDirection(habit.currentConfig.direction) === 'at-most' ? 'Limit to' : 'At least' }}
                      </span>
                      <span>·</span>
                      <span>
                        {{ formatBooleanFrequency(habit.currentConfig.boolean) }}
                      </span>
                    </template>
                    <template
                      v-else-if="habit.currentConfig?.trackingMode === 'measured' && habit.currentConfig.measured"
                    >
                      <span>
                        {{ formatMeasuredGoal(habit.currentConfig.measured, habit.currentConfig.direction) }}
                      </span>
                      <span>·</span>
                      <span>
                        {{ formatMeasuredCadence(habit.currentConfig.measured) }}
                      </span>
                    </template>
                  </div>
                </div>

                <div class="flex flex-col items-end justify-center gap-1 shrink-0 w-[88px]">
                  <UButton
                    size="xs"
                    color="primary"
                    class="flex flex-col items-center justify-center leading-tight px-2 py-1"
                    @click="openModal(habit, toKey(new Date()))"
                  >
                    <span>Log</span>
                    <span>Today</span>
                  </UButton>
                  <UDropdownMenu :items="[[{ label: 'Show chart (coming soon)', disabled: true }]]">
                    <UButton
                      icon="i-lucide-more-vertical"
                      color="neutral"
                      variant="ghost"
                      size="xs"
                    />
                  </UDropdownMenu>
                </div>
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
