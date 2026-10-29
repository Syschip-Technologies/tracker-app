type NativeSecureStorageValue = string | number | boolean | Record<string, unknown> | unknown[]
type SecureStorageModule = typeof import('@aparajita/capacitor-secure-storage')
type SecureStorageAccessor = { storage: SecureStorageModule['SecureStorage'] }

let secureStorageAccessorPromise: Promise<SecureStorageAccessor> | null = null

async function getSecureStorageAccessor(): Promise<SecureStorageAccessor | null> {
  if (!isCapacitorNativeRuntime()) {
    return null
  }

  secureStorageAccessorPromise ||= import('@aparajita/capacitor-secure-storage')
    .then((module) => ({ storage: module.SecureStorage }))
  return await secureStorageAccessorPromise
}

export async function nativeSecureGet<T = NativeSecureStorageValue>(key: string): Promise<T | null> {
  const secureStorage = await getSecureStorageAccessor()
  if (!secureStorage) {
    return null
  }

  const value = await secureStorage.storage.get(key)
  return value as T | null
}

export async function nativeSecureSet(key: string, value: NativeSecureStorageValue): Promise<void> {
  const secureStorage = await getSecureStorageAccessor()
  if (!secureStorage) {
    return
  }

  await secureStorage.storage.set(key, value)
}

export async function nativeSecureRemove(key: string): Promise<void> {
  const secureStorage = await getSecureStorageAccessor()
  if (!secureStorage) {
    return
  }

  await secureStorage.storage.remove(key)
}
