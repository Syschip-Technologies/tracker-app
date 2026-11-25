/** The signed, expiring shared link for the T0053 gateway test: one link for every tester of a
 * campaign. The token travels in the page's URL fragment and in POST bodies only, so it never reaches
 * request logs. It carries the campaign id (stamped on every subscription it starts), the most
 * testers who can pay on it (a soft cap, gatewayTest.ts) and an operator label shown in the ledger.
 * Who a tester is comes from the page (their email), not the link. Format: base64url(JSON) "." base64url(HMAC).
 * The "gwt2." signing prefix retires the earlier per-tester links. */
import crypto from 'node:crypto';

export interface GatewayTestLink { id: string; expiresAt: number; cap: number; label: string }

const PREFIX = 'gwt2.';
const LABEL = /^[\w .-]{0,40}$/;
const ID = /^[A-Za-z0-9_-]{12,32}$/;
export const GATEWAY_TEST_MAX_CAP = 200;
const validCap = (cap: unknown): cap is number => Number.isInteger(cap) && (cap as number) >= 1 && (cap as number) <= GATEWAY_TEST_MAX_CAP;

const sign = (payload: string, secret: string) => crypto.createHmac('sha256', secret).update(PREFIX + payload).digest('base64url');

export function createGatewayTestToken(secret: string, link: Omit<GatewayTestLink, 'id'> & { id?: string }) {
  if (!LABEL.test(link.label)) throw new Error('Label: up to 40 letters, digits, spaces, dots, dashes or underscores');
  if (!validCap(link.cap)) throw new Error(`Cap: a whole number from 1 to ${GATEWAY_TEST_MAX_CAP}`);
  const id = link.id ?? crypto.randomBytes(12).toString('base64url');
  if (!ID.test(id)) throw new Error('Link id: 12-32 base64url characters');
  const payload = Buffer.from(JSON.stringify({ i: id, e: Math.floor(link.expiresAt), n: link.cap, l: link.label })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** The link, 'expired' for a genuine but expired one, or null for anything else. */
export function readGatewayTestToken(secret: string, token: unknown, nowSeconds = Date.now() / 1000): GatewayTestLink | 'expired' | null {
  if (!secret || typeof token !== 'string' || token.length > 600) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const provided = Buffer.from(signature);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
  let body: { i?: unknown; e?: unknown; n?: unknown; l?: unknown };
  try { body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (typeof body.i !== 'string' || !ID.test(body.i) || typeof body.e !== 'number' || !validCap(body.n)
    || typeof body.l !== 'string' || !LABEL.test(body.l)) return null;
  if (body.e <= nowSeconds) return 'expired';
  return { id: body.i, expiresAt: body.e, cap: body.n, label: body.l };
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
