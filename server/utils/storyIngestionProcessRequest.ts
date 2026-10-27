import { createError } from 'h3';
import { z } from 'zod';
import {
  STORY_INGESTION_AUDIO_MAX_BYTES,
  STORY_INGESTION_AUDIO_MIN_BYTES,
  STORY_INGESTION_TEXT_MAX_LENGTH,
  storyIngestionSourceKindSchema
} from '~~/lib/domain/storyIngestion';
import { isAllowedStoryAudioType, type StoryExtractionSource } from './storyExtraction';

export type StoryIngestionMultipartPart = {
  name?: string;
  filename?: string;
  type?: string;
  data: Uint8Array;
};

function fieldText(part: StoryIngestionMultipartPart) {
  return new TextDecoder().decode(part.data);
}

export function parseStoryIngestionProcessParts(parts: StoryIngestionMultipartPart[]) {
  const allowedFields = new Set(['expectedRevision', 'attemptId', 'sourceKind', 'text']);
  const fields = new Map<string, string>();
  const files: StoryIngestionMultipartPart[] = [];
  for (const part of parts) {
    if (!part.name) throw createError({ statusCode: 400, statusMessage: 'Invalid processing request' });
    if (part.filename) {
      if (part.name !== 'audio' || files.length) throw createError({ statusCode: 400, statusMessage: 'Send one recording only' });
      files.push(part);
      continue;
    }
    if (!allowedFields.has(part.name) || fields.has(part.name)) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid or duplicate processing field' });
    }
    fields.set(part.name, fieldText(part));
  }

  const expectedRevision = Number(fields.get('expectedRevision'));
  const attemptId = fields.get('attemptId') ?? '';
  const sourceKind = storyIngestionSourceKindSchema.safeParse(fields.get('sourceKind'));
  if (!sourceKind.success || !Number.isInteger(expectedRevision) || expectedRevision < 1 || !z.string().uuid().safeParse(attemptId).success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid processing request' });
  }

  const file = files[0];
  let source: StoryExtractionSource;
  if (sourceKind.data === 'life_setup_text') {
    const text = (fields.get('text') ?? '').trim();
    if (!text || text.length > STORY_INGESTION_TEXT_MAX_LENGTH || file) {
      throw createError({ statusCode: 400, statusMessage: 'Enter something to create a draft' });
    }
    source = { kind: sourceKind.data, text };
  } else {
    const mimeType = String(file?.type ?? '').toLowerCase().split(';', 1)[0] ?? '';
    if (!file || file.data.byteLength === 0 || file.data.byteLength > STORY_INGESTION_AUDIO_MAX_BYTES) {
      throw createError({ statusCode: file?.data.byteLength ? 413 : 400, statusMessage: 'The recording is empty or too large' });
    }
    if (file.data.byteLength < STORY_INGESTION_AUDIO_MIN_BYTES) {
      throw createError({ statusCode: 400, statusMessage: 'No sound was recorded. Please record again.', data: { code: 'empty_audio' } });
    }
    if (!isAllowedStoryAudioType(mimeType)) {
      throw createError({ statusCode: 400, statusMessage: 'This recording format is not supported', data: { code: 'unsupported_audio' } });
    }
    if (fields.has('text')) throw createError({ statusCode: 400, statusMessage: 'Send either text or a recording, not both' });
    source = { kind: sourceKind.data, bytes: file.data, mimeType };
  }

  return { expectedRevision, attemptId, sourceKind: sourceKind.data, source };
}
