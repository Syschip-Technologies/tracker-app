export function resolveStoryIngestionConfig(raw?: Record<string, unknown>) {
  const timeout = Number(raw?.timeoutMs ?? 90_000);
  const model = String(raw?.model ?? 'gemini-2.5-flash').trim();
  const apiKey = String(raw?.geminiApiKey ?? '').trim();
  const boundedInteger = (value: unknown, fallback: number, minimum: number, maximum: number) => {
    const parsed = Number(value);
    return Math.min(maximum, Math.max(minimum, Number.isFinite(parsed) ? Math.trunc(parsed) : fallback));
  };
  const userDailyAttempts = boundedInteger(raw?.userDailyAttempts, 3, 1, 20);
  const globalDailyAttempts = boundedInteger(raw?.globalDailyAttempts, 100, userDailyAttempts, 10_000);
  const enabled = raw?.enabled === true
    && raw?.paidServiceConfirmed === true
    && raw?.providerLoggingDisabledConfirmed === true
    && apiKey.length > 0
    && model.length > 0
    && !model.toLowerCase().includes('latest');
  return {
    enabled,
    extractor: {
      apiKey,
      model: model || 'gemini-2.5-flash',
      timeoutMs: Number.isFinite(timeout) ? Math.min(90_000, Math.max(5_000, timeout)) : 90_000
    },
    quotas: { userDailyAttempts, globalDailyAttempts }
  };
}
