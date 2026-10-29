import type { BillingConfig } from '~~/server/utils/billingConfig';

/** RevenueCat External Purchases API (beta): POST /v1/receipts/external with the External Source
 * app's secret key. RevenueCat does not validate posted data; callers send only ledger-verified state. */

const TIMEOUT_MS = 10_000;

export class RevenueCatExternalError extends Error {
  constructor(readonly code: string, readonly retryable: boolean) {
    super(code);
  }
}

let fetchImpl: typeof fetch | null = null;
export function setRevenueCatExternalFetchForTesting(next: typeof fetch | null) {
  fetchImpl = next;
}

export async function postExternalPurchase(config: BillingConfig, payload: unknown) {
  const key = config.revenueCat.external.secretKey;
  if (!key) throw new RevenueCatExternalError('external_unconfigured', true);
  const response = await (fetchImpl ?? fetch)('https://api.revenuecat.com/v1/receipts/external', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  }).catch(() => { throw new RevenueCatExternalError('external_network', true); });
  if (response.ok) return;
  const retryable = response.status === 429 || response.status >= 500;
  let code = `external_http_${response.status}`;
  try {
    const parsed = JSON.parse(await response.text());
    if (parsed?.code !== undefined) code = `external_${String(parsed.code).slice(0, 20)}`;
  } catch { /* keep status code */ }
  // 400 (invalid) and 409 (overlapping transactions) need attention; retrying the same body cannot help.
  throw new RevenueCatExternalError(code, retryable);
}
