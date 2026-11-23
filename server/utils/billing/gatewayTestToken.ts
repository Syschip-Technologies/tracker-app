/** Signed, expiring invitations for the T0053 gateway test (one per tester). The token travels in the
 * page's URL fragment and in POST bodies only, so it never reaches request logs. It names the
 * cohort, which fixes how many times Razorpay may charge (once, or once plus one renewal), and an
 * optional operator label shown in the ledger report, and carries a unique id: at most one
 * subscription per invitation can ever be paid (gatewayTest.ts). Format: base64url(JSON) "." base64url(HMAC). */
import crypto from 'node:crypto';

export type GatewayTestCohort = 'single' | 'renewal';
export interface GatewayTestInvite { id: string; cohort: GatewayTestCohort; expiresAt: number; label: string }

const PREFIX = 'gwt1.';
const LABEL = /^[\w .-]{0,40}$/;
const ID = /^[A-Za-z0-9_-]{12,32}$/;

const sign = (payload: string, secret: string) => crypto.createHmac('sha256', secret).update(PREFIX + payload).digest('base64url');

export function createGatewayTestToken(secret: string, invite: Omit<GatewayTestInvite, 'id'> & { id?: string }) {
  if (!LABEL.test(invite.label)) throw new Error('Label: up to 40 letters, digits, spaces, dots, dashes or underscores');
  const id = invite.id ?? crypto.randomBytes(12).toString('base64url');
  if (!ID.test(id)) throw new Error('Invitation id: 12-32 base64url characters');
  const payload = Buffer.from(JSON.stringify({ i: id, c: invite.cohort, e: Math.floor(invite.expiresAt), l: invite.label })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** The invitation, 'expired' for a genuine but expired one, or null for anything else. */
export function readGatewayTestToken(secret: string, token: unknown, nowSeconds = Date.now() / 1000): GatewayTestInvite | 'expired' | null {
  if (!secret || typeof token !== 'string' || token.length > 600) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const provided = Buffer.from(signature);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
  let body: { i?: unknown; c?: unknown; e?: unknown; l?: unknown };
  try { body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (typeof body.i !== 'string' || !ID.test(body.i) || (body.c !== 'single' && body.c !== 'renewal')
    || typeof body.e !== 'number' || typeof body.l !== 'string' || !LABEL.test(body.l)) return null;
  if (body.e <= nowSeconds) return 'expired';
  return { id: body.i, cohort: body.c, expiresAt: body.e, label: body.l };
}
