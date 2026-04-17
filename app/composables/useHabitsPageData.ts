import type { Ref } from 'vue';
import { z } from 'zod';
import { habitEntrySchema, habitSchema } from '~~/lib/domain/habits';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

const habitsListSchema = z.array(habitSchema);

export function useHabitsPageData(todayKey: string, weekStartsOn: Readonly<Ref<number>>) {
  const requestFetch = useRequestFetch();
  const habitsApi = useHabitsApi();
  const habitEntries = useHabitEntries();

  const result = useAsyncData(
    computed(() => `page:habits:${todayKey}:${weekStartsOn.value}`),
    async (_nuxtApp, { signal }) => {
      const cachedHabits = habitsApi.items.value ?? [];
      const cachedRequests = buildHabitEntryPreloadRequests(cachedHabits, todayKey, weekStartsOn.value);

      const canUseWarmCache = import.meta.client && !_nuxtApp.isHydrating;
      if (canUseWarmCache && cachedHabits.length > 0 && habitEntries.areRangesLoaded(cachedRequests)) {
        const entriesByHabit: Record<string, z.infer<typeof habitEntrySchema>[]> = {};
        for (const habit of cachedHabits) {
          entriesByHabit[habit.id] = habitEntries.map.value[habit.id] ?? [];
        }

        return {
          habits: cachedHabits,
          requests: cachedRequests,
          entriesByHabit
        };
      }

      const habits = habitsListSchema.parse(
        await requestFetch('/api/habits', { signal })
      );
      const requests = buildHabitEntryPreloadRequests(habits, todayKey, weekStartsOn.value);
      const entriesByHabit: Record<string, z.infer<typeof habitEntrySchema>[]> = {};
      for (const habit of habits) {
        entriesByHabit[habit.id] = habitEntries.map.value[habit.id] ?? [];
      }

      return {
        habits,
        requests,
        entriesByHabit
      };
    },
    {
      lazy: true,
      dedupe: 'defer',
      watch: [weekStartsOn]
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;

    habitsApi.setItems(result.data.value.habits);
    habitEntries.setEntries(result.data.value.entriesByHabit, {
      requests: result.data.value.requests
    });
  });

  return result;
}
