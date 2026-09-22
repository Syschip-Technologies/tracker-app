export type StoryExtractionModelProfile = {
  model: string;
  thinkingConfig?: { thinkingLevel?: 'low' | 'medium' | 'high' };
  maxOutputTokens: number;
};

export const STORY_EXTRACTION_DEFAULT_MODEL = 'gemini-3.8-flash';

export const STORY_EXTRACTION_MODEL_PROFILES: Record<string, StoryExtractionModelProfile> = {
  [STORY_EXTRACTION_DEFAULT_MODEL]: {
    model: STORY_EXTRACTION_DEFAULT_MODEL,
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
  const requestedModel = String(raw?.model ?? STORY_EXTRACTION_DEFAULT_MODEL).trim();
  const matchedProfile = STORY_EXTRACTION_MODEL_PROFILES[requestedModel];
  const profile = matchedProfile ?? STORY_EXTRACTION_MODEL_PROFILES[STORY_EXTRACTION_DEFAULT_MODEL];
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
