import { ref, computed } from 'vue'

export type HabitEntry = {
  id: string
  habitId: string
  entryDate: string
  valueNumber: number | null
  valueCount: number | null
}

export function useHabitEntries() {
  const map = ref<Record<string, HabitEntry[]>>({}) // habitId -> entries
  const loading = ref(false)
  const error = ref<string | null>(null)

  const byDate = computed(() => {
    const out: Record<string, Record<string, HabitEntry>> = {}
    Object.values(map.value).forEach(list => {
      list.forEach(e => {
        const d = e.entryDate
        out[d] ||= {}
        out[d][e.habitId] = e
      })
    })
    return out
  })

  const fetchEntries = async (habitIds: string[], params: { from?: string; to?: string } = {}) => {
    if (!habitIds.length) return
    loading.value = true
    error.value = null
    try {
      const res = await $fetch<Record<string, HabitEntry[]>>('/api/habits/entries', { // implement route later
        method: 'POST',
        body: { habitIds, ...params }
      })
      map.value = res
    } catch (e: any) {
      const msg = (e?.data as any)?.message || e?.message || 'Failed to load entries'
      error.value = msg
    } finally {
      loading.value = false
    }
  }

  const upsertLocal = (entry: HabitEntry) => {
    const list = map.value[entry.habitId] ? [...map.value[entry.habitId]] : []
    const idx = list.findIndex((e) => e.entryDate === entry.entryDate)
    if (idx === -1) list.push(entry)
    else list.splice(idx, 1, entry)
    map.value = { ...map.value, [entry.habitId]: list }
  }

  return { map, byDate, loading, error, fetchEntries, upsertLocal }
}
