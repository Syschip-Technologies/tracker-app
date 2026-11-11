<script setup lang="ts">
// Invariants: a short, muted, looping demonstration of the native app in LandingPhone (T0044; owner, 2026-11-11: loop
// as soon as in view, no visible control). The source attaches once most of the clip is in view and it plays then,
// reduced motion included (the owner's call: muted, short, and tap to pause), unless the visitor asked to save data
// (the poster then waits for a tap) or a video with sound is playing (the film; muted clips may play together). It
// pauses when scrolled away or the tab is hidden and resumes on return or once the film stops. Tapping the phone
// pauses or plays it (the pause mechanism moving content needs); a visitor's pause holds until they tap again.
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

let autoplay = false // false under a data-saving preference, until the visitor plays it
let userPaused = false
let inView = false
let observer: IntersectionObserver | null = null

const soundPlaying = () =>
  Array.from(document.querySelectorAll('video')).some(el => el !== video.value && !el.muted && !el.paused && !el.ended)

const play = async () => {
  attached.value = true
  await nextTick()
  const el = video.value
  if (!el) return
  // The attribute as well as the property: some mobile browsers check the attribute before allowing muted playback.
  el.muted = true
  el.setAttribute('muted', '')
  el.play().catch(() => {})
}

// Automatic playback never takes over from a video with sound; only the visitor's tap does.
const autoPlayIfFree = () => {
  if (!inView || document.hidden || playing.value || !autoplay || userPaused || soundPlaying()) return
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

// A clip waiting in view gets its turn when the film stops.
const onOtherStopped = (event: Event) => {
  if (event.target !== video.value) autoPlayIfFree()
}

const onVisibility = () => {
  if (document.hidden) video.value?.pause()
  else autoPlayIfFree()
}

onMounted(() => {
  autoplay = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData !== true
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
