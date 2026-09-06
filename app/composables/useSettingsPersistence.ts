export function useSettingsPersistence() {
  const { persistNow } = useUserPreferences()
  const haptics = useNativeHaptics()
  const toast = useToast()

  const persist = async () => {
    const saved = await persistNow()
    if (!saved) {
      void haptics.error()
      toast.add({
        title: 'Setting not saved',
        description: 'Check your connection and try again.',
        color: 'error',
        actions: [{ label: 'Retry', onClick: () => { void persist() } }]
      })
    }
    return saved
  }

  const commit = async (apply: () => void) => {
    apply()
    void haptics.selection()
    return await persist()
  }

  return { commit }
}
