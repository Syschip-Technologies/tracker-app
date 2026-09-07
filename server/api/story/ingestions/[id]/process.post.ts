import { getHeader, readMultipartFormData } from 'h3';
import { z } from 'zod';
import {
  STORY_INGESTION_AUDIO_MAX_BYTES,
  STORY_INGESTION_REQUEST_MAX_BYTES,
  STORY_INGESTION_TEXT_MAX_LENGTH,
  storyIngestionSourceKindSchema
} from '~~/lib/domain/storyIngestion';
import {
  claimStoryIngestionAttempt,
  finishStoryIngestionAttempt,
  getStoryIngestionDraft
} from '~~/server/db/repositories/storyIngestion';
import { listEvents, listPhases } from '~~/server/db/repositories/story';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { extractStoryDraft, isAllowedStoryAudioType, STORY_EXTRACTION_PROMPT_VERSION, type StoryExtractionSource } from '~~/server/utils/storyExtraction';
import { getStoryIngestionConfig } from '~~/server/utils/storyIngestionConfig';
import { captureServerAnalyticsEvent } from '~~/server/utils/analytics';

function fieldText(part: { data: Uint8Array }) {
  return new TextDecoder().decode(part.data);
}

async function digestSource(source: StoryExtractionSource) {
  const prefix = new TextEncoder().encode(`${source.kind}:${source.kind === 'life_setup_audio' ? source.mimeType : 'text'}:`);
  const body = source.kind === 'life_setup_audio' ? source.bytes : new TextEncoder().encode(source.text);
  const combined = new Uint8Array(prefix.byteLength + body.byteLength);
  combined.set(prefix); combined.set(body, prefix.byteLength);
  const hash = await crypto.subtle.digest('SHA-256', combined);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default defineEventHandler(async (event) => {
  const startedAt = Date.now();
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const id = event.context.params?.id;
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing draft id' });
  const config = getStoryIngestionConfig(event);
  if (!config.enabled) throw createError({ statusCode: 403, statusMessage: 'Life Setup is not available', data: { code: 'feature_unavailable' } });

  const declaredLength = Number(getHeader(event, 'content-length') ?? 0);
  if (declaredLength > STORY_INGESTION_REQUEST_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Life Setup upload is too large' });
  }

  let streamedBytes = 0;
  let streamExceeded = false;
  if (event.node?.req) {
    event.node.req.on('data', (chunk: { byteLength: number }) => {
      streamedBytes += chunk.byteLength;
      if (streamedBytes > STORY_INGESTION_REQUEST_MAX_BYTES && !streamExceeded) {
        streamExceeded = true;
        event.node.req.destroy(createError({ statusCode: 413, statusMessage: 'Life Setup upload is too large' }));
      }
    });
  }

  let parts;
  try {
    parts = await readMultipartFormData(event);
  } catch (err: any) {
    if (streamExceeded || err?.statusCode === 413) {
      throw createError({ statusCode: 413, statusMessage: 'Life Setup upload is too large' });
    }
    throw err;
  }
  if (streamExceeded) {
    throw createError({ statusCode: 413, statusMessage: 'Life Setup upload is too large' });
  }
  if (!parts) throw createError({ statusCode: 400, statusMessage: 'Expected a multipart Life Setup request' });
  const actualBytes = parts.reduce((sum, part) => sum + part.data.byteLength, 0);
  if (actualBytes > STORY_INGESTION_REQUEST_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Life Setup upload is too large' });
  }
  const fields = new Map(parts.filter((part) => !part.filename).map((part) => [part.name, fieldText(part)]));
  const expectedRevision = Number(fields.get('expectedRevision'));
  const attemptId = fields.get('attemptId') ?? '';
  const sourceKind = storyIngestionSourceKindSchema.parse(fields.get('sourceKind'));
  if (!Number.isInteger(expectedRevision) || expectedRevision < 1 || !z.string().uuid().safeParse(attemptId).success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid processing request' });
  }
  const files = parts.filter((part) => !!part.filename);
  if (files.length > 1) throw createError({ statusCode: 400, statusMessage: 'Send one recording only' });
  const file = files[0];
  let source: StoryExtractionSource;
  if (sourceKind === 'life_setup_text') {
    const text = (fields.get('text') ?? '').trim();
    if (!text || text.length > STORY_INGESTION_TEXT_MAX_LENGTH || file) {
      throw createError({ statusCode: 400, statusMessage: 'Enter something to create a draft' });
    }
    source = { kind: sourceKind, text };
  } else {
    const mimeType = String(file?.type ?? '').toLowerCase().split(';', 1)[0] ?? '';
    if (!file || file.data.byteLength === 0 || file.data.byteLength > STORY_INGESTION_AUDIO_MAX_BYTES) {
      throw createError({ statusCode: file?.data.byteLength ? 413 : 400, statusMessage: 'The recording is empty or too large' });
    }
    if (!isAllowedStoryAudioType(mimeType)) {
      throw createError({ statusCode: 400, statusMessage: 'This recording format is not supported', data: { code: 'unsupported_audio' } });
    }
    if (fields.has('text')) throw createError({ statusCode: 400, statusMessage: 'Send either text or a recording, not both' });
    source = { kind: sourceKind, bytes: file.data, mimeType };
  }
  const draft = await getStoryIngestionDraft(userId, id);
  if (draft.sourceKind !== sourceKind) throw createError({ statusCode: 409, statusMessage: 'Draft source changed elsewhere' });
  const contentDigest = await digestSource(source);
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
    const [{ prefs }, phases, events] = await Promise.all([
      fetchUserPreferences(userId), listPhases(userId), listEvents(userId)
    ]);
    const result = await extractStoryDraft({
      source, categories: prefs.storyCategories, existing: { phases, events },
      currentDate: new Date().toISOString().slice(0, 10),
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
    await finishStoryIngestionAttempt({ userId, draftId: id, attemptId, contentDigest, errorCode: code });
    await Promise.allSettled([captureServerAnalyticsEvent(userId, 'life_setup_extraction_result', {
      source_kind: sourceKind, outcome_code: code,
      model: config.extractor.model,
      prompt_version: STORY_EXTRACTION_PROMPT_VERSION,
      duration_bucket: Date.now() - startedAt < 15_000 ? 'under_15s' : '15s_plus'
    })]);
    throw error;
  }
});
