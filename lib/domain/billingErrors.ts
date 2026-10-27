import type { QuotaResource } from './billing';

const quotaResources = new Set<QuotaResource>([
  'active_habits',
  'story_items',
  'storage_bytes'
]);

export type BillingMutationProblem = {
  code: 'quota_exceeded' | 'billing_unavailable' | 'access_archived';
  resource: QuotaResource | null;
  message: string;
  used: number | null;
  limit: number | null;
  requestedDelta: number | null;
  remainingCapacity: number | null;
};

function nonnegativeInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function billingMutationProblem(error: unknown): BillingMutationProblem | null {
  const queue: unknown[] = [error];
  const seen = new Set<unknown>();
  let fallbackMessage = '';
  for (let depth = 0; queue.length && depth < 20; depth += 1) {
    const value = queue.shift();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    const record = value as Record<string, unknown>;
    const message = [record.statusMessage, record.message]
      .find(candidate => typeof candidate === 'string' && candidate.trim()) as string | undefined;
    if (message && !fallbackMessage) fallbackMessage = message;
    const code = record.code;
    if (code === 'access_archived') {
      return {
        code, resource: null, used: null, limit: null, requestedDelta: null, remainingCapacity: null,
        message: (typeof record.message === 'string' && record.message.trim()) || message || fallbackMessage
          || 'Your free trial has ended. Get Pro to add or change things.'
      };
    }
    if (code === 'quota_exceeded' || code === 'billing_unavailable') {
      const rawResource = record.resource;
      const resource = typeof rawResource === 'string' && quotaResources.has(rawResource as QuotaResource)
        ? rawResource as QuotaResource
        : null;
      return {
        code,
        resource,
        used: nonnegativeInteger(record.used),
        limit: nonnegativeInteger(record.limit),
        requestedDelta: nonnegativeInteger(record.requestedDelta),
        remainingCapacity: nonnegativeInteger(record.remainingCapacity),
        message: message || fallbackMessage || (code === 'quota_exceeded'
          ? 'This plan allowance has been reached.'
          : 'Billing verification is temporarily unavailable. Retry shortly.')
      };
    }
    queue.push(record.data, record.cause, record.response, record._data);
  }
  return null;
}
