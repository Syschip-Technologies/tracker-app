<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing';
definePageMeta({ layout: 'landing', ssr: true });

const colorMode = useColorMode()
const nativeUser = useSupabaseUser()
const nativeSession = useSupabaseSession()
const { ready: nativeAuthReady } = useAuthBootstrap()

const routeNativeLaunch = () => {
  if (!isCapacitorNativeRuntime() || !nativeAuthReady.value) {
    return
  }

  void navigateTo(nativeUser.value || nativeSession.value ? '/app' : '/native-launch', { replace: true })
}

watch([nativeAuthReady, nativeUser, nativeSession], routeNativeLaunch, { immediate: true })

// Rotating word in headline
const rotatingWords = ['Life', 'Habits', 'Journal', 'Story'] as const
const wordIndex = ref(0)
const currentWord = computed(() => rotatingWords[wordIndex.value])
const wordColor = computed(() => {
  const w = currentWord.value
  const isDark = colorMode.value === 'dark'
  if (w === 'Life') return 'text-primary'
  if (w === 'Habits') return isDark ? 'text-emerald-400' : 'text-emerald-600'
  if (w === 'Journal') return isDark ? 'text-sky-400' : 'text-sky-600'
  return isDark ? 'text-amber-400' : 'text-amber-600'
})

let wordTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  routeNativeLaunch()
  wordTimer = setInterval(() => {
    wordIndex.value = (wordIndex.value + 1) % rotatingWords.length
  }, 2800)
})
onBeforeUnmount(() => {
  if (wordTimer) clearInterval(wordTimer)
})

const features = [
  { title: 'Lightning‑fast journal', body: 'Capture a thought in seconds and move on. Autosaved, always.', icon: 'i-lucide-bolt' },
  { title: 'Habit tracking', body: 'Build consistency with clear streaks and daily progress at a glance.', icon: 'i-lucide-circle-check-big' },
  { title: 'Flexible views', body: 'Week flow, month grid, or full calendar — see your days any way you like.', icon: 'i-lucide-calendar-range' },
  { title: 'My Story timeline', body: 'Map out the chapters and moments that define your life.', icon: 'i-lucide-milestone' },
  { title: 'Mood & context', body: 'Tag each day with mood swatches and custom status markers.', icon: 'i-lucide-smile' },
  { title: 'Your data, always', body: 'Export anytime. No lock-in, no surprises.', icon: 'i-lucide-archive' },
]

const stats = [
  { value: '20s', label: 'to log a full day' },
  { value: '3', label: 'views — web, iOS, Android' },
  { value: '∞', label: 'days of history' },
]
</script>

