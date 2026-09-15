export function useStoryPageData() {
  const storyData = useStoryData();

  const result = useAsyncData(
    'page:story',
    async (_nuxtApp, { signal }) => {
      if (signal.aborted) return null;
      return await storyData.load({ silent: storyData.dataReady.value });
    },
    {
      dedupe: 'defer',
      lazy: true
    }
  );

  return result;
}
