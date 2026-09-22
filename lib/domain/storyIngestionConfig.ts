export type StoryExtractionModelProfile = {
  model: string;
  thinkingConfig?: { thinkingBudget?: number; thinkingLevel?: 'low' | 'medium' | 'high' };
  maxOutputTokens: number;
};

export const STORY_EXTRACTION_MODEL_PROFILES: Record<string, StoryExtractionModelProfile> = {
  'gemini-2.5-flash': {
    model: 'gemini-2.5-flash',
    thinkingConfig: { thinkingBudget: 0 },
    maxOutputTokens: 8192
  },
  'gemini-3.8-flash': {
    model: 'gemini-3.8-flash',
    thinkingConfig: { thinkingLevel: 'low' },
    maxOutputTokens: 8192
  }
};

export function parseConfigBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }
  return false;
}

export function resolveStoryIngestionConfig(raw?: Record<string, unknown>) {
  const timeout = 90_000;
  const requestedModel = String(raw?.model ?? 'gemini-2.5-flash').trim();
  const matchedProfile = STORY_EXTRACTION_MODEL_PROFILES[requestedModel];
  const profile = matchedProfile ?? STORY_EXTRACTION_MODEL_PROFILES['gemini-2.5-flash'];
  const apiKey = String(raw?.geminiApiKey ?? '').trim();
  const boundedInteger = (value: unknown, fallback: number, minimum: number, maximum: number) => {
    const parsed = Number(value);
    return Math.min(maximum, Math.max(minimum, Number.isFinite(parsed) ? Math.trunc(parsed) : fallback));
  };
  const userDailyAttempts = boundedInteger(raw?.userDailyAttempts, 3, 1, 20);
  const globalDailyAttempts = boundedInteger(raw?.globalDailyAttempts, 100, userDailyAttempts, 10_000);
  const enabled = parseConfigBoolean(raw?.enabled)
    && (!parseConfigBoolean(raw?.requireProviderPolicyAttestation) || parseConfigBoolean(raw?.providerPolicyAttested))
    && apiKey.length > 0
    && matchedProfile !== undefined
    && profile.model.length > 0
    && !profile.model.toLowerCase().includes('latest');

  return {
    enabled,
    extractor: {
      apiKey,
      model: profile.model,
      profile,
      timeoutMs: timeout
    },
    quotas: { userDailyAttempts, globalDailyAttempts }
  };
}