<template>
  <div>
    <!-- Hero -->
    <section class="min-h-[calc(100vh-3.5rem)] flex items-center pt-12 pb-16 lg:pt-16 lg:pb-20">
      <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
        <div class="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center">

          <!-- Left: copy -->
          <div class="max-w-2xl">
            <div class="mb-5 inline-flex items-center gap-2 rounded-full border border-[color:color-mix(in_srgb,var(--ui-primary)_22%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-primary)_7%,var(--ui-bg))] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-[color:color-mix(in_srgb,var(--ui-primary)_80%,var(--ui-text))]">
              <UIcon name="i-lucide-sparkles" class="h-3.5 w-3.5" />
              Private beta — {{ TRIAL_DURATION_DAYS }}-day free trial
            </div>

            <h1 class="font-display text-5xl sm:text-6xl font-bold tracking-tight leading-[1.05]">
              Track your
              <span class="inline-block relative h-[1.1em] align-bottom overflow-hidden" aria-live="polite" aria-atomic="true">
                <Transition name="flip-vert" mode="out-in">
                  <span :key="currentWord" class="block origin-bottom will-change-transform" :class="wordColor">{{ currentWord }}</span>
                </Transition>
              </span>
              <br class="hidden sm:block" />
              beautifully.
            </h1>

            <p class="mt-5 text-lg text-muted leading-relaxed max-w-lg">
              All My Days is built for speed and clarity. Log your mood, tick your habits, and capture a journal entry in under 20 seconds.
            </p>

            <div class="mt-8 flex flex-wrap gap-3">
              <UButton color="primary" variant="solid" size="lg" to="/login" class="rounded-xl px-6">
                Start your free trial
              </UButton>
              <UButton color="primary" variant="soft" size="lg" to="/pricing" class="rounded-xl px-6">
                View plans
              </UButton>
            </div>

            <!-- Stats row -->
            <div class="mt-10 flex flex-wrap gap-8">
              <div v-for="stat in stats" :key="stat.label" class="flex flex-col gap-0.5">
                <span class="font-display text-2xl font-bold tracking-tight text-highlighted">{{ stat.value }}</span>
                <span class="text-sm text-muted">{{ stat.label }}</span>
              </div>
            </div>
          </div>

          <!-- Right: app preview mockup -->
          <div class="relative">
            <!-- Ambient glow behind the card -->
            <div
              class="pointer-events-none absolute -inset-8 rounded-3xl opacity-30 dark:opacity-20"
              style="background: radial-gradient(ellipse 80% 60% at 50% 40%, color-mix(in srgb, var(--ui-primary) 28%, transparent), transparent 70%);"
              aria-hidden="true"
            />

            <!-- Mock app shell -->
            <div class="relative overflow-hidden rounded-2xl border border-[color:var(--ui-card-border)] bg-[color:var(--ui-card-bg)] shadow-2xl">
              <!-- Fake header bar -->
              <div class="flex items-center gap-2 border-b border-[color:color-mix(in_srgb,var(--ui-border)_55%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_96%,transparent)] px-4 py-3">
                <div class="flex gap-1.5">
                  <div class="h-3 w-3 rounded-full bg-red-400/70" />
                  <div class="h-3 w-3 rounded-full bg-amber-400/70" />
                  <div class="h-3 w-3 rounded-full bg-green-400/70" />
                </div>
                <div class="mx-auto h-5 w-36 rounded-full bg-[color:var(--ui-bg-elevated)]" />
              </div>

              <!-- Fake app body -->
              <div class="flex min-h-[22rem] bg-[color:var(--ui-bg)]">
                <!-- Fake sidebar -->
                <div class="w-[3.25rem] shrink-0 border-r border-[color:color-mix(in_srgb,var(--ui-border)_44%,transparent)] bg-[color:var(--ui-card-bg)] p-2 flex flex-col gap-1.5 pt-4">
                  <div v-for="i in 4" :key="i"
                    class="h-8 w-full rounded-lg"
                    :class="i === 1 ? 'bg-[color:color-mix(in_srgb,var(--ui-primary)_14%,var(--ui-bg))]' : 'bg-[color:var(--ui-bg-elevated)]'"
                  />
                </div>

                <!-- Fake main content: two columns -->
                <div class="flex-1 p-4 grid grid-cols-2 gap-3 content-start">
                  <!-- Left column: journal card -->
                  <div class="rounded-xl bg-[color:var(--home-panel-bg)] p-3 space-y-2 shadow-sm">
                    <div class="flex items-center gap-2 mb-1">
                      <div class="h-3.5 w-3.5 rounded bg-[color:var(--ui-bg-elevated)]" />
                      <div class="h-2.5 w-14 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    </div>
                    <div class="h-2 w-full rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    <div class="h-2 w-5/6 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    <div class="h-2 w-3/4 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    <div class="flex gap-1.5 pt-1">
                      <div class="h-5 w-12 rounded-full bg-[color:color-mix(in_srgb,var(--journal-green-bg)_38%,var(--ui-bg))]" />
                      <div class="h-5 w-12 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    </div>
                  </div>

                  <!-- Right column: habits card -->
                  <div class="rounded-xl bg-[color:var(--home-panel-bg)] p-3 space-y-2 shadow-sm">
                    <div class="flex items-center gap-2 mb-1">
                      <div class="h-3.5 w-3.5 rounded bg-[color:var(--ui-bg-elevated)]" />
                      <div class="h-2.5 w-14 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    </div>
                    <div v-for="j in 3" :key="j" class="flex items-center gap-2">
                      <div class="h-2 w-2 rounded-full shrink-0"
                        :class="j === 1 ? 'bg-[color:var(--habit-tile-success-bg)]' : j === 2 ? 'bg-[color:color-mix(in_srgb,var(--ui-primary)_60%,var(--ui-bg))]' : 'bg-[color:var(--ui-bg-elevated)]'"
                      />
                      <div class="flex-1 h-2 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    </div>
                  </div>

                  <!-- Full-width bottom card -->
                  <div class="col-span-2 rounded-xl bg-[color:var(--home-panel-bg)] p-3 flex items-center gap-3 shadow-sm">
                    <div class="h-8 w-8 shrink-0 rounded-lg bg-[color:color-mix(in_srgb,var(--ui-primary)_12%,var(--ui-bg))]" />
                    <div class="flex-1 space-y-1.5">
                      <div class="h-2 w-3/4 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                      <div class="h-2 w-1/2 rounded-full bg-[color:var(--ui-bg-elevated)]" />
                    </div>
                    <div class="h-6 w-14 rounded-lg bg-[color:color-mix(in_srgb,var(--ui-primary)_14%,var(--ui-bg))]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Features grid -->
    <section class="py-12 lg:py-16 border-t border-[color:color-mix(in_srgb,var(--ui-border)_50%,transparent)]">
      <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
        <div class="text-center mb-10">
          <h2 class="font-display text-3xl font-bold tracking-tight text-highlighted">Everything you need. Nothing you don't.</h2>
          <p class="mt-3 text-muted max-w-lg mx-auto">Designed to be fast to open, faster to fill in, and satisfying to look back on.</p>
        </div>

        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="f in features"
            :key="f.title"
            class="group rounded-2xl border border-[color:var(--ui-card-border)] bg-[color:var(--ui-card-bg)] p-5 transition-all duration-200 hover:border-[color:color-mix(in_srgb,var(--ui-primary)_22%,var(--ui-border))] hover:shadow-sm"
          >
            <div class="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[color:color-mix(in_srgb,var(--ui-primary)_10%,var(--ui-bg))] text-[color:color-mix(in_srgb,var(--ui-primary)_80%,var(--ui-text))] transition-colors group-hover:bg-[color:color-mix(in_srgb,var(--ui-primary)_16%,var(--ui-bg))]">
              <UIcon :name="f.icon" class="h-5 w-5" />
            </div>
            <h3 class="font-display text-base font-semibold text-highlighted mb-1.5">{{ f.title }}</h3>
            <p class="text-sm text-muted leading-relaxed">{{ f.body }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- CTA band -->
    <section class="py-12 lg:py-16">
      <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
        <div class="rounded-2xl bg-[color:color-mix(in_srgb,var(--ui-primary)_9%,var(--ui-bg))] border border-[color:color-mix(in_srgb,var(--ui-primary)_20%,var(--ui-border))] px-8 py-10 text-center">
          <h2 class="font-display text-3xl font-bold tracking-tight text-highlighted">Start building better days.</h2>
          <p class="mt-3 text-muted max-w-md mx-auto">{{ TRIAL_DURATION_DAYS }} days of Pro free. No card needed.</p>
          <div class="mt-6 flex flex-wrap justify-center gap-3">
            <UButton color="primary" variant="solid" size="lg" to="/login" class="rounded-xl px-8">
              Start your free trial
            </UButton>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* Landing page hero flip transition */
.flip-vert-enter-active,
.flip-vert-leave-active {
  transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease;
  transform-style: preserve-3d;
}
.flip-vert-enter-from { transform: rotateX(-90deg); opacity: 0; }
.flip-vert-enter-to   { transform: rotateX(0deg);    opacity: 1; }
.flip-vert-leave-from { transform: rotateX(0deg);    opacity: 1; }
.flip-vert-leave-to   { transform: rotateX(90deg);   opacity: 0; }
</style>
