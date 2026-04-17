import type { Ref } from 'vue';
import { z } from 'zod';
import { habitEntrySchema, habitSchema } from '~~/lib/domain/habits';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

const habitsListSchema = z.array(habitSchema);
const habitEntriesMapSchema = z.record(z.string(), z.array(habitEntrySchema));

export async function useHabitsPageData(todayKey: string, weekStartsOn: Readonly<Ref<number>>) {
  const requestFetch = useRequestFetch();
  const habitsApi = useHabitsApi();
  const habitEntries = useHabitEntries();

  const result = await useAsyncData(
    computed(() => `page:habits:${todayKey}:${weekStartsOn.value}`),
    async (_nuxtApp, { signal }) => {
      const habits = habitsListSchema.parse(
        await requestFetch('/api/habits', { signal })
      );
      const requests = buildHabitEntryPreloadRequests(habits, todayKey, weekStartsOn.value);
      const entriesByHabit: Record<string, z.infer<typeof habitEntrySchema>[]> = {};

      if (requests.length) {
        const responses = await Promise.all(
          requests.map(async (request) => {
            const response = habitEntriesMapSchema.parse(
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

            return {
              request,
              response
            };
          })
        );

        for (const { response } of responses) {
          for (const [habitId, entries] of Object.entries(response)) {
            entriesByHabit[habitId] = entries;
          }
        }
      }

      return {
        habits,
        requests,
        entriesByHabit
      };
    },
    {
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
