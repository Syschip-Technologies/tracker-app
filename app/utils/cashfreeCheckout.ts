/** Loads cashfree.js once and opens hosted subscription checkout in the same tab. Card and UPI
 * details are entered on Cashfree's page and never touch this app. */
const SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let loader: Promise<void> | null = null;

function loadSdk() {
  loader ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { loader = null; reject(new Error('Checkout could not load. Check your connection and try again.')); };
    document.head.appendChild(script);
  });
  return loader;
}

export async function openCashfreeSubscriptionCheckout(sessionId: string, mode: 'sandbox' | 'production') {
  await loadSdk();
  const factory = (window as unknown as { Cashfree?: (options: { mode: string }) => any }).Cashfree;
  if (!factory) throw new Error('Checkout could not load. Try again.');
  const result = await factory({ mode }).subscriptionsCheckout({ subsSessionId: sessionId, redirectTarget: '_self' });
  if (result?.error) throw new Error(result.error.message || 'Checkout could not open. Try again.');
}
