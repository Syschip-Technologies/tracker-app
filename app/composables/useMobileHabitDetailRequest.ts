const MOBILE_HABIT_DETAIL_REQUEST_KEY = 'habits.mobile.detail.request'
const MOBILE_HABIT_DETAIL_CLOSE_REVISION_KEY = 'habits.mobile.detail.closeRevision'

export function useMobileHabitDetailRequest() {
  const habitId = useState<string | null>(MOBILE_HABIT_DETAIL_REQUEST_KEY, () => null)
  const closeRevision = useState<number>(MOBILE_HABIT_DETAIL_CLOSE_REVISION_KEY, () => 0)

  const open = (nextHabitId: string) => {
    habitId.value = nextHabitId
  }

  const consume = (consumedHabitId: string) => {
    if (habitId.value === consumedHabitId) habitId.value = null
  }

  const close = () => {
    habitId.value = null
    closeRevision.value += 1
  }

  return { habitId, closeRevision, open, consume, close }
}
