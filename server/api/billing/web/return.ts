import { getQuery, sendRedirect } from 'h3';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { configuredWebOrigin } from '~~/server/utils/mutationOrigin';
import { getWebSubscription, requestWebSync } from '~~/server/db/repositories/webBilling';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

/** Cashfree's checkout return (a cross-site form POST, or GET). UX only: it triggers a sync of
 * provider state and sends the browser back to the app. It never grants access itself. */
export default defineEventHandler(async (event) => {
  const method = String(event.node.req.method || 'GET').toUpperCase();
  const origin = configuredWebOrigin(event) ?? '';
  // Web opens Settings → Plan from this flag (see the default layout).
  const target = `${origin}/app?checkout=return`;
  if (method !== 'GET' && method !== 'POST') return sendRedirect(event, target, 303);
  // Over the limit the user is still sent back; only the provider sync is skipped.
  const allowed = await enforceBurstRateLimit(event, 'public').then(() => true, () => false);
  const ref = String(getQuery(event).ref || '');
  if (allowed && /^amd_[a-f0-9]{32}$/.test(ref) && await getWebSubscription(ref)) {
    await requestWebSync(ref);
    await syncWebSubscription(ref).catch(() => undefined);
  }
  return sendRedirect(event, target, 303);
});
