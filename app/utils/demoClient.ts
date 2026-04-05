import type { DayEntry } from '~~/lib/domain/appData'
import type { Habit } from '~~/lib/domain/habits'

const DEMO_JOURNAL_OVERLAY_KEY = 'tracker.demo.journal-overlay.v1'
const DEMO_HABITS_OVERLAY_KEY = 'tracker.demo.habits-overlay.v1'

export type DemoJournalOverlay = Record<string, DayEntry | null>
export type DemoHabitsOverlay = {
  added: Habit[]
  removed: string[]
}

const readStorageJson = <T>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function loadDemoJournalOverlay(): DemoJournalOverlay {
  return readStorageJson<DemoJournalOverlay>(DEMO_JOURNAL_OVERLAY_KEY, {})
}

export function saveDemoJournalOverlay(overlay: DemoJournalOverlay) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(DEMO_JOURNAL_OVERLAY_KEY, JSON.stringify(overlay))
  } catch { /* ignore */ }
}

export function loadDemoHabitsOverlay(): DemoHabitsOverlay {
  const overlay = readStorageJson<DemoHabitsOverlay>(DEMO_HABITS_OVERLAY_KEY, { added: [], removed: [] })
  return {
    added: Array.isArray(overlay?.added) ? overlay.added : [],
    removed: Array.isArray(overlay?.removed) ? overlay.removed.filter((value): value is string => typeof value === 'string') : []
  }
}

export function saveDemoHabitsOverlay(overlay: DemoHabitsOverlay) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(DEMO_HABITS_OVERLAY_KEY, JSON.stringify(overlay))
  } catch { /* ignore */ }
}

export function clearDemoClientCaches() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('tracker.journal.v1');
    localStorage.removeItem('tracker.journal.last.v1');
    localStorage.removeItem(DEMO_JOURNAL_OVERLAY_KEY)
    localStorage.removeItem(DEMO_HABITS_OVERLAY_KEY)
  } catch { /* ignore */ }
  try {
    sessionStorage.removeItem('pendingVerificationEmail');
  } catch { /* ignore */ }
}
