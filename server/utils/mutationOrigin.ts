import { createError, getHeader, getRequestURL, type H3Event } from 'h3';

/** Bearer credentials are not ambient browser authority. Cookie-authenticated
 * mutations must prove they came from the same origin. */
export function assertTrustedMutationOrigin(event: H3Event) {
  if (/^Bearer\s+\S+/i.test(String(getHeader(event, 'authorization') || ''))) return;
  const origin = String(getHeader(event, 'origin') || '').trim();
  if (origin && origin === getRequestURL(event).origin) return;
  if (!origin && String(getHeader(event, 'sec-fetch-site') || '').toLowerCase() === 'same-origin') return;
  throw createError({ statusCode: 403, statusMessage: 'Untrusted request origin' });
}
