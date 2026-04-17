import type { Ref } from 'vue';
import { z } from 'zod';
import { appDataSchema } from '~~/lib/domain/appData';

const journalMetaSchema = z.object({
  earliestDate: z.string().nullable(),
  yearsWithEntries: z.array(z.number())
});

export function useJournalPageData(range: Readonly<Ref<{ from: string; to: string }>>) {
  const requestFetch = useRequestFetch();
  const journalData = useJournalData();

  const result = useAsyncData(
    computed(() => `page:journal:${range.value.from}:${range.value.to}`),
    async (_nuxtApp, { signal }) => {
      const currentRange = range.value;
      const [metaResponse, appDataResponse] = await Promise.all([
        requestFetch('/api/journal/meta', { signal }),
        requestFetch('/api/app-data', {
          query: currentRange,
          signal
        })
      ]);

      return {
        meta: journalMetaSchema.parse(metaResponse),
        appData: appDataSchema.parse(appDataResponse),
        range: currentRange
      };
    },
    {
      lazy: true,
      dedupe: 'defer',
      watch: [range]
    }
  );

  watchEffect(() => {
    if (!result.data.value) return;

    journalData.setMetaData(result.data.value.meta);
    journalData.applyFetchedData(result.data.value.appData, {
      range: result.data.value.range
    });
  });

  return result;
}
