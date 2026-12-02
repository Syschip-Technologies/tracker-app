<!--
  Invariants:
  Beta feedback entry (HUMAN_TO_DO Q1): a floating button that opens the owner's Google Form, shown only while
  runtimeConfig.public.feedbackFormUrl holds the form's pre-filled link (empty = no button). The link gets the app
  version, platform and route pattern only; never account, journal or query data (utils/feedbackForm.ts).
  Signed-in app only, never the /app/welcome first run. Web: bottom-right pill on every app page. Mobile shell: a round
  icon above the bottom tabs, only on pages that show them, hidden while the native keyboard is open.
  It sits under every overlay (z-30; tabs are z-40, modals and drawers above), so it never covers a sheet or editor.
  Web: moves left by --app-floating-right-clearance, which a page with a fixed right panel sets (My Story).
  Native opens the form in the in-app browser; web opens a new tab.
-->
<script setup lang="ts">
import { LIFE_SETUP_WELCOME_PATH } from '~/utils/firstRunLifeSetup'
import { feedbackFormLink, feedbackScreen } from '~/utils/feedbackForm'
import { getCapacitorNativePlatform, isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'

const config = useRuntimeConfig()
const route = useRoute()
const { useMobileShell } = useMobileShellRuntime()
const keyboard = useNativeKeyboardState()
const mounted = ref(false)
const version = ref('')

const configured = computed(() => feedbackFormLink(config.public.feedbackFormUrl, { version: '', platform: '', screen: '' }))
const visible = computed(() => mounted.value && Boolean(configured.value)
  && route.path.startsWith('/app') && route.path !== LIFE_SETUP_WELCOME_PATH && !keyboard.visible.value
  && (!useMobileShell.value || route.path === '/app/settings' || !route.path.startsWith('/app/settings/')))

onMounted(async () => {
  mounted.value = true
  const env = String(config.public.appEnv || '')
  if (isCapacitorNativeRuntime()) {
    const info = await (await import('@capacitor/app')).App.getInfo().catch(() => null)
    version.value = [info ? `${info.version} (${info.build})` : 'app', env].filter(Boolean).join(' · ')
  } else {
    const build = String(config.public.sentry?.dist || config.public.sentry?.release || '').slice(0, 12)
    version.value = ['web', build, env].filter(Boolean).join(' · ')
  }
})

async function openFeedback() {
  const native = getCapacitorNativePlatform()
  const platform = native !== 'unknown' ? native : useMobileShell.value ? 'web (phone layout)' : 'web'
  const link = feedbackFormLink(config.public.feedbackFormUrl, { version: version.value || 'unknown', platform, screen: feedbackScreen(route) })
  if (!link) return
  if (isCapacitorNativeRuntime()) {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url: link }).catch(() => { window.location.assign(link) })
  } else {
    window.open(link, '_blank', 'noopener,noreferrer')
  }
}
</script>

<template>
  <div
    v-if="visible"
    class="app-feedback-button fixed z-30 rounded-full bg-default shadow-lg"
    :class="useMobileShell ? 'app-feedback-button--mobile' : 'app-feedback-button--web'"
  >
    <AppButton
      tone="primary"
      icon="i-lucide-message-square-plus"
      class="rounded-full"
      :class="useMobileShell ? 'size-11 justify-center' : ''"
      :square="useMobileShell"
      :size="useMobileShell ? 'lg' : 'md'"
      :label="useMobileShell ? undefined : 'Feedback'"
      :aria-label="useMobileShell ? 'Send feedback' : undefined"
      @click="openFeedback"
    />
  </div>
</template>

<style scoped>
.app-feedback-button--web {
  right: calc(1.25rem + var(--app-floating-right-clearance, 0px));
  bottom: 1.25rem;
}
.app-feedback-button--mobile {
  right: max(1rem, calc(var(--native-safe-area-right) + 0.75rem));
  bottom: calc(var(--mobile-tabbar-height) + var(--mobile-tabbar-overhang) + var(--mobile-home-indicator-height) + var(--native-safe-area-bottom) + 0.75rem);
}
</style>
