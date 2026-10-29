const defaultRuntimeConfig = {
  hubRemoteDev: {},
  public: {
    appEnv: 'test',
    webOrigin: 'http://app.example.test',
    analytics: { enabled: false },
    posthog: {}
  }
};

let runtimeConfig: any = defaultRuntimeConfig;

export function setRuntimeConfigForTesting(value: any) {
  runtimeConfig = value ?? defaultRuntimeConfig;
}

export function useRuntimeConfig() {
  return runtimeConfig;
}

// In-memory stand-in for Nitro storage mounts (the deletion ledger uses `kv`).
type StoredItem = { value: unknown; ttl?: number };
const storageMounts = new Map<string, Map<string, StoredItem>>();
let storageFailure: Error | null = null;

export function setStorageFailureForTesting(error: Error | null) {
  storageFailure = error;
}

export function storageItemsForTesting(base: string) {
  return storageMounts.get(base) ?? new Map<string, StoredItem>();
}

export function useStorage(base = '') {
  if (!storageMounts.has(base)) storageMounts.set(base, new Map());
  const items = storageMounts.get(base)!;
  const guard = () => { if (storageFailure) throw storageFailure; };
  return {
    async setItem(key: string, value: unknown, options?: { ttl?: number }) { guard(); items.set(key, { value, ttl: options?.ttl }); },
    async getItem<T>(key: string) { guard(); return (items.get(key)?.value ?? null) as T | null; },
    async getKeys(prefix = '') { guard(); return [...items.keys()].filter(key => key.startsWith(prefix)); },
    async removeItem(key: string) { guard(); items.delete(key); },
    async clear() { items.clear(); }
  };
}

// Server code calls Nitro's auto-imported `useStorage` as a global.
(globalThis as any).useStorage = useStorage;
