import { defineEventHandler, getRequestHeaders } from 'h3';
import { readBoundedRequestBytes } from '~~/server/utils/payglocal/boundedRequestBody';
import { probePayglocalWebhook } from '~~/server/utils/payglocal/webhookProbe';

const MAX_WEBHOOK_BYTES = 128 * 1024;
/** Isolate-local cap on probe lines; keeps the first low-volume deliveries rather than sampling them away. */
const PROBES_PER_MINUTE = 60;
let probeWindow = { startedAt: 0, used: 0 };

/** T0052 Phase 1 observer: learns PayGlocal's webhook format and signing from fixed, bounded log facts.
 * It acknowledges and discards every event (no DB, no outbound calls), so it must stay off wherever
 * real payment traffic arrives, and Phase 2 replaces it outright rather than falling back to it. */
export default defineEventHandler(async (event) => {
  // Main hotfix (T0052): no billing config on main, so the route's presence is the switch (revert to turn off).
  // Production PayGlocal keys don't exist yet, so verification reports missing_key.
  const config = { publicKeys: { common: '', webhook: '' } };
  let raw: Uint8Array;
  try {
    raw = await readBoundedRequestBytes(event, MAX_WEBHOOK_BYTES, 'Payload too large');
  } catch (error: any) {
    if (takeProbe()) console.warn('[billing] payglocal_webhook_rejected', { reason: error?.statusCode === 413 ? 'too_large' : 'bad_request' });
    throw error;
  }
  if (takeProbe()) {
    // Observation must never turn a delivery into a 5xx (which PayGlocal would retry).
    const facts = await probePayglocalWebhook(raw, getRequestHeaders(event), config.publicKeys).catch(() => null);
    if (facts) console.info('[billing] payglocal_webhook_probe', facts);
    else console.warn('[billing] payglocal_webhook_probe_failed');
  }
  return { received: true };
});

function takeProbe() {
  const now = Date.now();
  if (now - probeWindow.startedAt >= 60_000) probeWindow = { startedAt: now, used: 0 };
  return ++probeWindow.used <= PROBES_PER_MINUTE;
}
