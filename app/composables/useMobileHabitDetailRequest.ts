const MOBILE_HABIT_DETAIL_REQUEST_KEY = 'habits.mobile.detail.request'
const MOBILE_HABIT_DETAIL_CLOSE_REVISION_KEY = 'habits.mobile.detail.closeRevision'

export function useMobileHabitDetailRequest() {
  const habitId = useState<string | null>(MOBILE_HABIT_DETAIL_REQUEST_KEY, () => null)
  const logDate = useState<string | null>('habits.mobile.detail.logDate', () => null)
  const closeRevision = useState<number>(MOBILE_HABIT_DETAIL_CLOSE_REVISION_KEY, () => 0)

  const open = (nextHabitId: string, dateToLog: string | null = null) => {
    logDate.value = dateToLog
    habitId.value = nextHabitId
  }

  const consume = (consumedHabitId: string) => {
    if (habitId.value === consumedHabitId) {
      habitId.value = null
      logDate.value = null
    }
  }

  const close = () => {
    habitId.value = null
    logDate.value = null
    closeRevision.value += 1
  }

  return { habitId, logDate, closeRevision, open, consume, close }
}
