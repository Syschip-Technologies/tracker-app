import { appDataSchema } from '~~/lib/domain/appData';
import { homePayloadSchema } from '~~/lib/domain/home';

export async function useHomePageData(forDate: string) {
  const requestFetch = useRequestFetch();
  const homeData = useHomeData();
  const journalData = useJournalData();

  const result = await useAsyncData(
    `page:home:${forDate}`,
    async (_nuxtApp, { signal }) => {
      const [homeResponse, journalResponse] = await Promise.all([
        requestFetch('/api/home', {
          query: { forDate },
          signal
        }),
        requestFetch('/api/app-data', {
          query: { from: forDate, to: forDate },
          signal
        })
      ]);

      return {
        home: homePayloadSchema.parse(homeResponse),
        journal: appDataSchema.parse(journalResponse)
      };
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;

    homeData.setPayload(result.data.value.home);
    journalData.applyFetchedData(result.data.value.journal, {
      range: { from: forDate, to: forDate }
    });
  });

  return result;
}
