<script setup lang="ts">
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

onMounted(() => {
  hasMounted.value = true
  routeNativeLaunch()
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
