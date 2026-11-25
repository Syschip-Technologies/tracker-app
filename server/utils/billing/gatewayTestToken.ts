/** The signed, expiring shared link for the T0053 gateway test: one link for every tester of a
 * campaign. The token travels in the page's URL fragment and in POST bodies only, so it never reaches
 * request logs. It carries the campaign id (stamped on every subscription it starts) and the most
 * testers who can pay on it (a soft cap, gatewayTest.ts). Who a tester is comes from the page (their
 * email), not the link. Kept short for chat apps: 23 bytes as 31 base64url characters, namely a 6-byte
 * id, the expiry (uint32 seconds), the cap (uint8) and an HMAC-SHA256 truncated to 96 bits, far beyond
 * online guessing. The "gwt3." signing domain retires the earlier JSON links. */
import crypto from 'node:crypto';

export interface GatewayTestLink { id: string; expiresAt: number; cap: number }

const DOMAIN = 'gwt3.';
const ID_BYTES = 6;
const BODY_BYTES = ID_BYTES + 4 + 1;
const MAC_BYTES = 12;
const TOKEN = /^[A-Za-z0-9_-]{31}$/;
const ID = /^[A-Za-z0-9_-]{8}$/;
export const GATEWAY_TEST_MAX_CAP = 200;
const validCap = (cap: unknown): cap is number => Number.isInteger(cap) && (cap as number) >= 1 && (cap as number) <= GATEWAY_TEST_MAX_CAP;

const mac = (body: Buffer, secret: string) => crypto.createHmac('sha256', secret).update(DOMAIN).update(body).digest().subarray(0, MAC_BYTES);

export function createGatewayTestToken(secret: string, link: Omit<GatewayTestLink, 'id'> & { id?: string }) {
  if (!validCap(link.cap)) throw new Error(`Cap: a whole number from 1 to ${GATEWAY_TEST_MAX_CAP}`);
  const expiresAt = Math.floor(link.expiresAt);
  if (!(expiresAt > 0 && expiresAt < 2 ** 32)) throw new Error('Expiry: unix seconds');
  if (link.id !== undefined && !ID.test(link.id)) throw new Error('Link id: 8 base64url characters');
  const body = Buffer.alloc(BODY_BYTES);
  (link.id ? Buffer.from(link.id, 'base64url') : crypto.randomBytes(ID_BYTES)).copy(body, 0);
  body.writeUInt32BE(expiresAt, ID_BYTES);
  body.writeUInt8(link.cap, ID_BYTES + 4);
  return Buffer.concat([body, mac(body, secret)]).toString('base64url');
}

/** The link, 'expired' for a genuine but expired one, or null for anything else. */
export function readGatewayTestToken(secret: string, token: unknown, nowSeconds = Date.now() / 1000): GatewayTestLink | 'expired' | null {
  if (!secret || typeof token !== 'string' || !TOKEN.test(token)) return null;
  const bytes = Buffer.from(token, 'base64url');
  // One spelling per token: base64url leaves spare bits in the last character.
  if (bytes.length !== BODY_BYTES + MAC_BYTES || bytes.toString('base64url') !== token) return null;
  const body = bytes.subarray(0, BODY_BYTES);
  if (!crypto.timingSafeEqual(bytes.subarray(BODY_BYTES), mac(body, secret))) return null;
  const cap = body.readUInt8(ID_BYTES + 4);
  if (!validCap(cap)) return null;
  const expiresAt = body.readUInt32BE(ID_BYTES);
  if (expiresAt <= nowSeconds) return 'expired';
  return { id: body.subarray(0, ID_BYTES).toString('base64url'), expiresAt, cap };
}

/** A tester's stable key across links: the same email (any case) always maps to the same key, so it
 * can pay at most once in the whole test. Keyed with the link secret so the email is not in the notes. */
export function gatewayTesterKey(secret: string, email: string) {
  return crypto.createHmac('sha256', secret).update(`tester|${email.trim().toLowerCase()}`).digest('base64url').slice(0, 22);
}

/** The browser session that owns an unpaid attempt (notes.session), keyed so the notes cannot be replayed as a session id. */
export function gatewaySessionKey(secret: string, session: string) {
  return crypto.createHmac('sha256', secret).update(`session|${session}`).digest('base64url').slice(0, 22);
}
