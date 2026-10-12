import type { H3Event } from 'h3';
import { createError } from 'h3';
import { assertTrustedPublicMutationOrigin } from './mutationOrigin';

export function assertDevApiRoute(event: H3Event) {
  if (process.env.NODE_ENV !== 'development') {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not found'
    });
  }
  // Dev routes run raw SQL against the remote preview D1, so a cross-site page must
  // not be able to drive them from the developer's browser.
  assertTrustedPublicMutationOrigin(event);
}
