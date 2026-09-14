import { invalidateAppDataCache } from '~~/server/db/repositories/appData'
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home'

/** Invalidate derived story reads without turning a committed mutation into a false failure. */
export async function invalidateStoryCaches(userId: string) {
  invalidateAppDataCache(userId)
  await invalidateHomeResurfacingCache(userId).catch(() => undefined)
}
