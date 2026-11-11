<script setup lang="ts">
// Invariants: a short, muted demonstration of the native app in LandingPhone (T0044, with Astra 2026-11-11). The clip's source attaches only when it may play: once, when most of it is in view, never while
// another video on the page is playing, and not on its own under reduced motion or a data-saving preference (the
// poster then waits for Play). It pauses when scrolled away or the tab is hidden and resumes on return, but never
// after the visitor paused it; it holds its last frame with Replay.
const props = defineProps<{
  src: string
  poster: string
  label: string // what the clip shows, for assistive technology
}>()

type ClipState = 'idle' | 'playing' | 'paused' | 'ended'
const state = ref<ClipState>('idle')
const attached = ref(false) // the video source, set only once the clip may play
const shown = ref(false) // the video covers the poster once it has a frame
const root = ref<HTMLElement | null>(null)
const video = ref<HTMLVideoElement | null>(null)

let autoplay = false
let inView = false
let resumeOnReturn = false // paused by scrolling away or a hidden tab, not by the visitor
let selfPausing = false
let observer: IntersectionObserver | null = null

const otherVideoPlaying = () =>
  Array.from(document.querySelectorAll('video')).some(el => el !== video.value && !el.paused && !el.ended)

const play = async () => {
  attached.value = true
  await nextTick()
  video.value?.play().catch(() => { state.value = 'paused' })
}

const pauseForView = () => {
  if (state.value !== 'playing' || !video.value) return
  selfPausing = true
  resumeOnReturn = true
  video.value.pause()
}

const toggle = () => {
  if (state.value === 'playing') {
    resumeOnReturn = false
    video.value?.pause()
    return
  }
  if (state.value === 'ended' && video.value) video.value.currentTime = 0
  void play()
}

const onPlay = () => { state.value = 'playing' }
const onPause = () => {
  if (video.value?.ended) return
  state.value = 'paused'
  if (!selfPausing) resumeOnReturn = false
  selfPausing = false
}
const onEnded = () => {
  state.value = 'ended'
  resumeOnReturn = false
}

// A clip still waiting in view gets its turn when another video on the page pauses or ends.
const onOtherStopped = (event: Event) => {
  if (event.target === video.value || state.value !== 'idle' || !autoplay || !inView || document.hidden) return
  if (!otherVideoPlaying()) void play()
}

const onVisibility = () => {
  if (document.hidden) pauseForView()
  else if (resumeOnReturn && inView) void play()
}

onMounted(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  autoplay = !reducedMotion && !saveData
  if (!root.value || !('IntersectionObserver' in window)) return
  observer = new IntersectionObserver(([entry]) => {
    if (!entry) return
    inView = entry.intersectionRatio >= 0.6
    if (entry.intersectionRatio < 0.2) pauseForView()
    if (!inView || document.hidden) return
    if (resumeOnReturn) void play()
    else if (state.value === 'idle' && autoplay && !otherVideoPlaying()) void play()
  }, { threshold: [0, 0.2, 0.6] })
  observer.observe(root.value)
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('pause', onOtherStopped, true)
  document.addEventListener('ended', onOtherStopped, true)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
  document.removeEventListener('pause', onOtherStopped, true)
  document.removeEventListener('ended', onOtherStopped, true)
})

const control = computed(() => ({
  playing: { icon: 'i-lucide-pause', text: 'Pause' },
  ended: { icon: 'i-lucide-rotate-ccw', text: 'Replay' },
  paused: { icon: 'i-lucide-play', text: 'Play' },
  idle: { icon: 'i-lucide-play', text: 'Play' }
})[state.value])
</script>

<template>
  <figure ref="root" class="clip">
    <LandingPhone>
      <img :src="props.poster" :alt="props.label" width="640" height="1386" loading="lazy" decoding="async">
      <video
        v-if="attached"
        ref="video"
        :class="{ shown }"
        :src="props.src"
        muted
        playsinline
        preload="auto"
        aria-hidden="true"
        @loadeddata="shown = true"
        @play="onPlay"
        @pause="onPause"
        @ended="onEnded"
      />
    </LandingPhone>
    <figcaption class="clip-meta">
      <button type="button" class="clip-control" @click="toggle">
        <UIcon :name="control.icon" aria-hidden="true" />
        <span>{{ control.text }}</span>
        <span class="sr-only">: {{ props.label }}</span>
      </button>
    </figcaption>
  </figure>
</template>

<style scoped>
.clip {
  --phone-screen: 240px; /* beside the copy; larger once stacked, bounded by the column */
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
  margin: 0;
}

.clip :deep(.phone-screen) video {
  opacity: 0;
}

.clip :deep(.phone-screen) video.shown {
  opacity: 1;
}

.clip-meta {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}

.clip-control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px 8px 12px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 14px;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
}

.clip-control:hover {
  border-color: color-mix(in srgb, var(--lp-accent-text) 45%, transparent);
  background: rgba(255, 255, 255, 0.03);
}

.clip-control:focus-visible {
  outline: 2px solid var(--lp-accent-text);
  outline-offset: 2px;
}

@media (max-width: 900px) {
  .clip {
    --phone-screen: min(280px, 100vw - 2 * var(--lp-gutter) - 40px);
  }
}
</style>
