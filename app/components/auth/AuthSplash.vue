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
// On iOS this screen takes over from the launch screen (LaunchScreen.storyboard, drawn from the same geometry in
// design/brand/gen_kit.py "Splash group"), so nothing may move, scale or fade in there. Android's system splash can
// only show the tile, so Android and the web play the entrance animation instead.
const continuesNativeSplash = isCapacitorNativeRuntime() && getCapacitorNativePlatform() === 'ios'

onMounted(async () => {
  if (!isCapacitorNativeRuntime()) return
  await native.setStatusBarStyleForSurface('dark')
})
</script>

<template>
  <Transition name="auth-splash-fade" :appear="!continuesNativeSplash">
    <div class="auth-splash-surface native-safe-area-inset relative isolate flex min-h-dvh flex-col items-center justify-end overflow-hidden bg-[linear-gradient(152deg,var(--color-blue-950)_0%,var(--color-blue-700)_54%,var(--color-teal-600)_118%)] px-5 pb-[max(1.5rem,var(--native-safe-area-bottom))] pt-8 font-['Outfit',var(--font-display),sans-serif] text-white">
      <div aria-hidden="true" class="auth-splash-orb -right-28 -top-20 size-72" />
      <div aria-hidden="true" class="auth-splash-orb auth-splash-orb-delayed bottom-28 -left-[5.5rem] size-52" />

      <!-- One group (tile, name, tagline) centred 16px above the screen's middle, as the iOS launch screen draws it;
           sizes and gaps are gen_kit.py SPLASH_* and the name and tagline are its outlined SVGs. The loading dots
           hang below without moving the group. -->
      <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 pb-8 text-center">
        <div class="relative flex flex-col items-center">
          <!-- The full-colour mark never sits on brand blue: it gets the app-icon tile (gen_kit SPLASH_TILE, TILE_SKY;
               the translate is gen_kit.mass_lift, the visual centre). -->
          <span class="relative z-[1] grid size-[6rem] place-items-center rounded-[1.6rem] bg-[linear-gradient(180deg,#DFE9FF,#B5CBFF)] shadow-[0_0.75rem_1.5rem_-0.5rem_rgb(15_23_42/0.45)]" :class="{ 'auth-splash-logo-wrap': !continuesNativeSplash }">
            <Logo class="h-[4.56rem] -translate-y-[2.97%]" />
          </span>
          <h1 class="mt-8 flex justify-center" :class="{ 'auth-splash-rise': !continuesNativeSplash }">
            <span class="sr-only">All My Days</span>
            <BrandWordmark class="h-[1.9rem]" />
          </h1>
          <p class="mt-3.5" :class="{ 'auth-splash-rise-delayed': !continuesNativeSplash }">
            <span class="sr-only">Keep your days. See your story.</span>
            <span aria-hidden="true" class="auth-splash-tagline" />
          </p>
          <div v-if="props.loading" class="absolute left-1/2 top-full mt-7 flex -translate-x-1/2 gap-1.5" role="status" aria-live="polite">
            <span class="sr-only">Loading</span>
            <span aria-hidden="true" class="auth-loading-dot" /><span aria-hidden="true" class="auth-loading-dot" /><span aria-hidden="true" class="auth-loading-dot" />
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
  height: 2.8rem;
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
  width: .42rem;
  height: .42rem;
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
  30% { opacity: 1; transform: translateY(-.25rem); }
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
