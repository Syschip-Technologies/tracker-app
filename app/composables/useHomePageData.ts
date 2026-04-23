import { homePayloadSchema } from '~~/lib/domain/home';

export function useHomePageData(forDate: string) {
  const requestFetch = useRequestFetch();
  const homeData = useHomeData();

  const result = useAsyncData(
    `page:home:${forDate}`,
    async (_nuxtApp, { signal }) => {
      const homeResponse = await requestFetch('/api/home', {
        query: { forDate },
        signal
      });

      const resolved = homePayloadSchema.parse(homeResponse);
      homeData.setPayload(resolved);
      return resolved;
    },
    {
      dedupe: 'defer'
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;

    homeData.setPayload(result.data.value);
  });

  return result;
}
