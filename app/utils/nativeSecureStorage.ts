type NativeSecureStorageValue = string | number | boolean | Record<string, unknown> | unknown[]

async function getSecureStorage() {
  if (!isCapacitorNativeRuntime()) {
    return null
  }

  const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
  return SecureStorage
}

export async function nativeSecureGet<T = NativeSecureStorageValue>(key: string): Promise<T | null> {
  const storage = await getSecureStorage()
  if (!storage) {
    return null
  }

  const value = await storage.get(key)
  return value as T | null
}

export async function nativeSecureSet(key: string, value: NativeSecureStorageValue): Promise<void> {
  const storage = await getSecureStorage()
  if (!storage) {
    return
  }

  await storage.set(key, value)
}

export async function nativeSecureRemove(key: string): Promise<void> {
  const storage = await getSecureStorage()
  if (!storage) {
    return
  }

  await storage.remove(key)
}
