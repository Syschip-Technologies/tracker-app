/** Loads Razorpay's checkout.js once and opens Standard Checkout for a subscription, in a modal on
 * this page. Card and UPI details are entered in Razorpay's frame and never touch this app. The
 * success callback is UX only: the server verifies it and access still comes from synced state. */
const SDK_URL = 'https://checkout.razorpay.com/v1/checkout.js';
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

export interface RazorpayCheckoutInput {
  keyId: string;
  providerSubscriptionId: string;
  description: string;
  prefill: { email: string; contact: string };
}

export type RazorpayCheckoutOutcome =
  | { status: 'paid'; paymentId: string; signature: string }
  | { status: 'dismissed' };

type RazorpayInstance = { open: () => void; on: (event: string, handler: (response: unknown) => void) => void };
type RazorpayFactory = new (options: Record<string, unknown>) => RazorpayInstance;

/** Resolves once the customer pays or closes the modal. A failed attempt keeps the modal open so
 * Razorpay can offer a retry; only closing it ends the attempt. */
export async function openRazorpaySubscriptionCheckout(input: RazorpayCheckoutInput): Promise<RazorpayCheckoutOutcome> {
  await loadSdk();
  const Razorpay = (window as unknown as { Razorpay?: RazorpayFactory }).Razorpay;
  if (!Razorpay) throw new Error('Checkout could not load. Try again.');
  return await new Promise<RazorpayCheckoutOutcome>((resolve, reject) => {
    let settled = false;
    const finish = (outcome: RazorpayCheckoutOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };
    try {
      const checkout = new Razorpay({
        key: input.keyId,
        subscription_id: input.providerSubscriptionId,
        name: 'All My Days',
        description: input.description,
        image: `${window.location.origin}/icon-512.png`,
        // Prefilled read-only, so checkout skips its own contact step (the phone was collected in our form).
        prefill: { email: input.prefill.email, contact: input.prefill.contact },
        readonly: { email: true, contact: true },
        theme: { color: '#2f6fed' },
        handler: (response: { razorpay_payment_id?: string; razorpay_signature?: string }) => {
          if (response?.razorpay_payment_id && response.razorpay_signature) {
            finish({ status: 'paid', paymentId: response.razorpay_payment_id, signature: response.razorpay_signature });
          } else finish({ status: 'dismissed' });
        },
        modal: { ondismiss: () => finish({ status: 'dismissed' }), confirm_close: true }
      });
      checkout.open();
    } catch {
      settled = true;
      reject(new Error('Checkout could not open. Try again.'));
    }
  });
}
