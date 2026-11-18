/** T0052 Phase 1: classifies a PayGlocal webhook delivery into fixed, bounded facts so its format and
 * signing can be learned from logs. It never returns request-supplied text (names, keys, ids, kid)
 * and does no I/O beyond WebCrypto. Phase 2 replaces it with a real handler. */

export type PayglocalKeyName = 'common' | 'webhook';
export type ProbeSignature = 'verified' | 'missing_key' | 'invalid_key' | 'invalid_signature' | 'unsupported' | 'budget_skipped';
export type ProbeBinding = 'verified' | 'failed' | 'unknown';

export interface ProbeToken {
  source: 'body' | 'header' | 'field';
  alg: string;
  key: PayglocalKeyName | 'none';
  signature: ProbeSignature;
  binding: ProbeBinding;
}

export interface ProbeFacts {
  size: number;
  kind: 'json' | 'jws' | 'form' | 'unparseable';
  contentType: string;
  glHeader: boolean;
  tokenHeader: boolean;
  tokenField: boolean;
  gid: boolean;
  gidHash: string | null;
  status: string | null;
  tokens: ProbeToken[];
  extraTokens: boolean;
}

const MAX_TOKENS = 2;
const MAX_KEYS = 2;
const MAX_TOKEN_CHARS = 32 * 1024;
/** Isolate-local ceilings; not a global cost limit, but they bound work before any crypto. */
const VERIFY_BUDGET_PER_MINUTE = 40;

const CONTENT_TYPES = new Set(['application/json', 'application/jose', 'application/jwt', 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']);
const ALGS = new Set(['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512', 'HS256', 'HS384', 'HS512', 'none']);
const STATUSES = new Set([
  'SENT_FOR_CAPTURE', 'CAPTURED', 'AUTHORIZED', 'INPROGRESS', 'ISSUED', 'PENDING', 'SUCCESS', 'FAILED', 'DECLINED', 'ABANDONED',
  'EXPIRED', 'CUSTOMER_CANCELLED', 'PRE_PAYNOW_ABANDONED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'REVERSED', 'ACTIVE', 'INACTIVE',
  'EXHAUSTED', 'REVOKED', 'CANCELLED'
]);
const COMPACT_JWS = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]*)\.([A-Za-z0-9_-]+)$/;
const TOKEN_NAME = /token|signature|jws/i;
const GID = /^gl[_-][A-Za-z0-9_-]{6,64}$/;
const FORM = /^[^=&\s]+=[^&\s]*(?:&[^=&\s]+=[^&\s]*)*$/;

const keyImports = new Map<string, Promise<CryptoKey | null>>();
let verifyWindow = { startedAt: 0, used: 0 };

export function resetPayglocalProbeForTesting() {
  keyImports.clear();
  verifyWindow = { startedAt: 0, used: 0 };
}

/** Cached per PEM, failures included, so a bad key is imported once per isolate. */
function importKey(pem: string) {
  let pending = keyImports.get(pem);
  if (!pending) {
    pending = (async () => {
      if (!pem.startsWith('-----BEGIN PUBLIC KEY-----')) return null;
      const der = Buffer.from(pem.replace(/-----(BEGIN|END) PUBLIC KEY-----|\\n|\s/g, ''), 'base64');
      return await crypto.subtle.importKey('spki', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    })().catch(() => null);
    keyImports.set(pem, pending);
  }
  return pending;
}

function takeVerifyBudget(count: number) {
  const now = Date.now();
  if (now - verifyWindow.startedAt >= 60_000) verifyWindow = { startedAt: now, used: 0 };
  if (verifyWindow.used + count > VERIFY_BUDGET_PER_MINUTE) return false;
  verifyWindow.used += count;
  return true;
}

function decodeSegment(segment: string) {
  return new Uint8Array(Buffer.from(segment, 'base64url'));
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function bytesEqual(a: Uint8Array, b: Uint8Array) {
  return a.byteLength === b.byteLength && a.every((byte, index) => byte === b[index]);
}

async function sha256(bytes: Uint8Array) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

export function normalizeContentType(value: string | undefined) {
  if (!value) return 'none';
  const media = value.split(';')[0]!.trim().toLowerCase();
  return CONTENT_TYPES.has(media) ? media : 'other';
}

async function verifyToken(
  token: string, source: ProbeToken['source'], raw: Uint8Array, keys: Array<[PayglocalKeyName, string]>,
  budget: { attempts: number }, bodyDigest: () => Promise<Uint8Array>
): Promise<ProbeToken> {
  const [, headerSegment, payloadSegment, signatureSegment] = COMPACT_JWS.exec(token)!;
  const header = parseJsonObject(Buffer.from(headerSegment!, 'base64url').toString('utf8'));
  const alg = typeof header?.alg === 'string' && ALGS.has(header.alg) ? header.alg : 'other';
  const result = (signature: ProbeSignature, key: ProbeToken['key'] = 'none', binding: ProbeBinding = 'unknown'): ProbeToken =>
    ({ source, alg, key, signature, binding });
  if (alg !== 'RS256' || header?.b64 === false) return result('unsupported');
  if (!keys.length) return result('missing_key');
  if (budget.attempts + keys.length > MAX_TOKENS * MAX_KEYS || !takeVerifyBudget(keys.length)) return result('budget_skipped');
  budget.attempts += keys.length;

  // A detached payload (RFC 7515 appendix F) is the body itself; otherwise the token carries its own.
  const detached = payloadSegment === '';
  const signingInput = new TextEncoder().encode(`${headerSegment}.${detached ? Buffer.from(raw).toString('base64url') : payloadSegment}`);
  const signature = decodeSegment(signatureSegment!);
  let invalidKeys = 0;
  for (const [name, pem] of keys) {
    const key = await importKey(pem);
    if (!key) { invalidKeys++; continue; }
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signingInput).catch(() => false)) continue;
    return result('verified', name, await binding(source, detached, payloadSegment!, raw, bodyDigest));
  }
  return result(invalidKeys === keys.length ? 'invalid_key' : 'invalid_signature');
}

