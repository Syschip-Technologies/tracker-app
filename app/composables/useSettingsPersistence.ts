export type SettingsSaveState = 'idle' | 'saving' | 'saved' | 'failed'

export function useSettingsPersistence() {
  const { persistNow } = useUserPreferences()
  const haptics = useNativeHaptics()
  const saveState = useState<SettingsSaveState>('mobile.settings.save-state', () => 'idle')
  let savedTimer: ReturnType<typeof setTimeout> | null = null

  const persist = async () => {
    if (savedTimer) clearTimeout(savedTimer)
    saveState.value = 'saving'
    const saved = await persistNow()
    saveState.value = saved ? 'saved' : 'failed'
    if (saved) {
      void haptics.success()
      savedTimer = setTimeout(() => {
        saveState.value = 'idle'
        savedTimer = null
      }, 1400)
    } else {
      void haptics.error()
    }
    return saved
  }

  const commit = async (apply: () => void) => {
    apply()
    void haptics.selection()
    return await persist()
  }

  return {
    saveState: readonly(saveState),
    commit,
    persist
  }
}
