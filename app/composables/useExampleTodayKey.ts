import { todayKey } from '~/utils/dates'

// Examples follow the viewing day, not the date the account first saw them.
export function useExampleTodayKey() {
  const dateKey = useState('examples.today-key', todayKey)
  let midnightTimer: ReturnType<typeof setTimeout> | null = null

  const refresh = () => {
    dateKey.value = todayKey()
    if (midnightTimer) clearTimeout(midnightTimer)
    const now = new Date()
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    midnightTimer = setTimeout(refresh, Math.max(1000, nextMidnight.getTime() - now.getTime() + 250))
  }
  const refreshWhenVisible = () => {
    if (document.visibilityState === 'visible') refresh()
  }

  onMounted(() => {
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refreshWhenVisible)
  })
  onBeforeUnmount(() => {
    if (midnightTimer) clearTimeout(midnightTimer)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refreshWhenVisible)
  })

  return dateKey
}
