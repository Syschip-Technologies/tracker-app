import type { Ref } from 'vue';
import { storyPayloadSchema } from '~~/lib/domain/story';

export function useStoryPageData(storyBirthDate: Readonly<Ref<string | null>>) {
  const appApi = useAppApi();
  const storyData = useStoryData();

  const result = useAsyncData(
    computed(() => storyBirthDate.value ? `page:story:${storyBirthDate.value}` : 'page:story:setup'),
    async (_nuxtApp, { signal }) => {
      if (!storyBirthDate.value) {
        return null;
      }

      const payload = await appApi.fetchApi('/api/story', { signal });
      return storyPayloadSchema.parse(payload ?? {});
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
