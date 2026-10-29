import { createError, type H3Event } from 'h3';
import { getAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { enforceBurstRateLimit } from './burstRateLimit';

const MEDIA_UPLOAD_TTL_MS = 15 * 60 * 1000;
const MEDIA_UPLOAD_VERSION = 1;
const MEDIA_UPLOAD_METADATA_FREE_VERSION = 2;
const MEDIA_UPLOAD_SIGNATURE_BYTES = 16;
const textEncoder = new TextEncoder();

type DevelopmentSecretState = typeof globalThis & {
  __allMyDaysMediaUploadSessionSecret?: string;
};

function mediaUploadSessionSecret() {
  const configured = process.env.MEDIA_UPLOAD_SESSION_SECRET || '';
  if (configured || process.env.NODE_ENV !== 'development') return configured;

  // Local QR links still need unguessable capabilities. Keep one ephemeral key
  // across Nuxt HMR reloads; deployed builds must always supply the real secret.
  const state = globalThis as DevelopmentSecretState;
  if (!state.__allMyDaysMediaUploadSessionSecret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    state.__allMyDaysMediaUploadSessionSecret = Buffer.from(bytes).toString('base64url');
  }
  return state.__allMyDaysMediaUploadSessionSecret;
}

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
  targetId?: string;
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
  t?: string;
  i?: string;
  e: number; // epoch seconds
};

type CompactMediaUploadSession = CompactJournalMediaUploadSession | CompactStoryEventDraftMediaUploadSession;

const PACKED_TOKEN_DELIMITER = '~';

function decodeBase64UrlUtf8(value: string) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

async function signPayload(payload: string, bytes?: number) {
  const secret = mediaUploadSessionSecret();
  if (secret.length < 32) {
    throw createError({ statusCode: 503, statusMessage: 'Phone media upload is not configured' });
  }
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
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

function compactExpirySeconds(expiresAt: number) {
  return Math.floor(expiresAt / 1000).toString(36);
}

function parseCompactExpirySeconds(value: string) {
  const seconds = Number.parseInt(value, 36);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

function encodePackedTokenPayload(parts: string[]) {
  if (parts.some((part) => !part || part.includes(PACKED_TOKEN_DELIMITER) || part.includes('.'))) {
    throw createError({ statusCode: 500, statusMessage: 'Invalid upload session payload' });
  }
  return parts.join(PACKED_TOKEN_DELIMITER);
}

function decodePackedSession(payload: string, now: number): MediaUploadSession | null {
  const parts = payload.split(PACKED_TOKEN_DELIMITER);
  const packedVersion = Number(parts[0]);
  if (packedVersion !== MEDIA_UPLOAD_VERSION && packedVersion !== MEDIA_UPLOAD_METADATA_FREE_VERSION) return null;

  if (parts[1] === 'j' && packedVersion === MEDIA_UPLOAD_VERSION) {
    const [, , userId, dayDate, maxDayDate, expiresAtRaw] = parts;
    if (parts.length !== 6) return null;
    if (!userId || !dayDate || !maxDayDate || !expiresAtRaw) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayDate)) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(maxDayDate)) return null;
    const expiresAt = parseCompactExpirySeconds(expiresAtRaw);
    if (!expiresAt || expiresAt <= now) return null;
    return {
      userId,
      scope: 'journal',
      dayDate,
      maxDayDate,
      expiresAt,
      version: MEDIA_UPLOAD_VERSION
    };
  }

  if (parts[1] === 'd') {
    if (packedVersion === MEDIA_UPLOAD_METADATA_FREE_VERSION) {
      if (parts.length !== 7) return null;
      const [, , userId, draftId, targetKindRaw, targetIdRaw, expiresAtRaw] = parts;
      if (!userId || !draftId || !expiresAtRaw || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) return null;
      if (targetKindRaw !== 'm' && targetKindRaw !== 'p' && targetKindRaw !== '-') return null;
      const expiresAt = parseCompactExpirySeconds(expiresAtRaw);
      if (!expiresAt || expiresAt <= now) return null;
      return {
        userId,
        scope: 'story-event-draft',
        draftId,
        targetKind: targetKindRaw === 'p' ? 'phase' : targetKindRaw === 'm' ? 'memory' : undefined,
        targetId: targetIdRaw && targetIdRaw !== '-' ? targetIdRaw : undefined,
        expiresAt,
        version: MEDIA_UPLOAD_METADATA_FREE_VERSION
      };
    }
    if (parts.length !== 6 && parts.length !== 7 && parts.length !== 8) return null;
    const [, , userId, draftId, targetKindRaw] = parts;
    const targetTitleRaw = parts.length >= 7 ? parts[5] : undefined;
    const targetIdRaw = parts.length === 8 ? parts[6] : undefined;
    const expiresAtRaw = parts.length === 8 ? parts[7] : parts.length === 7 ? parts[6] : parts[5];
    if (!userId || !draftId || !expiresAtRaw) return null;
    if (!/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) return null;
    if (targetKindRaw !== 'm' && targetKindRaw !== 'p' && targetKindRaw !== '-') return null;
    const targetTitle = targetTitleRaw && targetTitleRaw !== '-' ? decodeBase64UrlUtf8(targetTitleRaw).trim() : undefined;
    const targetId = targetIdRaw && targetIdRaw !== '-' ? targetIdRaw : undefined;
    const expiresAt = parseCompactExpirySeconds(expiresAtRaw);
    if (!expiresAt || expiresAt <= now) return null;
    return {
      userId,
      scope: 'story-event-draft',
      draftId,
      targetKind: targetKindRaw === 'p' ? 'phase' : targetKindRaw === 'm' ? 'memory' : undefined,
      targetTitle,
      targetId,
      expiresAt,
      version: MEDIA_UPLOAD_VERSION
    };
  }

  return null;
}

