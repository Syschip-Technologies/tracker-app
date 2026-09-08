import type { BillingCadence } from './billing';

export type BillingOffer = {
  cadence: BillingCadence;
  productId: string;
  offeringId: string;
  price: string;
  currency: string;
  amount: number;
  trial: string | null;
};

export function billingPurchaseFailure(error: unknown): 'cancelled' | 'pending' | 'account_mismatch' | 'failed' {
  const value = error as { code?: string | number; errorCode?: number; userCancelled?: boolean };
  const code = String(value?.errorCode ?? value?.code ?? '');
  if (value?.userCancelled === true || code === '1') return 'cancelled';
  if (code === '20') return 'pending';
  if (code === '7' || code === '13') return 'account_mismatch';
  return 'failed';
}

/** SDK identity changes and store sheets share one queue. A late store result must
 * finish under its original identity before another account can initialize it.
 */
export function createBillingSession() {
  let generation = 0;
  let owner: string | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(action: () => Promise<T>): Promise<T> => {
    const result = queue.then(action);
    queue = result.catch(() => undefined);
    return result;
  };
  return {
    serial,
    setOwner(next: string | null) {
      if (next === owner) return false;
      owner = next;
      generation += 1;
      return true;
    },
    capture() {
      if (!owner) throw new Error('Sign in before managing purchases.');
      const expected = generation;
      return () => {
        if (expected !== generation) throw new Error('The signed-in account changed. Reopen purchases for this account.');
      };
    }
  };
}
