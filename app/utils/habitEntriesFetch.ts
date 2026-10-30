import { z } from 'zod'
import { HABIT_ENTRIES_REQUEST_MAX_IDS, habitEntrySchema, type HabitEntry } from '~~/lib/domain/habits'

const responseSchema = z.record(z.string(), z.array(habitEntrySchema))

type FetchApi = <T = unknown>(path: string, options?: Record<string, unknown>) => Promise<T>

/** Habit entries for any number of habits: one /api/habits/entries request per batch of ids, in parallel,
 * merged into one map keyed by habit id. Fails as a whole if any batch fails, like a single request. */
export async function fetchHabitEntriesInBatches(
  fetchApi: FetchApi,
  habitIds: string[],
  range: { from?: string; to?: string } = {},
  signal?: AbortSignal
): Promise<Record<string, HabitEntry[]>> {
  const batches: string[][] = []
  for (let start = 0; start < habitIds.length; start += HABIT_ENTRIES_REQUEST_MAX_IDS) {
    batches.push(habitIds.slice(start, start + HABIT_ENTRIES_REQUEST_MAX_IDS))
  }
  const responses = await Promise.all(batches.map(async ids => responseSchema.parse(
    await fetchApi('/api/habits/entries', { method: 'POST', body: { habitIds: ids, ...range }, ...(signal ? { signal } : {}) })
  )))
  return Object.assign({}, ...responses)
}