export async function createJournalMediaUploadSession(userId: string, dayDate: string, maxDayDate: string, now = Date.now()) {
  const expiresAt = now + MEDIA_UPLOAD_TTL_MS;
  const payload = encodePackedTokenPayload([
    String(MEDIA_UPLOAD_VERSION),
    'j',
    userId,
    dayDate,
    maxDayDate,
    compactExpirySeconds(expiresAt)
  ]);
  const sig = await signPayload(payload, MEDIA_UPLOAD_SIGNATURE_BYTES);
  return { token: `${payload}.${sig}`, expiresAt };
}

export async function createStoryEventDraftMediaUploadSession(
  userId: string,
  draftId: string,
  opts: { targetKind?: 'memory' | 'phase'; targetTitle?: string | null; targetId?: string | null } = {},
  now = Date.now()
) {
  const expiresAt = now + MEDIA_UPLOAD_TTL_MS;
  const targetKind = opts.targetKind === 'phase' ? 'p' : opts.targetKind === 'memory' ? 'm' : undefined;
  const targetId = opts.targetId?.trim() || undefined;
  const payload = encodePackedTokenPayload([
    String(MEDIA_UPLOAD_METADATA_FREE_VERSION),
    'd',
    userId,
    draftId,
    targetKind ?? '-',
    targetId ?? '-',
    compactExpirySeconds(expiresAt)
  ]);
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
      targetTitle: typeof decoded.t === 'string' ? decoded.t : undefined,
      targetId: typeof decoded.i === 'string' ? decoded.i : undefined,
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
    if (decoded.targetId !== undefined && typeof decoded.targetId !== 'string') return null;
    return decoded as StoryEventDraftMediaUploadSession;
  }
  return null;
}

/** When the session's token was minted. Every format carries only its expiry, and the
 * TTL is fixed, so the issue time is derived (a minute of skew is allowed). */
export function mediaUploadSessionIssuedAt(session: MediaUploadSession) {
  return session.expiresAt - MEDIA_UPLOAD_TTL_MS - 60_000;
}

export async function verifyMediaUploadToken(token: string | null | undefined, now = Date.now()): Promise<MediaUploadSession | null> {
  if (!token) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return null;

  const expectedCompact = await signPayload(payload, MEDIA_UPLOAD_SIGNATURE_BYTES);
  const expectedLegacy = await signPayload(payload);
  if (!safeEqual(expectedCompact, sig) && !safeEqual(expectedLegacy, sig)) return null;

  const packed = decodePackedSession(payload, now);
  if (packed) return packed;

  try {
    const decoded = JSON.parse(decodeBase64UrlUtf8(payload)) as Partial<MediaUploadSession> | Partial<CompactMediaUploadSession>;
    if ('s' in decoded) return decodeCompactSession(decoded as Partial<CompactMediaUploadSession>, now);
    return decodeLegacySession(decoded as Partial<MediaUploadSession>, now);
  } catch {
    return null;
  }
}

export async function requireValidMediaUploadToken(
  token: string | null | undefined,
  event?: H3Event,
  now = Date.now()
): Promise<MediaUploadSession> {
  const session = await verifyMediaUploadToken(token, now);
  if (!session) {
    if (event) await enforceBurstRateLimit(event, 'qr-invalid');
    throw createError({ statusCode: 410, statusMessage: 'Upload link expired or invalid' });
  }
  const lifecycle = await getAccountLifecycle(session.userId);
  if (!lifecycle || lifecycle.state !== 'active') {
    if (event) await enforceBurstRateLimit(event, 'qr-invalid');
    throw createError({ statusCode: 410, statusMessage: 'Upload link expired or invalid' });
  }
  const method = String(event?.node.req.method || 'GET').toUpperCase();
  if (event && !['GET', 'HEAD', 'DELETE'].includes(method)) {
    await enforceBurstRateLimit(event, 'upload', session.userId);
    await enforceBurstRateLimit(event, 'upload', `capability:${token || ''}`);
    (event.context as any).__uploadBurstAccount = session.userId;
  }
  return session;
}
