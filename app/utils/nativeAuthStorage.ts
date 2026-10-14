import { combineChunks, isChunkLike, parseCookieHeader, serializeCookieHeader, stringFromBase64URL } from '@supabase/ssr'

type AsyncStorage = {
  getItem: (key: string) => Promise<string | null>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
}
type LegacyStorage = {
  local: Pick<Storage, 'getItem' | 'removeItem'> | null
  cookies: () => string
  expireCookie: (value: string) => void
}

/** Migrate only after a successful secure write; a device-store failure must not erase the old login. */
export function createNativeAuthStorage(secure: AsyncStorage, legacy: LegacyStorage): AsyncStorage {
  function clearLegacy(key: string) {
    legacy.local?.removeItem(key)
    for (const cookie of parseCookieHeader(legacy.cookies())) {
      if (isChunkLike(cookie.name, key)) {
        legacy.expireCookie(serializeCookieHeader(cookie.name, '', { path: '/', maxAge: 0 }))
      }
    }
  }

  return {
    async getItem(key) {
      const current = await secure.getItem(key)
      if (current !== null) {
        clearLegacy(key)
        return current
      }
      const cookies = parseCookieHeader(legacy.cookies())
      const cookie = await combineChunks(key, async name => cookies.find(item => item.name === name)?.value)
      const value = cookie
        ? cookie.startsWith('base64-') ? stringFromBase64URL(cookie.slice(7)) : cookie
        : legacy.local?.getItem(key) ?? null
      if (value !== null) {
        await secure.setItem(key, value)
        clearLegacy(key)
      }
      return value
    },
    async setItem(key, value) {
      await secure.setItem(key, value)
      clearLegacy(key)
    },
    async removeItem(key) {
      // Clear both sources so sign-out cannot resurrect a previously migrated session.
      clearLegacy(key)
      await secure.removeItem(key)
    }
  }
}
