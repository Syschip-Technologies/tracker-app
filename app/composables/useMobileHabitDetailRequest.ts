const MOBILE_HABIT_DETAIL_REQUEST_KEY = 'habits.mobile.detail.request'

export function useMobileHabitDetailRequest() {
  const habitId = useState<string | null>(MOBILE_HABIT_DETAIL_REQUEST_KEY, () => null)

  const open = (nextHabitId: string) => {
    habitId.value = nextHabitId
  }

  const consume = (consumedHabitId: string) => {
    if (habitId.value === consumedHabitId) habitId.value = null
  }

  return { habitId, open, consume }
}
