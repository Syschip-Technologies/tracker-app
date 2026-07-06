import type { H3Event } from 'h3';
import { createError } from 'h3';

export function assertDevApiRoute(_event: H3Event) {
  if (process.env.NODE_ENV === 'development') return;

  throw createError({
    statusCode: 404,
    statusMessage: 'Not found'
  });
}