/** Binding is only `verified` when the verified signature demonstrably covers the original bytes. */
async function binding(source: ProbeToken['source'], detached: boolean, payloadSegment: string, raw: Uint8Array, bodyDigest: () => Promise<Uint8Array>): Promise<ProbeBinding> {
  if (source === 'body' || detached) return 'verified';
  const payload = decodeSegment(payloadSegment);
  if (source === 'header' && bytesEqual(payload, raw)) return 'verified';
  const digest = parseJsonObject(new TextDecoder().decode(payload))?.digest;
  if (typeof digest !== 'string') return 'unknown';
  const hash = Buffer.from(await bodyDigest());
  const claimed = digest.replace(/=+$/, '');
  return [hash.toString('base64').replace(/=+$/, ''), hash.toString('base64url'), hash.toString('hex')].includes(claimed) ? 'verified' : 'failed';
}

/** Facts for one delivery. Work is bounded: ≤2 token candidates × ≤2 keys, budgeted before crypto. */
export async function probePayglocalWebhook(
  raw: Uint8Array, headers: Record<string, string | undefined>, configuredKeys: Record<PayglocalKeyName, string>
): Promise<ProbeFacts> {
  const contentType = normalizeContentType(Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1]);
  let text: string | null = null;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw).trim(); } catch { /* binary: unparseable */ }

  let kind: ProbeFacts['kind'] = 'unparseable';
  let fields: Array<[string, unknown]> = [];
  let facts: Record<string, unknown> | null = null;
  if (text && COMPACT_JWS.test(text)) {
    kind = 'jws';
    facts = parseJsonObject(Buffer.from(text.split('.')[1]!, 'base64url').toString('utf8'));
  } else if (text?.startsWith('{') && (facts = parseJsonObject(text))) {
    kind = 'json';
    fields = Object.entries(facts);
  } else if (text && (contentType === 'application/x-www-form-urlencoded' || FORM.test(text))) {
    kind = 'form';
    fields = [...new URLSearchParams(text)];
    facts = Object.fromEntries([...fields].reverse());
  }

  const candidates: Array<{ token: string; source: ProbeToken['source'] }> = [];
  const addCandidate = (value: unknown, source: ProbeToken['source']) => {
    if (typeof value === 'string' && value.length <= MAX_TOKEN_CHARS && COMPACT_JWS.test(value.trim())) candidates.push({ token: value.trim(), source });
  };
  if (kind === 'jws') addCandidate(text, 'body');
  const headerNames = Object.keys(headers).map(name => name.toLowerCase());
  for (const [name, value] of Object.entries(headers)) if (TOKEN_NAME.test(name)) addCandidate(value, 'header');
  const tokenFields = fields.filter(([name]) => TOKEN_NAME.test(name));
  for (const [, value] of tokenFields) addCandidate(value, 'field');

  const gidValue = facts?.gid ?? facts?.gId ?? facts?.GID;
  const statusValue = facts?.status;
  const keys = (Object.entries(configuredKeys) as Array<[PayglocalKeyName, string]>).filter(([, pem]) => pem).slice(0, MAX_KEYS);
  const budget = { attempts: 0 };
  let digest: Promise<Uint8Array> | null = null;
  const bodyDigest = () => (digest ??= sha256(raw));
  const tokens: ProbeToken[] = [];
  for (const { token, source } of candidates.slice(0, MAX_TOKENS)) tokens.push(await verifyToken(token, source, raw, keys, budget, bodyDigest));

  return {
    size: raw.byteLength,
    kind,
    contentType,
    glHeader: headerNames.some(name => name.startsWith('x-gl-')),
    tokenHeader: headerNames.some(name => TOKEN_NAME.test(name)),
    tokenField: tokenFields.length > 0,
    gid: gidValue != null && gidValue !== '',
    gidHash: typeof gidValue === 'string' && GID.test(gidValue)
      ? Buffer.from(await sha256(new TextEncoder().encode(gidValue))).toString('hex').slice(0, 12)
      : null,
    status: statusValue == null ? null : typeof statusValue === 'string' && STATUSES.has(statusValue) ? statusValue : 'other',
    tokens,
    extraTokens: candidates.length > MAX_TOKENS
  };
}
