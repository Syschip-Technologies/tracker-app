import crypto from 'node:crypto';
import { createError, getHeader, type H3Event } from 'h3';
import { getBillingConfig } from './billingConfig';

export function requireBillingOperator(event: H3Event) {
  const configured = getBillingConfig().operationsSecret;
  if (!configured) throw createError({ statusCode: 503, statusMessage: 'Billing operations are not configured' });
  const presented = String(getHeader(event, 'authorization') || '').replace(/^Bearer\s+/i, '');
  const expectedBytes = Buffer.from(configured);
  const presentedBytes = Buffer.from(presented);
  if (expectedBytes.length !== presentedBytes.length || !crypto.timingSafeEqual(expectedBytes, presentedBytes)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }
}
