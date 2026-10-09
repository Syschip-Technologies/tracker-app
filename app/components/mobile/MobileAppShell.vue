<!--
  Invariants:
  Owns safe areas, the app frame, bottom navigation and content clearance, and runtime system-bar contrast. The header surface continues through the status-bar inset with the shared header boundary; dark surfaces get light system icons and vice versa.
  System bars stay visible on ordinary screens. Pages must not simulate native insets, set system-bar styles, or add their own bottom-tab/Android-nav/home-indicator/keyboard padding.
-->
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
    <div class="mobile-native-status-bar-surface" aria-hidden="true" />
    <main
      class="mobile-app-content"
      :class="{
        'mobile-app-content-without-tabs': !showBottomTabs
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
