import crypto from 'node:crypto';
import { createError, getHeader, type H3Event } from 'h3';
import { getBillingConfig } from './billingConfig';

const MIN_OPERATOR_SECRET_LENGTH = 32;
const digest = (value: string) => crypto.createHash('sha256').update(value).digest();

export function requireBillingOperator(event: H3Event) {
  const configured = getBillingConfig().operationsSecret;
  // A short secret is treated as unconfigured rather than accepted.
  if (!configured || configured.length < MIN_OPERATOR_SECRET_LENGTH) {
    throw createError({ statusCode: 503, statusMessage: 'Billing operations are not configured' });
  }
  const presented = String(getHeader(event, 'authorization') || '').replace(/^Bearer\s+/i, '');
  // Fixed-length digests keep the comparison constant-time without leaking length.
  if (!crypto.timingSafeEqual(digest(configured), digest(presented))) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }
}
