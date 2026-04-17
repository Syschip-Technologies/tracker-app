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

      return storyPayloadSchema.parse(
        await requestFetch('/api/story', { signal })
      );
    },
    {
      lazy: true,
      dedupe: 'defer',
      watch: [storyBirthDate]
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;
    storyData.setPayload(result.data.value);
  });

  return result;
}
