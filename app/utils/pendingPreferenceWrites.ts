import { userPreferencesPatchSchema, type UserPreferences } from '~~/lib/domain/userPreferences'

type Patch = Partial<UserPreferences>
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const keyFor = (userId: string) => `tracker.user.preferences.pending.v1.${userId}`
const browserStorage = (): PreferenceStorage | null => {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

export function readPendingPreferences(userId: string, storage = browserStorage()): Patch {
  try {
    const parsed = userPreferencesPatchSchema.safeParse(JSON.parse(storage?.getItem(keyFor(userId)) || '{}'))
    return parsed.success ? parsed.data : {}
  } catch { return {} }
}

export function writePendingPreferences(userId: string, patch: Patch, storage = browserStorage()): boolean {
  if (!storage) return false
  try {
    if (Object.keys(patch).length) storage.setItem(keyFor(userId), JSON.stringify(patch))
    else storage.removeItem(keyFor(userId))
    return true
  } catch { return false }
}

export function remainingPreferencePatch(pending: Patch, confirmed: Patch): Patch {
  return Object.fromEntries(Object.entries(pending).filter(([key, value]) =>
    JSON.stringify(value) !== JSON.stringify(confirmed[key as keyof UserPreferences]))) as Patch
}
