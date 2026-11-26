/** Error every web-billing provider adapter throws, so the provider-neutral sync, checkout and
 * refund code can tell a permanent rejection (`retryable: false`, never re-sent as-is) from a
 * transient failure (network, 429, 5xx) that a later sync retries. */
export class WebProviderError extends Error {
  constructor(readonly code: string, readonly retryable: boolean, readonly status = 0) {
    super(code);
  }
}
