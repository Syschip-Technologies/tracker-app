import type { Ref } from 'vue';
import { z } from 'zod';
import { habitSchema } from '~~/lib/domain/habits';

const habitsListSchema = z.array(habitSchema);

export function useHabitsPageData(todayKey: string, weekStartsOn: Readonly<Ref<number>>) {
  const requestFetch = useRequestFetch();
  const habitsApi = useHabitsApi();

  const result = useAsyncData(
    computed(() => `page:habits:${todayKey}:${weekStartsOn.value}`),
    async (_nuxtApp, { signal }) => {
      const cachedHabits = habitsApi.items.value ?? [];

      const canUseWarmCache = import.meta.client && !_nuxtApp.isHydrating;
      if (canUseWarmCache && cachedHabits.length > 0) {
        const warmed = { habits: cachedHabits };
        habitsApi.setItems(warmed.habits, { persistCache: false });
        return warmed;
      }

      const habits = habitsListSchema.parse(
        await requestFetch('/api/habits', { signal })
      );
      const resolved = { habits };
      habitsApi.setItems(resolved.habits, { persistCache: false });
      return resolved;
    },
    {
      dedupe: 'defer',
      lazy: true,
      watch: [weekStartsOn]
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;

    habitsApi.setItems(result.data.value.habits);
  });

  return result;
}
