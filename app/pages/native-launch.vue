<script setup lang="ts">
import { App } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'

definePageMeta({
  layout: false
})

const nativeUser = useSupabaseUser()
const nativeSession = useSupabaseSession()
const { ready: nativeAuthReady } = useAuthBootstrap()
const hasMounted = ref(false)
// useSignOut navigates here before clearing the session: show the sign-in choices, not the loading
// splash, and don't route back into the app.
const { signingOut } = useSignOut()
const showLaunchLoading = computed(() =>
  !hasMounted.value || !nativeAuthReady.value
  || (!signingOut.value && (!!nativeUser.value || !!nativeSession.value))
)

const routeNativeLaunch = () => {
  if (import.meta.server || !nativeAuthReady.value || signingOut.value) {
    return
  }

  if (nativeUser.value || nativeSession.value) {
    void navigateTo('/app', { replace: true })
  }
}

watch([nativeAuthReady, nativeUser, nativeSession], routeNativeLaunch, { immediate: true })

// OAuth can return while this page is showing: a cold launch from the allmydays://auth/callback link, or the
// user left /login before the browser finished. login.vue owns the exchange and its dedupe, so hand it over.
const forwardedAuthCallback = useState<string | null>('native-auth-callback-url', () => null)
const forwardAuthCallback = (url: string | null | undefined) => {
  if (!url || !isNativeAuthCallbackUrl(url) || wasNativeCallbackHandled(getNativeCallbackKey(url))) return
  forwardedAuthCallback.value = url
  void navigateTo('/login', { replace: true })
}
let authUrlListener: PluginListenerHandle | null = null

onMounted(() => {
  hasMounted.value = true
  routeNativeLaunch()
  if (!isCapacitorNativeRuntime()) return
  void App.getLaunchUrl().then(launch => forwardAuthCallback(launch?.url)).catch(() => undefined)
  void App.addListener('appUrlOpen', event => forwardAuthCallback(event.url)).then((listener) => {
    authUrlListener = listener
  })
})

onBeforeUnmount(() => {
  void authUrlListener?.remove()
  authUrlListener = null
})

const openAuth = (tab: 'signin' | 'signup' = 'signin') => {
  void navigateTo({
    path: '/login',
    query: tab === 'signup' ? { tab: 'signup' } : undefined
  })
}
</script>

<template>
  <AuthSplash
    :loading="showLaunchLoading"
    @start="openAuth('signup')"
    @sign-in="openAuth('signin')"
  />
</template>
