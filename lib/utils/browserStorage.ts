export type BrowserStorageKind = 'session' | 'local';

const getStorage = (kind: BrowserStorageKind): Storage | null => {
  if (!import.meta.client) return null;
  try {
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
};

export const readJsonFromStorage = <T>(kind: BrowserStorageKind, key: string): T | null => {
  const storage = getStorage(kind);
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

export const writeJsonToStorage = (kind: BrowserStorageKind, key: string, value: unknown) => {
  const storage = getStorage(kind);
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

export const readStringFromStorage = (kind: BrowserStorageKind, key: string) => {
  const storage = getStorage(kind);
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

export const writeStringToStorage = (kind: BrowserStorageKind, key: string, value: string) => {
  const storage = getStorage(kind);
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

export const removeStorageKey = (kind: BrowserStorageKind, key: string) => {
  const storage = getStorage(kind);
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // ignore storage removal failures
  }
};
