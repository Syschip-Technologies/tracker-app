type ViewMode = 'full' | 'current'

const PREF_KEY = 'view.preference.default'

export function useViewPreference() {
  const mode = useState<ViewMode>('view.preference', () => {
    if (import.meta.client) {
      const saved = localStorage.getItem(PREF_KEY) as ViewMode | null
      if (saved === 'full' || saved === 'current') return saved
    }
    return 'full'
  })

  const setMode = (value: ViewMode) => {
    mode.value = value
    if (import.meta.client) {
      localStorage.setItem(PREF_KEY, value)
    }
  }

  return { mode, setMode }
}
