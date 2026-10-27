<!--
  Invariants:
  Owns the app frame, bottom tabs (hidden on /app/settings/* subpages and the /app/welcome first run) and content clearance. Android hardware Back closes the topmost useMobileOverlayBackStack entry before router.back().
  Header surface continues through the status-bar inset (main.css); system-bar contrast is set by useNativeCapabilities / plugins/capacitor-native.client.ts (dark surfaces -> light icons).
  Pages never add their own tab, Android-nav, home-indicator or keyboard padding. Sanctioned system-bar overrides that must restore on exit: AuthShell (light style), MobileStoryDetail (category status-bar color), AppPhotoSlideshowModal (hidden bar).
-->
<script setup lang="ts">
import { LIFE_SETUP_WELCOME_PATH } from '~/utils/firstRunLifeSetup'

const route = useRoute()
const router = useRouter()

const activeTab = computed(() => {
  if (route.path === '/app') return 'today'
  if (route.path.startsWith('/app/journal')) return 'journal'
  if (route.path.startsWith('/app/habits')) return 'habits'
  if (route.path.startsWith('/app/story')) return 'story'
  if (route.path.startsWith('/app/settings')) return 'settings'
  return null
})

const showBottomTabs = computed(() => route.path !== LIFE_SETUP_WELCOME_PATH
  && (route.path === '/app/settings' || !route.path.startsWith('/app/settings/')))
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
