import type { Ref } from 'vue';
import { storyPayloadSchema } from '~~/lib/domain/story';

export function useStoryPageData(storyBirthDate: Readonly<Ref<string | null>>) {
  const storyData = useStoryData();

  const result = useAsyncData(
    computed(() => storyBirthDate.value ? `page:story:${storyBirthDate.value}` : 'page:story:setup'),
    async (_nuxtApp, { signal }) => {
      if (!storyBirthDate.value) {
        return null;
      }

      await storyData.load({
        silent: _nuxtApp.isHydrating || import.meta.client
      });

      return storyPayloadSchema.parse({
        phases: storyData.phases.value,
        events: storyData.events.value,
        plans: storyData.plans.value
      });
    },
    {
      dedupe: 'defer',
      lazy: true,
      watch: [storyBirthDate]
    }
  );

  return result;
}
