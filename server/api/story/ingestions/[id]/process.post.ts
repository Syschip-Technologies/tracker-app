import { getHeader, readMultipartFormData } from 'h3';
import {
  STORY_INGESTION_REQUEST_MAX_BYTES
} from '~~/lib/domain/storyIngestion';
import {
  claimStoryIngestionAttempt,
  finishStoryIngestionAttempt,
  getStoryIngestionDraft
} from '~~/server/db/repositories/storyIngestion';
import { listEvents, listPhases } from '~~/server/db/repositories/story';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { extractStoryDraft, STORY_EXTRACTION_PROMPT_VERSION, type StoryExtractionSource } from '~~/server/utils/storyExtraction';
import { getStoryIngestionConfig } from '~~/server/utils/storyIngestionConfig';
import { captureServerAnalyticsEvent } from '~~/server/utils/analytics';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { parseStoryIngestionProcessParts } from '~~/server/utils/storyIngestionProcessRequest';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { accountTodayKey, latestTodayKey } from '~~/server/utils/accountToday';

async function digestSource(source: StoryExtractionSource, birthDate: string) {
  const prefix = new TextEncoder().encode(`${source.kind}:${source.kind === 'life_setup_audio' ? source.mimeType : 'text'}:${birthDate}:`);
  const body = source.kind === 'life_setup_audio' ? source.bytes : new TextEncoder().encode(source.text);
  const combined = new Uint8Array(prefix.byteLength + body.byteLength);
  combined.set(prefix); combined.set(body, prefix.byteLength);
  const hash = await crypto.subtle.digest('SHA-256', combined);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default defineEventHandler(async (event) => {
  const startedAt = Date.now();
  const userId = await requireUserId(event);
  await enforceBurstRateLimit(event, 'ai', userId);
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  const config = getStoryIngestionConfig(event);
  if (!config.enabled) throw createError({ statusCode: 403, statusMessage: 'Life Setup is not available', data: { code: 'feature_unavailable' } });

  await readBoundedRequestBytes(event, STORY_INGESTION_REQUEST_MAX_BYTES, 'Life Setup submission is too large');
  const parts = await readMultipartFormData(event);
  if (!parts) throw createError({ statusCode: 400, statusMessage: 'Expected a multipart Life Setup request' });
  const { expectedRevision, attemptId, sourceKind, source } = parseStoryIngestionProcessParts(parts);
  const [draft, { prefs }] = await Promise.all([
    getStoryIngestionDraft(userId, id),
    fetchUserPreferences(userId)
  ]);
  if (draft.sourceKind !== sourceKind) throw createError({ statusCode: 409, statusMessage: 'Draft source changed elsewhere' });
  // The user's today for the extraction (prompt and future-date flags); the birth date only has to have happened.
  const currentDate = await accountTodayKey(userId);
  const birthDate = prefs.storyBirthDate;
  if (!birthDate || birthDate < '1900-01-01' || birthDate > latestTodayKey()) {
    throw createError({ statusCode: 400, statusMessage: 'Choose a valid birth date before creating a draft', data: { code: 'birth_date_required' } });
  }
  const contentDigest = await digestSource(source, birthDate);
  const leaseExpiresAt = new Date(Date.now() + 120_000).toISOString();
  const claim = await claimStoryIngestionAttempt({
    userId, draftId: id, expectedRevision, attemptId, sourceKind, contentDigest, leaseExpiresAt,
    userDailyLimit: config.quotas.userDailyAttempts,
    globalDailyLimit: config.quotas.globalDailyAttempts
  });
  const claimed = claim.draft;
  if (claim.replay) return claimed;
  if (claimed.state === 'review' || claimed.state === 'committed') return claimed;
  if (claimed.state === 'processing' && claimed.revision !== expectedRevision + 1) return claimed;

  try {
    const [phases, events] = await Promise.all([listPhases(userId), listEvents(userId)]);
    const result = await extractStoryDraft({
      source, categories: prefs.storyCategories, existing: { phases, events },
      birthDate,
      currentDate,
      locale: (getHeader(event, 'accept-language')?.split(',', 1)[0] || 'en').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 35),
      config: config.extractor
    });
    const completed = await finishStoryIngestionAttempt({
      userId, draftId: id, attemptId, contentDigest, items: result.items, issues: result.issues
    });
    const durationMs = Date.now() - startedAt;
    await Promise.allSettled([captureServerAnalyticsEvent(userId, 'life_setup_extraction_result', {
      source_kind: sourceKind,
      outcome_code: completed.state === 'review' ? 'review' : `late_${completed.state}`,
      proposal_count: result.items.length,
      issue_count: result.issues.length + result.items.reduce((sum, item) => sum + item.issues.length, 0),
      token_count: result.tokenCount,
      model: config.extractor.model,
      prompt_version: STORY_EXTRACTION_PROMPT_VERSION,
      duration_bucket: durationMs < 5_000 ? 'under_5s' : durationMs < 15_000 ? '5_to_15s' : durationMs < 30_000 ? '15_to_30s' : '30s_plus'
    })]);
    return completed;
  } catch (error: any) {
    const code = String(error?.data?.code ?? 'extraction_failed').slice(0, 64);
    try {
      await finishStoryIngestionAttempt({ userId, draftId: id, attemptId, contentDigest, errorCode: code });
    } catch { /* preserve the safe extraction error; the lease remains recoverable through owner GET */ }
    await Promise.allSettled([captureServerAnalyticsEvent(userId, 'life_setup_extraction_result', {
      source_kind: sourceKind, outcome_code: code,
      model: config.extractor.model,
      prompt_version: STORY_EXTRACTION_PROMPT_VERSION,
      duration_bucket: Date.now() - startedAt < 15_000 ? 'under_15s' : '15s_plus'
    })]);
    throw error;
  }
});
