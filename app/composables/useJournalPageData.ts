import type { Ref } from 'vue';
import { z } from 'zod';
import { appDataSchema } from '~~/lib/domain/appData';

const journalMetaSchema = z.object({
  earliestDate: z.string().nullable(),
  yearsWithEntries: z.array(z.number())
});

export function useJournalPageData(range: Readonly<Ref<{ from: string; to: string }>>) {
  const journalData = useJournalData();

  const result = useAsyncData(
    computed(() => `page:journal:${range.value.from}:${range.value.to}`),
    async (_nuxtApp, { signal }) => {
      const currentRange = range.value;
      await journalData.loadData({
        silent: _nuxtApp.isHydrating || import.meta.client,
        range: currentRange
      });

      return {
        meta: journalMetaSchema.parse(journalData.meta.value),
        appData: appDataSchema.parse(journalData.data.value),
        range: currentRange
      };
    },
    {
      dedupe: 'defer',
      lazy: true,
      watch: [range]
    }
  );

  return result;
}
