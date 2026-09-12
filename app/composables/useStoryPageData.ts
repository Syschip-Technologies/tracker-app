import type { Ref } from 'vue';
export function useStoryPageData(storyBirthDate: Readonly<Ref<string | null>>) {
  const storyData = useStoryData();

  const result = useAsyncData(
    computed(() => storyBirthDate.value ? `page:story:${storyBirthDate.value}` : 'page:story:setup'),
    async (_nuxtApp, { signal }) => {
      if (!storyBirthDate.value) {
        return null;
      }

      if (signal.aborted) return null;
      return await storyData.load({ silent: storyData.dataReady.value });
    },
    {
      dedupe: 'defer',
      lazy: true,
      watch: [storyBirthDate]
    }
  );

  return result;
}
