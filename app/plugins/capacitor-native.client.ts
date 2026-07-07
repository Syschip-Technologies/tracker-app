import { App } from '@capacitor/app'

export default defineNuxtPlugin(async () => {
  if (!isCapacitorNativeRuntime()) {
    return
  }

  const router = useRouter()
  const supabase = useSupabaseClient()
  const homeData = useHomeData()
  const todayKey = useTodayKeyState()

  await App.addListener('appStateChange', async ({ isActive }) => {
    if (!isActive || router.currentRoute.value.path !== '/app') {
      return
    }

    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) {
        return
      }

      await homeData.refresh({
        force: true,
        silent: true,
        forDate: todayKey.value
      })
    } catch (error) {
      console.warn('[capacitor] failed to refresh Today after resume', error)
    }
  })
})
