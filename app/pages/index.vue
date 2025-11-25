<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true });

// Use global color mode so theme-aware accents work with the main toggle
const colorMode = useColorMode()

const slides = ['Diary', 'Habits', 'Timeline'] as const
const carouselIndex = ref<number>(0)

// Rotating word in headline
const rotatingWords = ['Life', 'Habits', 'Journal', 'Milestones'] as const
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
let carouselTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  wordTimer = setInterval(() => {
    wordIndex.value = (wordIndex.value + 1) % rotatingWords.length
  }, 2800)
  carouselTimer = setInterval(() => {
    carouselIndex.value = (carouselIndex.value + 1) % slides.length
  }, 4000)
})
onBeforeUnmount(() => {
  if (wordTimer) clearInterval(wordTimer)
  if (carouselTimer) clearInterval(carouselTimer)
})

const features = [
  { title: 'Lightning‑fast diary', body: 'Jot a line in seconds and move on.', icon: 'i-lucide-bolt' },
  { title: 'Habit streaks', body: 'Build consistency and celebrate wins.', icon: 'i-lucide-flame' },
  { title: 'Week / Month / Calendar', body: 'See your days from every angle.', icon: 'i-lucide-calendar-range' },
  { title: 'Smart autosave', body: 'Edits persist instantly and safely.', icon: 'i-lucide-cloud-lightning' },
  // Removed by request from hero copy
  { title: 'Export / backup', body: 'Keep ownership with simple backups.', icon: 'i-lucide-archive' }
]
</script>

<template>
  <!-- Hero -->
  <section class="min-h-[calc(100vh-3.5rem)] flex items-center pt-8 pb-12 lg:pt-10 lg:pb-16">
    <div class="mx-auto w-full max-w-screen-2xl grid gap-8 lg:grid-cols-2 items-center px-3 sm:px-4 lg:px-6">
      <div class="max-w-xl">
        <h1 class="font-display text-4xl sm:text-5xl font-semibold tracking-tight">
          A Visual Canvas for your
          <span class="inline-block relative h-[1em] align-baseline" aria-live="polite" aria-atomic="true">
            <Transition name="flip-vert" mode="out-in">
              <span :key="currentWord" class="block origin-bottom will-change-transform" :class="wordColor">{{ currentWord }}</span>
            </Transition>
          </span>
        </h1>
        <p class="text-muted mt-4 max-w-prose">A beautifully crafted tracker for what matters - habits, milestones, journal entries and more.</p>
        <div class="mt-6 flex gap-3">
          <UButton color="primary" variant="solid" size="md" to="/login">Start Free</UButton>
          <UButton color="primary" variant="soft" size="md" to="/pricing">Browse Plans</UButton>
        </div>
      </div>
      <div>
        <div class="flex justify-center">
          <UTabs
            :items="slides.map((s, i) => ({ label: s, value: i }))"
            v-model="carouselIndex"
            size="md"
            variant="link"
            color="primary"
          />
        </div>
        <UCard class="mt-3 overflow-hidden">
          <UCarousel
            :items="slides"
            :start-index="carouselIndex"
            :key="'carousel-'+carouselIndex"
            :arrows="false"
            :dots="false"
            :loop="true"
            class="w-full"
          >
            <template #default="{ item }">
              <div class="aspect-[16/10] bg-default/40 grid place-items-center text-muted">
                <div class="text-center">
                  <UIcon :name="item === 'Diary' ? 'i-lucide-notebook-pen' : item === 'Habits' ? 'i-lucide-check-square' : 'i-lucide-timer'" class="h-8 w-8 mb-3" />
                  <p class="text-sm">Screenshot placeholder — {{ item }}</p>
                </div>
              </div>
            </template>
          </UCarousel>
        </UCard>
      </div>
    </div>
  </section>

  <!-- Features 2×3 -->
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-2xl px-3 sm:px-4 lg:px-6">
      <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <UCard v-for="f in features" :key="f.title">
          <template #header>
            <div class="flex items-center gap-2">
              <UIcon :name="f.icon" class="h-5 w-5" />
              <h3 class="font-semibold">{{ f.title }}</h3>
            </div>
          </template>
          <p class="text-sm text-muted">{{ f.body }}</p>
        </UCard>
      </div>
    </div>
  </section>
</template>

<style scoped>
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
