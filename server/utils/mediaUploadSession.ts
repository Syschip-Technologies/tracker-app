import { createError } from 'h3';

const MEDIA_UPLOAD_SECRET = process.env.MEDIA_UPLOAD_SESSION_SECRET || 'dev-media-upload-secret';
const MEDIA_UPLOAD_TTL_MS = 15 * 60 * 1000;
const MEDIA_UPLOAD_VERSION = 1;
const textEncoder = new TextEncoder();

export type JournalMediaUploadSession = {
  userId: string;
  scope: 'journal';
  dayDate: string; // YYYY-MM-DD
  maxDayDate: string; // YYYY-MM-DD
  expiresAt: number; // epoch ms
  version: number;
};

export type StoryEventDraftMediaUploadSession = {
  userId: string;
  scope: 'story-event-draft';
  draftId: string;
  targetKind?: 'memory' | 'phase';
  targetTitle?: string;
  expiresAt: number; // epoch ms
  version: number;
};

export type MediaUploadSession = JournalMediaUploadSession | StoryEventDraftMediaUploadSession;

function encodeBase64UrlUtf8(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function decodeBase64UrlUtf8(value: string) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

async function signPayload(payload: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(MEDIA_UPLOAD_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  return Buffer.from(signature).toString('base64url');
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function createJournalMediaUploadSession(userId: string, dayDate: string, maxDayDate: string, now = Date.now()) {
  const session: JournalMediaUploadSession = {
    userId,
    scope: 'journal',
    dayDate,
    maxDayDate,
    expiresAt: now + MEDIA_UPLOAD_TTL_MS,
    version: MEDIA_UPLOAD_VERSION
  };

  const payload = encodeBase64UrlUtf8(JSON.stringify(session));
  const sig = await signPayload(payload);
  return { token: `${payload}.${sig}`, expiresAt: session.expiresAt };
}

export async function createStoryEventDraftMediaUploadSession(
  userId: string,
  draftId: string,
  opts: { targetKind?: 'memory' | 'phase'; targetTitle?: string } = {},
  now = Date.now()
) {
  const session: StoryEventDraftMediaUploadSession = {
    userId,
    scope: 'story-event-draft',
    draftId,
    targetKind: opts.targetKind,
    targetTitle: opts.targetTitle?.trim() || undefined,
    expiresAt: now + MEDIA_UPLOAD_TTL_MS,
    version: MEDIA_UPLOAD_VERSION
  };

  const payload = encodeBase64UrlUtf8(JSON.stringify(session));
  const sig = await signPayload(payload);
  return { token: `${payload}.${sig}`, expiresAt: session.expiresAt };
}

export async function verifyMediaUploadToken(token: string | null | undefined, now = Date.now()): Promise<MediaUploadSession | null> {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expected = await signPayload(payload);
  if (!safeEqual(expected, sig)) return null;

  try {
    const decoded = JSON.parse(decodeBase64UrlUtf8(payload)) as Partial<MediaUploadSession>;
    if (!decoded?.userId || typeof decoded.userId !== 'string') return null;
    if (decoded.version !== MEDIA_UPLOAD_VERSION) return null;
    if (typeof decoded.expiresAt !== 'number' || decoded.expiresAt <= now) return null;
    if (decoded.scope === 'journal') {
      if (!decoded.dayDate || typeof decoded.dayDate !== 'string') return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(decoded.dayDate)) return null;
      if (!decoded.maxDayDate || typeof decoded.maxDayDate !== 'string') return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(decoded.maxDayDate)) return null;
      return decoded as JournalMediaUploadSession;
    }
    if (decoded.scope === 'story-event-draft') {
      if (!decoded.draftId || typeof decoded.draftId !== 'string') return null;
      if (!/^[A-Za-z0-9_-]{8,96}$/.test(decoded.draftId)) return null;
      if (decoded.targetKind !== undefined && decoded.targetKind !== 'memory' && decoded.targetKind !== 'phase') return null;
      if (decoded.targetTitle !== undefined && typeof decoded.targetTitle !== 'string') return null;
      return decoded as StoryEventDraftMediaUploadSession;
    }
    return null;
  } catch {
    return null;
  }
}

export async function requireValidMediaUploadToken(token: string | null | undefined, now = Date.now()): Promise<MediaUploadSession> {
  const session = await verifyMediaUploadToken(token, now);
  if (!session) {
    throw createError({ statusCode: 410, statusMessage: 'Upload link expired or invalid' });
  }
  return session;
}
