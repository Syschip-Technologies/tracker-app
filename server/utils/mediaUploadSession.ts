import { createHmac, timingSafeEqual } from 'node:crypto';
import { createError } from 'h3';

const MEDIA_UPLOAD_SECRET = process.env.MEDIA_UPLOAD_SESSION_SECRET || 'dev-media-upload-secret';
const MEDIA_UPLOAD_TTL_MS = 15 * 60 * 1000;
const MEDIA_UPLOAD_VERSION = 1;

export type MediaUploadSession = {
  userId: string;
  dayDate: string; // YYYY-MM-DD
  expiresAt: number; // epoch ms
  version: number;
};

function signPayload(payload: string) {
  const hmac = createHmac('sha256', MEDIA_UPLOAD_SECRET);
  hmac.update(payload);
  return hmac.digest('base64url');
}

function safeEqual(a: string, b: string) {
  try {
    const aBuf = Buffer.from(a);
    const bBuf = Buffer.from(b);
    if (aBuf.length !== bBuf.length) return false;
    return timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

export function createMediaUploadSession(userId: string, dayDate: string, now = Date.now()) {
  const session: MediaUploadSession = {
    userId,
    dayDate,
    expiresAt: now + MEDIA_UPLOAD_TTL_MS,
    version: MEDIA_UPLOAD_VERSION
  };

  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  const sig = signPayload(payload);
  return { token: `${payload}.${sig}`, expiresAt: session.expiresAt };
}

export function verifyMediaUploadToken(token: string | null | undefined, now = Date.now()): MediaUploadSession | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expected = signPayload(payload);
  if (!safeEqual(expected, sig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as MediaUploadSession;
    if (!decoded?.userId || typeof decoded.userId !== 'string') return null;
    if (!decoded?.dayDate || typeof decoded.dayDate !== 'string') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(decoded.dayDate)) return null;
    if (decoded.version !== MEDIA_UPLOAD_VERSION) return null;
    if (typeof decoded.expiresAt !== 'number' || decoded.expiresAt <= now) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function requireValidMediaUploadToken(token: string | null | undefined, now = Date.now()): MediaUploadSession {
  const session = verifyMediaUploadToken(token, now);
  if (!session) {
    throw createError({ statusCode: 410, statusMessage: 'Upload link expired or invalid' });
  }
  return session;
}

