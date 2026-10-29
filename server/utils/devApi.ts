import type { H3Event } from 'h3';
import { createError, getHeader, getRequestURL } from 'h3';

export function assertDevApiRoute(event: H3Event) {
  if (process.env.NODE_ENV !== 'development') {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not found'
    });
  }
  // Dev routes run raw SQL against the remote preview D1, so a cross-site page must
  // not drive them from the developer's browser. Browsers always label cross-site
  // requests (Origin / Sec-Fetch-Site); local CLIs such as sql_helper send neither.
  const origin = getHeader(event, 'origin');
  const crossSite = getHeader(event, 'sec-fetch-site') === 'cross-site';
  const trustedOrigins = new Set([getRequestURL(event).origin, 'capacitor://localhost', 'https://localhost']);
  if (crossSite || (origin && !trustedOrigins.has(origin))) {
    throw createError({ statusCode: 403, statusMessage: 'Untrusted request origin' });
  }
}
