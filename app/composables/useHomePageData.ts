
export function useHomePageData(forDate: string) {
  const homeData = useHomeData();

  const result = useAsyncData(
    computed(() => `page:home:${homeData.accountKey.value}:${forDate}`),
    async () => {
      const account = homeData.accountKey.value;
      await homeData.refresh({ forDate });
      const payload = homeData.payload.value;
      if (account !== homeData.accountKey.value || !payload || payload.forDate !== forDate) throw new Error('Home data is no longer available for this day.');
      return payload;
    },
    {
      dedupe: 'defer',
      getCachedData(key, nuxtApp, context) {
        if (nuxtApp.isHydrating) return nuxtApp.payload.data[key];
        if (context.cause !== 'initial') return undefined;
        const cached = homeData.payload.value;
        return cached?.forDate === forDate ? cached : undefined;
      }
    }
  );

  onMounted(() => {
    // The store owns freshness/deduplication; keep usable content during refresh.
    void homeData.refresh({ forDate, silent: true }).catch(() => undefined);
  });

  return result;
}
