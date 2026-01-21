type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const MAX_ENTRIES = 250;

const store = new Map<string, CacheEntry<unknown>>();

function isExpired(entry: CacheEntry<unknown>) {
  return entry.expiresAt > 0 && Date.now() > entry.expiresAt;
}

function pruneIfNeeded() {
  // Clear expired first
  for (const [key, entry] of store) {
    if (isExpired(entry)) {
      store.delete(key);
    }
  }

  // Simple LRU-ish eviction: Map preserves insertion order.
  while (store.size > MAX_ENTRIES) {
    const firstKey = store.keys().next().value as string | undefined;
    if (!firstKey) break;
    store.delete(firstKey);
  }
}

export function getInternalCache<T>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (isExpired(entry)) {
    store.delete(key);
    return null;
  }

  // Refresh recency
  store.delete(key);
  store.set(key, entry);
  return entry.value as T;
}

export function setInternalCache<T>(key: string, value: T, ttlMs: number) {
  pruneIfNeeded();
  store.set(key, { value, expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0 });
}

export function invalidateInternalCachePrefix(prefix: string) {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

