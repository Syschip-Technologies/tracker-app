<script setup lang="ts">
definePageMeta({
  layout: false
})

const nativeUser = useSupabaseUser()
const nativeSession = useSupabaseSession()
const { ready: nativeAuthReady } = useAuthBootstrap()

const routeNativeLaunch = () => {
  if (import.meta.server || !nativeAuthReady.value) {
    return
  }

  void navigateTo(nativeUser.value || nativeSession.value ? '/app' : '/login', { replace: true })
}

watch([nativeAuthReady, nativeUser, nativeSession], routeNativeLaunch, { immediate: true })

onMounted(routeNativeLaunch)
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-6">
    <div class="flex flex-col items-center gap-3 text-center">
      <Logo class="h-10 w-10" />
      <div class="text-base font-semibold">All My Days</div>
      <UIcon name="i-lucide-loader-circle" class="h-6 w-6 animate-spin text-primary" />
    </div>
  </div>
</template>
