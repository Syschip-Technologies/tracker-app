<script setup lang="ts">
// Invariants: a short, muted, looping demonstration of the native app in LandingPhone (T0044; owner, 2026-11-11: loop,
// no visible control). The source attaches only when the clip may play: when most of it is in view, never taking
// over from another video that is playing (the film), and not on its own under reduced motion or a data-saving
// preference (the poster then waits for a tap). It pauses when scrolled away or the tab is hidden and resumes on
// return or once the other video stops. Tapping the phone pauses or plays it (the pause mechanism moving content
// needs); a visitor's pause holds until they tap again.
const props = defineProps<{
  src: string
  poster: string
  label: string // what the clip shows, for assistive technology
}>()

const playing = ref(false)
const attached = ref(false) // the video source, set only once the clip may play
const shown = ref(false) // the video covers the poster once it has a frame
const root = ref<HTMLElement | null>(null)
const video = ref<HTMLVideoElement | null>(null)

let autoplay = false // false under reduced motion or a data-saving preference, until the visitor plays it
let userPaused = false
let inView = false
let observer: IntersectionObserver | null = null

const otherVideoPlaying = () =>
  Array.from(document.querySelectorAll('video')).some(el => el !== video.value && !el.paused && !el.ended)

const play = async () => {
  attached.value = true
  await nextTick()
  video.value?.play().catch(() => {})
}

// Automatic playback never takes over from another playing video; only the visitor's tap does.
const autoPlayIfFree = () => {
  if (!inView || document.hidden || playing.value || !autoplay || userPaused || otherVideoPlaying()) return
  void play()
}

const toggle = () => {
  if (playing.value) {
    userPaused = true
    video.value?.pause()
    return
  }
  userPaused = false
  autoplay = true
  void play()
}

// A clip waiting in view gets its turn when another video stops.
const onOtherStopped = (event: Event) => {
  if (event.target !== video.value) autoPlayIfFree()
}

const onVisibility = () => {
  if (document.hidden) video.value?.pause()
  else autoPlayIfFree()
}

onMounted(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
  autoplay = !reducedMotion && !saveData
  if (!root.value || !('IntersectionObserver' in window)) return
  // A batch can hold several records for the clip (a smooth scroll, the reveal's transform); the last is current.
  observer = new IntersectionObserver((entries) => {
    const entry = entries.at(-1)
    if (!entry) return
    inView = entry.intersectionRatio >= 0.6
    if (entry.intersectionRatio < 0.2) video.value?.pause()
    autoPlayIfFree()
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
</script>

<template>
  <figure ref="root" class="clip">
    <button type="button" class="clip-hit" :aria-label="`${playing ? 'Pause' : 'Play'}: ${props.label}`" @click="toggle">
      <LandingPhone>
        <img :src="props.poster" alt="" width="640" height="1386" loading="lazy" decoding="async">
        <video
          v-if="attached"
          ref="video"
          :class="{ shown }"
          :src="props.src"
          muted
          loop
          playsinline
          preload="auto"
          aria-hidden="true"
          @loadeddata="shown = true"
          @play="playing = true"
          @pause="playing = false"
        />
      </LandingPhone>
    </button>
  </figure>
</template>

<style scoped>
.clip {
  --phone-screen: 240px; /* beside the copy; larger once stacked, bounded by the column */
  display: flex;
  justify-content: center;
  margin: 0;
}

.clip :deep(.phone-screen) video {
  opacity: 0;
}

.clip :deep(.phone-screen) video.shown {
  opacity: 1;
}

.clip-hit {
  display: block;
  border-radius: calc(var(--phone-screen) * 0.16);
  cursor: pointer;
}

.clip-hit:focus-visible {
  outline: 2px solid var(--lp-accent-text);
  outline-offset: 6px;
}

@media (max-width: 900px) {
  .clip {
    --phone-screen: min(280px, 100vw - 2 * var(--lp-gutter) - 40px);
  }
}
</style>
