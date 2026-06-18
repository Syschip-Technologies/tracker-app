import { createError } from 'h3';

const MEDIA_UPLOAD_SECRET = process.env.MEDIA_UPLOAD_SESSION_SECRET || 'dev-media-upload-secret';
const MEDIA_UPLOAD_TTL_MS = 15 * 60 * 1000;
const MEDIA_UPLOAD_VERSION = 1;
const MEDIA_UPLOAD_SIGNATURE_BYTES = 16;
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

type CompactJournalMediaUploadSession = {
  v: number;
  s: 'j';
  u: string;
  d: string;
  m: string;
  e: number; // epoch seconds
};

type CompactStoryEventDraftMediaUploadSession = {
  v: number;
  s: 'd';
  u: string;
  d: string;
  k?: 'm' | 'p';
  e: number; // epoch seconds
};

type CompactMediaUploadSession = CompactJournalMediaUploadSession | CompactStoryEventDraftMediaUploadSession;

function encodeBase64UrlUtf8(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function decodeBase64UrlUtf8(value: string) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

async function signPayload(payload: string, bytes?: number) {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(MEDIA_UPLOAD_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  const signatureBuffer = Buffer.from(signature);
  return (bytes ? signatureBuffer.subarray(0, bytes) : signatureBuffer).toString('base64url');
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
  const expiresAt = now + MEDIA_UPLOAD_TTL_MS;
  const session: CompactJournalMediaUploadSession = {
    v: MEDIA_UPLOAD_VERSION,
    s: 'j',
    u: userId,
    d: dayDate,
    m: maxDayDate,
    e: Math.floor(expiresAt / 1000)
  };

  const payload = encodeBase64UrlUtf8(JSON.stringify(session));
  const sig = await signPayload(payload, MEDIA_UPLOAD_SIGNATURE_BYTES);
  return { token: `${payload}.${sig}`, expiresAt };
}

export async function createStoryEventDraftMediaUploadSession(
  userId: string,
  draftId: string,
  opts: { targetKind?: 'memory' | 'phase' } = {},
  now = Date.now()
) {
  const expiresAt = now + MEDIA_UPLOAD_TTL_MS;
  const targetKind = opts.targetKind === 'phase' ? 'p' : opts.targetKind === 'memory' ? 'm' : undefined;
  const session: CompactStoryEventDraftMediaUploadSession = {
    v: MEDIA_UPLOAD_VERSION,
    s: 'd',
    u: userId,
    d: draftId,
    k: targetKind,
    e: Math.floor(expiresAt / 1000)
  };

  const payload = encodeBase64UrlUtf8(JSON.stringify(session));
  const sig = await signPayload(payload, MEDIA_UPLOAD_SIGNATURE_BYTES);
  return { token: `${payload}.${sig}`, expiresAt };
}

function decodeCompactSession(decoded: Partial<CompactMediaUploadSession>, now: number): MediaUploadSession | null {
  if (!decoded?.u || typeof decoded.u !== 'string') return null;
  if (decoded.v !== MEDIA_UPLOAD_VERSION) return null;
  if (typeof decoded.e !== 'number' || decoded.e * 1000 <= now) return null;

  if (decoded.s === 'j') {
    if (!decoded.d || typeof decoded.d !== 'string') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(decoded.d)) return null;
    if (!decoded.m || typeof decoded.m !== 'string') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(decoded.m)) return null;
    return {
      userId: decoded.u,
      scope: 'journal',
      dayDate: decoded.d,
      maxDayDate: decoded.m,
      expiresAt: decoded.e * 1000,
      version: decoded.v
    };
  }

  if (decoded.s === 'd') {
    if (!decoded.d || typeof decoded.d !== 'string') return null;
    if (!/^[A-Za-z0-9_-]{8,96}$/.test(decoded.d)) return null;
    if (decoded.k !== undefined && decoded.k !== 'm' && decoded.k !== 'p') return null;
    return {
      userId: decoded.u,
      scope: 'story-event-draft',
      draftId: decoded.d,
      targetKind: decoded.k === 'p' ? 'phase' : decoded.k === 'm' ? 'memory' : undefined,
      expiresAt: decoded.e * 1000,
      version: decoded.v
    };
  }

  return null;
}

function decodeLegacySession(decoded: Partial<MediaUploadSession>, now: number): MediaUploadSession | null {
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
}

export async function verifyMediaUploadToken(token: string | null | undefined, now = Date.now()): Promise<MediaUploadSession | null> {
  if (!token) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return null;

  const expectedCompact = await signPayload(payload, MEDIA_UPLOAD_SIGNATURE_BYTES);
  const expectedLegacy = await signPayload(payload);
  if (!safeEqual(expectedCompact, sig) && !safeEqual(expectedLegacy, sig)) return null;

  try {
    const decoded = JSON.parse(decodeBase64UrlUtf8(payload)) as Partial<MediaUploadSession> | Partial<CompactMediaUploadSession>;
    if ('s' in decoded) return decodeCompactSession(decoded as Partial<CompactMediaUploadSession>, now);
    return decodeLegacySession(decoded as Partial<MediaUploadSession>, now);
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
