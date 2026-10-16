<script setup lang="ts">
const props = withDefaults(defineProps<{
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{
  start: []
  signIn: []
}>()
const native = useNativeCapabilities()
// In the apps the static copy in app/spa-loading-template.html stays over this screen while it is loading and
// fades out when loading ends, revealing this one: geometry is in px, identical to that copy (design/brand/gen_kit.py
// "Splash group"), so text scaling of the root size cannot make it differ. Nothing may move, scale or fade in;
// that copy already played the entrance on Android. Only the web plays it here.
const continuesNativeSplash = isCapacitorNativeRuntime()
const launchHolds = useLaunchSplashHolds()
let holding = false

onMounted(async () => {
  if (!isCapacitorNativeRuntime()) return
  watch(() => props.loading, (loading) => {
    if (loading && !holding) launchHolds.value++
    else if (!loading && holding) launchHolds.value--
    holding = loading
    if (!loading) releaseLaunchSplash()
  }, { immediate: true })
  await native.setStatusBarStyleForSurface('dark')
})
onBeforeUnmount(() => {
  if (holding) launchHolds.value--
  holding = false
})
</script>

<template>
  <Transition name="auth-splash-fade" :appear="!continuesNativeSplash">
    <div class="auth-splash-surface native-safe-area-inset relative isolate flex min-h-dvh flex-col items-center justify-end overflow-hidden bg-[linear-gradient(152deg,var(--color-blue-950)_0%,var(--color-blue-700)_54%,var(--color-teal-600)_118%)] px-5 pb-[max(1.5rem,var(--native-safe-area-bottom))] pt-8 font-['Outfit',var(--font-display),sans-serif] text-white">
      <div aria-hidden="true" class="auth-splash-orb -right-[112px] -top-[80px] size-[288px]" />
      <div aria-hidden="true" class="auth-splash-orb auth-splash-orb-delayed bottom-[112px] -left-[88px] size-[208px]" />

      <!-- One group (tile, name, tagline) centred 16px above the screen's middle, as the iOS launch screen draws it;
           sizes and gaps are gen_kit.py SPLASH_* and the name and tagline are its outlined SVGs. The loading dots
           hang below without moving the group. -->
      <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-[20px] pb-[32px] text-center">
        <div class="relative flex flex-col items-center">
          <!-- The full-colour mark never sits on brand blue: it gets the app-icon tile (gen_kit SPLASH_TILE, TILE_SKY;
               the translate is gen_kit.mass_lift, the visual centre). -->
          <span class="relative z-[1] grid size-[96px] place-items-center rounded-[25.6px] bg-[linear-gradient(180deg,#DFE9FF,#B5CBFF)] shadow-[0_12px_24px_-8px_rgb(15_23_42/0.45)]" :class="{ 'auth-splash-logo-wrap': !continuesNativeSplash }">
            <Logo class="h-[72.96px] -translate-y-[2.97%]" />
          </span>
          <h1 class="mt-[32px] flex justify-center" :class="{ 'auth-splash-rise': !continuesNativeSplash }">
            <span class="sr-only">All My Days</span>
            <BrandWordmark class="h-[30.4px]" />
          </h1>
          <p class="mt-[14px]" :class="{ 'auth-splash-rise-delayed': !continuesNativeSplash }">
            <span class="sr-only">Keep your days. See your story.</span>
            <span aria-hidden="true" class="auth-splash-tagline" />
          </p>
          <div v-if="props.loading" class="absolute left-1/2 top-full mt-[28px] flex -translate-x-1/2 gap-[6px]" role="status" aria-live="polite">
            <span aria-hidden="true" class="auth-loading-dot" /><span aria-hidden="true" class="auth-loading-dot" /><span aria-hidden="true" class="auth-loading-dot" />
            <span class="sr-only">Loading</span>
          </div>
        </div>
      </div>

      <div v-if="!props.loading" class="auth-splash-actions mb-[clamp(2.5rem,9vh,6rem)] flex w-[min(100%,24rem)] flex-col items-center text-center">
        <UButton
          color="neutral"
          variant="solid"
          size="xl"
          class="min-h-[3.125rem] min-w-44 justify-center px-8 rounded-[0.9rem] !bg-white text-center text-sm font-bold !text-blue-800 shadow-md sm:text-base"
          @click="emit('start')"
        >
          Get Started
        </UButton>
        <p class="mt-1 text-[13px] text-white/70 sm:text-sm">
          Already have an account?
          <UButton color="neutral" variant="link" class="-ml-1.5 min-h-11 !px-1.5 text-[13px] font-bold !text-white sm:text-sm" @click="emit('signIn')">
            Sign in
          </UButton>
        </p>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.auth-splash-surface { color-scheme: dark; }
.auth-splash-orb {
  position: absolute;
  z-index: -1;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.09);
  filter: blur(1px);
  animation: auth-orb-breathe 7s ease-in-out infinite;
}
.auth-splash-orb-delayed { animation-delay: -3.5s; }
/* gen_kit.py tagline(): Outfit 14px / 1.6, 0.035em, two centred lines, white 75%. */
.auth-splash-tagline {
  display: block;
  height: 44.8px;
  aspect-ratio: 106.064 / 44.8;
  background-color: rgb(255 255 255 / 0.75);
  -webkit-mask: url('/brand/tagline.svg?v=1') center / contain no-repeat;
  mask: url('/brand/tagline.svg?v=1') center / contain no-repeat;
}
.auth-splash-logo-wrap { animation: auth-logo-arrive 520ms cubic-bezier(.22,1,.36,1) both; }
.auth-splash-rise { animation: auth-rise-in 420ms 100ms ease-out both; }
.auth-splash-rise-delayed { animation: auth-rise-in 420ms 160ms ease-out both; }
.auth-splash-actions { animation: auth-rise-in 440ms 220ms ease-out both; }
.auth-loading-dot {
  width: 6.72px;
  height: 6.72px;
  border-radius: 999px;
  background: white;
  animation: auth-dot-wave 1.2s ease-in-out infinite;
}
.auth-loading-dot:nth-child(2) { animation-delay: 160ms; }
.auth-loading-dot:nth-child(3) { animation-delay: 320ms; }
@keyframes auth-logo-arrive {
  from { opacity: 0; transform: scale(.76); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes auth-rise-in {
  from { opacity: 0; transform: translateY(.65rem); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes auth-orb-breathe {
  0%, 100% { transform: scale(1); opacity: .72; }
  50% { transform: scale(1.08); opacity: 1; }
}
@keyframes auth-dot-wave {
  0%, 60%, 100% { opacity: .3; transform: translateY(0); }
  30% { opacity: 1; transform: translateY(-4px); }
}
.auth-splash-fade-leave-active { transition: opacity 220ms ease; }
.auth-splash-fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .auth-splash-orb,
  .auth-splash-logo-wrap,
  .auth-splash-rise,
  .auth-splash-rise-delayed,
  .auth-splash-actions,
  .auth-loading-dot { animation: none !important; }
}
</style>
