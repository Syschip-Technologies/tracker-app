// Native builds load media cross-origin with a signed token (server/utils/mediaAccess.ts). API payloads carry
// relative media paths; useAppApi rewrites them once, at the boundary, so every component renders them as-is.
const MEDIA_PATH_RE = /^\/api\/media\/[A-Za-z0-9_-]+(?:\/(?:thumb|display))?$/;

export function containsMediaPath(value: unknown): boolean {
  if (typeof value === 'string') return MEDIA_PATH_RE.test(value);
  if (Array.isArray(value)) return value.some(containsMediaPath);
  if (value && typeof value === 'object') return Object.values(value).some(containsMediaPath);
  return false;
}

export function rewriteMediaPaths<T>(value: T, origin: string, token: string): T {
  if (typeof value === 'string') {
    return (MEDIA_PATH_RE.test(value) ? `${origin}${value}?access=${encodeURIComponent(token)}` : value) as T;
  }
  if (Array.isArray(value)) return value.map(item => rewriteMediaPaths(item, origin, token)) as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewriteMediaPaths(item, origin, token)])) as T;
  }
  return value;
}
