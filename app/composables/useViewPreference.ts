export type ViewMode = 'recent' | 'none'
export type DiaryLayout = 'month-flow' | 'calendar' | 'week-flow'

const PREF_KEY = 'view.preference.default'
const MONTH_FLOW_WEEK_SEPARATOR_KEY = 'view.preference.monthFlow.weekSeparator'
const DIARY_LAYOUT_KEY = 'view.preference.diaryLayout'

export function useViewPreference() {
  const mode = useState<ViewMode>('view.preference', () => {
    if (import.meta.client) {
      const saved = localStorage.getItem(PREF_KEY)
      if (saved === 'recent' || saved === 'none') {
        return saved as ViewMode
      }
      if (saved === 'full' || saved === 'current') {
        return 'recent'
      }
    }
    return 'recent'
  })

  const setMode = (value: ViewMode) => {
    mode.value = value
    if (import.meta.client) {
      localStorage.setItem(PREF_KEY, value)
    }
  }

  const showMonthFlowWeekSeparator = useState<boolean>('view.preference.monthFlowWeekSeparator', () => {
    if (import.meta.client) {
      return localStorage.getItem(MONTH_FLOW_WEEK_SEPARATOR_KEY) === 'true'
    }
    return false
  })

  const setMonthFlowWeekSeparator = (value: boolean) => {
    showMonthFlowWeekSeparator.value = value
    if (import.meta.client) {
      localStorage.setItem(MONTH_FLOW_WEEK_SEPARATOR_KEY, value ? 'true' : 'false')
    }
  }

  const diaryLayout = useState<DiaryLayout>('view.preference.diaryLayout', () => {
    if (import.meta.client) {
      const saved = localStorage.getItem(DIARY_LAYOUT_KEY)
      if (saved === 'month-flow' || saved === 'calendar' || saved === 'week-flow') {
        return saved as DiaryLayout
      }
    }
    return 'calendar'
  })

  const setDiaryLayout = (value: DiaryLayout) => {
    diaryLayout.value = value
    if (import.meta.client) {
      localStorage.setItem(DIARY_LAYOUT_KEY, value)
    }
  }

  return {
    mode,
    setMode,
    showMonthFlowWeekSeparator,
    setMonthFlowWeekSeparator,
    diaryLayout,
    setDiaryLayout
  }
}
