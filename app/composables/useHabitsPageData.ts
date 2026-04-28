import type { Ref } from 'vue';
import { z } from 'zod';
import { habitEntrySchema, habitSchema } from '~~/lib/domain/habits';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

const habitsListSchema = z.array(habitSchema);
const habitEntriesResponseSchema = z.record(z.string(), z.array(habitEntrySchema));

export function useHabitsPageData(todayKey: string, weekStartsOn: Readonly<Ref<number>>) {
  const requestFetch = useRequestFetch();
  const habitsApi = useHabitsApi();
  const habitEntries = useHabitEntries();

  const result = useAsyncData(
    computed(() => `page:habits:${todayKey}:${weekStartsOn.value}`),
    async (_nuxtApp, { signal }) => {
      const requestStartedAt = Date.now();
      const cachedHabits = habitsApi.items.value ?? [];
      const canUseWarmCache = import.meta.client && !_nuxtApp.isHydrating;

      const habits = canUseWarmCache && cachedHabits.length > 0
        ? cachedHabits
        : habitsListSchema.parse(
            await requestFetch('/api/habits', { signal })
          );
      const appliedHabits = habitsApi.setItemsFromSnapshot(habits, {
        persistCache: false,
        requestStartedAt
      });
      const habitsForEntries = appliedHabits ? habits : (habitsApi.items.value ?? habits);

      const requests = buildHabitEntryPreloadRequests(habitsForEntries, todayKey, weekStartsOn.value);
      const entriesWarm = requests.length === 0 || habitEntries.areRangesLoaded(requests);

      if (!entriesWarm) {
        const responses = await Promise.all(
          requests.map(async (request) => {
            const payload = habitEntriesResponseSchema.parse(
              await requestFetch('/api/habits/entries', {
                method: 'POST',
                body: {
                  habitIds: request.ids,
                  from: request.from,
                  to: request.to
                },
                signal
              })
            );
            return { request, payload };
          })
        );

        for (const response of responses) {
          habitEntries.setEntries(response.payload, {
            requests: [response.request]
          });
        }
      }

      return { habits: habitsForEntries };
    },
    {
      dedupe: 'defer',
      watch: [weekStartsOn]
    }
  );

  return result;
}
