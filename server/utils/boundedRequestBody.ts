import { createError, getHeader, getRequestWebStream, type H3Event } from 'h3';

function payloadTooLarge(message: string) {
  return createError({ statusCode: 413, statusMessage: message });
}

function asBytes(value: unknown): Uint8Array | null {
  if (value == null) return null;
  if (value instanceof Uint8Array) return value;
  if (typeof value === 'string') return new TextEncoder().encode(value);
  return null;
}

export async function readBoundedRequestBytes(event: H3Event, maxBytes: number, message: string) {
  const rawDeclaredLength = getHeader(event, 'content-length');
  if (rawDeclaredLength) {
    const declaredLength = Number(rawDeclaredLength);
    if (!Number.isFinite(declaredLength) || declaredLength < 0) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid Content-Length' });
    }
    if (declaredLength > maxBytes) throw payloadTooLarge(message);
  }

  const existing = asBytes((event as H3Event & { _requestBody?: unknown })._requestBody);
  if (existing) {
    if (existing.byteLength > maxBytes) throw payloadTooLarge(message);
    return existing;
  }

  // Nitro's Workers entry forwards a body only for POST/PUT/PATCH; a DELETE body stays on the original Request,
  // and h3's fallback stream for it never ends (the runtime cancels the request as hung).
  const platformRequest = (event.context as { _platform?: { cloudflare?: { request?: Request } } })._platform?.cloudflare?.request;
  const stream = platformRequest && !/^(post|put|patch)$/i.test(platformRequest.method)
    ? platformRequest.body
    : getRequestWebStream(event);
  if (!stream) {
    const empty = new Uint8Array();
    (event as H3Event & { _requestBody?: unknown })._requestBody = empty;
    return empty;
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw payloadTooLarge(message);
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // H3 checks this before the original Node or Web stream, so downstream parsers
  // consume the already-bounded bytes in both runtimes.
  (event as H3Event & { _requestBody?: unknown })._requestBody = body;
  return body;
}

export async function readBoundedJsonBody<T = unknown>(event: H3Event, maxBytes: number, message: string): Promise<T> {
  const bytes = await readBoundedRequestBytes(event, maxBytes, message);
  if (!bytes.byteLength) throw createError({ statusCode: 400, statusMessage: 'Expected a JSON request body' });
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid JSON request body' });
  }
}
