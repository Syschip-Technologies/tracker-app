<script setup lang="ts">
const route = useRoute()
const router = useRouter()

const activeTab = computed(() => {
  if (route.path === '/app') return 'today'
  if (route.path === '/app/mobile-shell-preview') return 'journal'
  if (route.path.startsWith('/app/journal')) return 'journal'
  if (route.path.startsWith('/app/habits')) return 'habits'
  if (route.path.startsWith('/app/story')) return 'story'
  if (route.path.startsWith('/app/settings')) return 'settings'
  return null
})

const showBottomTabs = computed(() => route.path === '/app/settings' || !route.path.startsWith('/app/settings/'))
const isSettingsSurface = computed(() => route.path.startsWith('/app/settings'))
const overlayBackStack = useMobileOverlayBackStack()
let nativeBackHandle: { remove: () => Promise<void> } | null = null

onMounted(async () => {
  if (!isCapacitorNativeRuntime()) return
  const { App } = await import('@capacitor/app')
  nativeBackHandle = await App.addListener('backButton', ({ canGoBack }) => {
    const entry = overlayBackStack.value.at(-1)
    if (entry) {
      entry.close()
      return
    }
    if (canGoBack) void router.back()
  })
})
onBeforeUnmount(() => { void nativeBackHandle?.remove() })
</script>

<template>
  <div class="mobile-app-frame min-h-dvh bg-default text-default" :data-has-bottom-tabs="showBottomTabs">
    <main
      class="mobile-app-content"
      :class="{
        'mobile-app-content-without-tabs': !showBottomTabs,
        'mobile-app-content-settings': isSettingsSurface
      }"
    >
      <slot />
    </main>
    <MobileBottomTabs
      v-if="showBottomTabs"
      :active-key="activeTab"
    />
  </div>
</template>
