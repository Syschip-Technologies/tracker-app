import type { Ref } from 'vue';
import { storyPayloadSchema } from '~~/lib/domain/story';

export function useStoryPageData(storyBirthDate: Readonly<Ref<string | null>>) {
  const requestFetch = useRequestFetch();
  const storyData = useStoryData();

  const result = useAsyncData(
    computed(() => storyBirthDate.value ? `page:story:${storyBirthDate.value}` : 'page:story:setup'),
    async (_nuxtApp, { signal }) => {
      if (!storyBirthDate.value) {
        return null;
      }

      const resolved = storyPayloadSchema.parse(
        await requestFetch('/api/story', { signal })
      );
      storyData.setPayload(resolved);
      return resolved;
    },
    {
      dedupe: 'defer',
      lazy: true,
      watch: [storyBirthDate]
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;
    storyData.setPayload(result.data.value);
  });

  return result;
}
