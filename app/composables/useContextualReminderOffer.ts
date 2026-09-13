export function useContextualReminderOffer() {
  const api = useAppApi()
  const reminders = useReminders()
  const nativeCapabilities = useNativeCapabilities()
  const toast = useToast()
  const user = useSupabaseUser()
  const checking = useState('contextual-reminder-offer-checking', () => false)
  const shownForOwner = useState<string | null>('contextual-reminder-offer-owner', () => null)

  const activeUserId = () => String((user.value as { id?: string; sub?: string } | null)?.id
    || (user.value as { id?: string; sub?: string } | null)?.sub || '')

  async function checkAfterMeaningfulAction() {
    const expectedUserId = activeUserId()
    if (!expectedUserId || !nativeCapabilities.isNative() || checking.value
      || shownForOwner.value === expectedUserId) return
    checking.value = true
    try {
      await reminders.fetchSchedules()
      if (activeUserId() !== expectedUserId
        || reminders.settings.value?.contextualOfferState !== 'available') return
      const result = await api.fetchApi<{ claimed: boolean }>('/api/reminders/contextual-offer/claim', { method: 'POST' })
      if (!result.claimed || activeUserId() !== expectedUserId) return
      shownForOwner.value = expectedUserId
      toast.add({
        title: 'Set a daily check-in',
        description: 'Choose a time first. Permission is requested only when you enable delivery.',
        color: 'primary',
        actions: [
          { label: 'Set up', onClick: () => {
            if (activeUserId() === expectedUserId) void navigateTo('/app/settings/notifications')
          } },
          { label: 'Not now', color: 'neutral', variant: 'ghost', onClick: () => {
            if (activeUserId() !== expectedUserId) return
            void reminders.updateSettings({ contextualOfferState: 'dismissed' }).catch(() => {
              if (activeUserId() === expectedUserId) {
                toast.add({ title: 'Could not update reminder preferences', color: 'error' })
              }
            })
          } }
        ]
      })
    } catch {
      // This optional offer must never turn a successful save into a failure.
    } finally {
      checking.value = false
    }
  }

  return { checkAfterMeaningfulAction }
}
