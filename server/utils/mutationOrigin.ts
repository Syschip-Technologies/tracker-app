import { createError, getHeader, getRequestURL, type H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const NATIVE_ORIGINS = new Set([
  'capacitor://localhost',
  'http://localhost',
  'https://localhost'
]);

function normalizedConfiguredOrigin(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password
      || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizedRequestOrigin(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const raw = value.trim();
  try {
    const parsed = new URL(raw);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
      && raw === parsed.origin
      ? parsed.origin
      : null;
  } catch {
    return null;
  }
}

function normalizedRefererOrigin(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
      ? parsed.origin
      : null;
  } catch {
    return null;
  }
}

export function configuredWebOrigin(event: H3Event) {
  const configured = useRuntimeConfig(event).public.webOrigin;
  return normalizedConfiguredOrigin(configured);
}

function requestWebOrigin(event: H3Event) {
  if (process.env.NODE_ENV !== 'development') return null;
  return normalizedRequestOrigin(getRequestURL(event).origin);
}

function isTrustedWebOrigin(event: H3Event, candidate: string | null) {
  if (!candidate) return false;
  return candidate === configuredWebOrigin(event) || candidate === requestWebOrigin(event);
}

/** Bearer credentials are not ambient browser authority. Cookie-authenticated
 * mutations must prove they came from the same origin. */
export function assertTrustedMutationOrigin(event: H3Event) {
  const method = String(event.node.req.method || 'GET').toUpperCase();
  if (!UNSAFE_METHODS.has(method)) return;
  // Supplied Authorization is validated by requireUserId. It is never allowed
  // to fall through to ambient cookie authority.
  if (getHeader(event, 'authorization')) return;
  const rawOrigin = getHeader(event, 'origin');
  if (rawOrigin !== undefined) {
    if (isTrustedWebOrigin(event, normalizedRequestOrigin(rawOrigin))) return;
  } else {
    const referer = normalizedRefererOrigin(getHeader(event, 'referer'));
    if (isTrustedWebOrigin(event, referer)) return;
  }
  throw createError({ statusCode: 403, statusMessage: 'Untrusted request origin' });
}

/** Public auth/demo mutations have no bearer identity yet, but native clients
 * still need the same exact origin allowlist used by CORS. */
export function assertTrustedPublicMutationOrigin(event: H3Event) {
  const method = String(event.node.req.method || 'GET').toUpperCase();
  if (!UNSAFE_METHODS.has(method)) return;
  const rawOrigin = String(getHeader(event, 'origin') || '').trim();
  if (NATIVE_ORIGINS.has(rawOrigin)) return;
  if (rawOrigin) {
    if (isTrustedWebOrigin(event, normalizedRequestOrigin(rawOrigin))) return;
  } else {
    const referer = normalizedRefererOrigin(getHeader(event, 'referer'));
    if (isTrustedWebOrigin(event, referer)) return;
  }
  throw createError({ statusCode: 403, statusMessage: 'Untrusted request origin' });
}
