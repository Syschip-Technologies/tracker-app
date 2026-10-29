export function useSettingsPersistence() {
  const { persistNow } = useUserPreferences()
  const haptics = useNativeHaptics()
  const toast = useToast()

  const persist = async (patch?: Parameters<typeof persistNow>[0]) => {
    const saved = await persistNow(patch)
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

  return { commit, persist }
}
