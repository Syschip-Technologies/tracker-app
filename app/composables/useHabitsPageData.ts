import type { Ref } from 'vue';
import { z } from 'zod';
import { habitEntrySchema, habitSchema } from '~~/lib/domain/habits';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

const habitsListSchema = z.array(habitSchema);
const habitEntriesResponseSchema = z.record(z.string(), z.array(habitEntrySchema));
type HabitEntryPreloadRequest = { ids: string[]; from: string; to: string };
type HabitEntryPreloadResponse = {
  request: HabitEntryPreloadRequest;
  payload: Record<string, z.infer<typeof habitEntrySchema>[]>;
};

export function useHabitsPageData(todayKey: string, weekStartsOn: Readonly<Ref<number>>) {
  const appApi = useAppApi();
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
            await appApi.fetchApi('/api/habits', { signal })
          );
      const habitsForEntries = canUseWarmCache && cachedHabits.length > 0 ? cachedHabits : habits;

      const requests = buildHabitEntryPreloadRequests(habitsForEntries, todayKey, weekStartsOn.value);
      const entriesWarm = requests.length === 0 || habitEntries.areRangesLoaded(requests);
      const entryResponses: HabitEntryPreloadResponse[] = [];

      if (!entriesWarm) {
        const responses = await Promise.all(
          requests.map(async (request) => {
            const payload = habitEntriesResponseSchema.parse(
              await appApi.fetchApi('/api/habits/entries', {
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
        entryResponses.push(...responses);
      }

      return { habits, requestStartedAt, entryResponses };
    },
    {
      dedupe: 'defer',
      watch: [weekStartsOn]
    }
  );

  watch(
    () => result.data.value,
    (next) => {
      if (!next) return;

      habitsApi.setItemsFromSnapshot(next.habits, {
        persistCache: false,
        requestStartedAt: next.requestStartedAt
      });

      for (const response of next.entryResponses) {
        habitEntries.setEntries(response.payload, {
          requests: [response.request],
          requestStartedAt: next.requestStartedAt
        });
      }
    },
    { immediate: true }
  );

  return result;
}
