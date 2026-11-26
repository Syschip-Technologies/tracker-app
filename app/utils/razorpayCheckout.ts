/** Loads Razorpay's checkout.js once and opens Standard Checkout for a subscription, in a modal on
 * this page. Card and UPI details are entered in Razorpay's frame and never touch this app. The
 * success callback is UX only: the server verifies it and access still comes from synced state. */
const SDK_URL = 'https://checkout.razorpay.com/v1/checkout.js';
/** Razorpay's checkout container or frame (only these are exempted from the app's dialog locks). */
const FRAME = '.razorpay-container, iframe.razorpay-checkout-frame, iframe[src*="razorpay.com"]';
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

/** Razorpay mounts its frame as a direct child of <body>, outside any open app dialog. A modal
 * dialog (the paywall, or Options beneath it) sets `pointer-events: none` on <body>, marks other
 * body children `aria-hidden` and traps focus, which would leave checkout visible but unclickable,
 * unfocusable and hidden from assistive technology (checkout.js reuses its container, so a second
 * open finds it already hidden). While checkout is open, the frame opts back into pointer events
 * and the accessibility tree, and its focus events stay inside it so the dialogs' focus traps
 * never pull focus back out. All of it is undone when checkout closes, and focus returns to where
 * it was, or to the topmost open dialog when that element is gone (the paywall re-renders). */
function shieldCheckoutFrame() {
  const previousFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  // A dialog's focus trap ignores a blur with no next target, so entering the frame is not undone.
  previousFocus?.blur();
  const stop = (event: Event) => event.stopPropagation();
  const shielded = new Map<HTMLElement, { pointerEvents: string; ariaHidden: string | null }>();
  const shield = (node: Node) => {
    if (!(node instanceof HTMLElement) || shielded.has(node) || !(node.matches(FRAME) || node.querySelector(FRAME))) return;
    shielded.set(node, { pointerEvents: node.style.pointerEvents, ariaHidden: node.getAttribute('aria-hidden') });
    node.style.pointerEvents = 'auto';
    node.removeAttribute('aria-hidden');
    node.addEventListener('focusin', stop);
    node.addEventListener('focusout', stop);
  };
  // checkout.js may reuse a container from an earlier open, or add one now.
  Array.from(document.body.children).forEach(shield);
  const observer = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(shield)));
  observer.observe(document.body, { childList: true });
  return () => {
    observer.disconnect();
    shielded.forEach((previous, node) => {
      node.removeEventListener('focusin', stop);
      node.removeEventListener('focusout', stop);
      node.style.pointerEvents = previous.pointerEvents;
      if (previous.ariaHidden === null) node.removeAttribute('aria-hidden');
      else node.setAttribute('aria-hidden', previous.ariaHidden);
    });
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]');
    const target = previousFocus?.isConnected ? previousFocus : dialogs[dialogs.length - 1];
    target?.focus({ preventScroll: true });
  };
}

/** Resolves once the customer pays or closes the modal. A failed attempt keeps the modal open so
 * Razorpay can offer a retry; only closing it ends the attempt. */
export async function openRazorpaySubscriptionCheckout(input: RazorpayCheckoutInput): Promise<RazorpayCheckoutOutcome> {
  await loadSdk();
  const Razorpay = (window as unknown as { Razorpay?: RazorpayFactory }).Razorpay;
  if (!Razorpay) throw new Error('Checkout could not load. Try again.');
  const unshield = shieldCheckoutFrame();
  return await new Promise<RazorpayCheckoutOutcome>((resolve, reject) => {
    let settled = false;
    const finish = (outcome: RazorpayCheckoutOutcome) => {
      if (settled) return;
      settled = true;
      unshield();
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
      unshield();
      reject(new Error('Checkout could not open. Try again.'));
    }
  });
}
