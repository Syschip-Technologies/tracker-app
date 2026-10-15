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
// In the app this screen takes over from the native launch splash (design/brand/gen_kit.py splash_body): the tile
// must not move, scale or fade in, so only the web plays the entrance animation.
const continuesNativeSplash = isCapacitorNativeRuntime()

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

      <!-- The tile's centre sits at the centre of the screen, where the native launch splash draws it (the
           7.5rem wrap's half-height), and the name, tagline and loading dots hang below it. -->
      <div class="absolute inset-x-5 top-[calc(50%-3.75rem)] text-center [@media(max-height:680px)]:top-[calc(50%-3.375rem)]">
        <div class="relative mx-auto mb-7 grid size-[7.5rem] place-items-center [@media(max-height:680px)]:mb-[1.4rem] [@media(max-height:680px)]:size-[6.75rem]" :class="{ 'auth-splash-logo-wrap': !continuesNativeSplash }">
          <!-- The full-colour mark never sits on brand blue: it gets the app-icon white tile. Same tile and
               mark size as the native launch splash (design/brand/gen_kit.py SPLASH_TILE), which hands off here;
               the translate is gen_kit.mass_lift (visual centre); the ground is gen_kit.TILE_SKY. -->
          <span class="relative z-[1] grid size-[6rem] place-items-center rounded-[1.6rem] bg-[linear-gradient(180deg,#DFE9FF,#B5CBFF)] shadow-[0_0.75rem_1.5rem_-0.5rem_rgb(15_23_42/0.45)] [@media(max-height:680px)]:size-[5.25rem] [@media(max-height:680px)]:rounded-[1.4rem]">
            <Logo class="h-[4.56rem] -translate-y-[2.97%] [@media(max-height:680px)]:h-[3.99rem]" />
          </span>
        </div>
        <h1 class="auth-splash-rise flex justify-center">
          <span class="sr-only">All My Days</span>
          <BrandWordmark class="h-[1.9rem] sm:h-[2.15rem]" />
        </h1>
        <p class="auth-splash-rise-delayed mt-3.5 text-sm leading-[1.6] tracking-[0.035em] text-white/75 sm:text-[15px] sm:leading-[1.65]">Keep your days.<br>See your story.</p>
        <div v-if="props.loading" class="mx-auto mt-5 flex min-h-8 w-[min(100%,24rem)] flex-col items-center justify-start gap-3.5 text-center text-[0] text-white/75" role="status" aria-live="polite">
          <div aria-hidden="true" class="flex gap-1.5">
            <span class="auth-loading-dot" /><span class="auth-loading-dot" /><span class="auth-loading-dot" />
          </div>
        </div>
      </div>

      <div v-if="!props.loading" class="auth-splash-actions mb-[clamp(2.5rem,9vh,6rem)] flex w-[min(100%,24rem)] flex-col items-center text-center [@media(max-height:680px)]:mb-8">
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
