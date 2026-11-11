<script setup lang="ts">
// Invariants: the approved launch film "A year ago today" (T0044), unchanged, 16:9 at every width. Once most of it is
// in view it previews muted from the start (owner, 2026-11-11; the film burns its narration in as captions), pausing
// when scrolled away or the tab is hidden, and stops on its end card rather than looping. "Play with sound" turns the
// sound on where the preview is (from the start once it has ended), with native controls and an English caption track;
// the hero's "Watch intro" (start(true)) plays it from the beginning. Under a data-saving preference it stays a poster with a play button until the visitor starts it. Like the
// demonstration clips it previews under reduced motion too (the owner's call); the button and tapping it stop the
// preview for the full film, whose controls pause it.
const FILM = {
  src: '/landing/film/a-year-ago-today.mp4',
  poster: '/landing/film/a-year-ago-today-poster.webp',
  captions: '/landing/film/a-year-ago-today.en.vtt',
  title: 'A year ago today',
  length: '1:05'
} as const

type Mode = 'poster' | 'preview' | 'full'
const mode = ref<Mode>('poster')
const root = ref<HTMLElement | null>(null)
const videoEl = ref<HTMLVideoElement | null>(null)

let previewAllowed = false
let inView = false
let observer: IntersectionObserver | null = null

const playPreview = async () => {
  if (mode.value === 'full' || !previewAllowed || !inView || document.hidden) return
  mode.value = 'preview'
  await nextTick()
  const el = videoEl.value
  if (!el || !el.paused || el.ended) return
  el.muted = true
  el.setAttribute('muted', '')
  el.play().catch(() => {})
}

const start = async (fromStart = false) => {
  mode.value = 'full'
  await nextTick()
  const el = videoEl.value
  if (!el) return
  if (fromStart || el.ended) el.currentTime = 0
  el.muted = false
  el.removeAttribute('muted')
  el.focus()
  // A rejected play() (a blocked autoplay policy) leaves the native controls for the visitor to press.
  el.play().catch(() => {})
}

const onVisibility = () => {
  if (mode.value !== 'preview') return
  if (document.hidden) videoEl.value?.pause()
  else void playPreview()
}

onMounted(() => {
  previewAllowed = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData !== true
  if (!root.value || !('IntersectionObserver' in window)) return
  observer = new IntersectionObserver((entries) => {
    const entry = entries.at(-1)
    if (!entry) return
    inView = entry.intersectionRatio >= 0.5
    if (entry.intersectionRatio < 0.2 && mode.value === 'preview') videoEl.value?.pause()
    if (inView) void playPreview()
  }, { threshold: [0, 0.2, 0.5] })
  observer.observe(root.value)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
})

defineExpose({ start, length: FILM.length })
</script>

<template>
  <figure ref="root" class="film">
    <div class="film-frame">
      <video
        v-if="mode !== 'poster'"
        ref="videoEl"
        class="film-media"
        :src="FILM.src"
        :poster="FILM.poster"
        :controls="mode === 'full'"
        :aria-hidden="mode === 'preview' ? 'true' : undefined"
        playsinline
        preload="auto"
        :aria-label="`Film: ${FILM.title}`"
      >
        <track kind="captions" srclang="en" label="English" :src="FILM.captions">
      </video>
      <img v-else class="film-media" :src="FILM.poster" alt="" width="1280" height="720" loading="lazy" decoding="async">
      <button
        v-if="mode !== 'full'"
        type="button"
        class="film-start"
        :class="{ previewing: mode === 'preview' }"
        :aria-label="`Play the film “${FILM.title}” (${FILM.length}, with sound)`"
        @click="start()"
      >
        <span v-if="mode === 'preview'" class="film-sound" aria-hidden="true">
          <UIcon name="i-solar-volume-loud-bold" />Play with sound
        </span>
        <span v-else class="film-play" aria-hidden="true">
          <UIcon name="i-solar-play-bold" class="film-play-icon" />
        </span>
      </button>
    </div>
  </figure>
</template>

<style scoped>
.film {
  margin: 0;
}

.film-frame {
  position: relative;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  background: #000;
  box-shadow: 0 40px 120px rgba(0, 0, 0, 0.55);
}

.film-media {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.film-start {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  cursor: pointer;
}

/* A round play button below the poster's question, never over it. */
.film-play {
  position: absolute;
  left: 50%;
  top: 76%;
  display: grid;
  width: 76px;
  height: 76px;
  place-items: center;
  border-radius: 50%;
  background: var(--lp-primary);
  color: #fff;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  transform: translate(-50%, -50%);
  transition: background 0.2s, transform 0.2s var(--lp-ease);
}

.film-start:hover .film-play,
.film-start:focus-visible .film-play {
  background: var(--lp-primary-b);
  transform: translate(-50%, -50%) scale(1.06);
}

.film-start:focus-visible {
  outline: 2px solid var(--lp-accent-text);
  outline-offset: -4px;
  border-radius: 22px;
}

.film-play-icon {
  width: 30px;
  height: 30px;
  margin-left: 4px; /* optical centre of the triangle */
}

/* While the muted preview runs: one pill in the lower-right corner, clear of the burned-in captions. */
.film-sound {
  position: absolute;
  right: 20px;
  bottom: 20px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px 10px 14px;
  border-radius: 999px;
  background: var(--lp-primary);
  color: #fff;
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 500;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  transition: background 0.2s, transform 0.2s var(--lp-ease);
}

.film-sound > :first-child {
  width: 18px;
  height: 18px;
}

.film-start:hover .film-sound,
.film-start:focus-visible .film-sound {
  background: var(--lp-primary-b);
  transform: scale(1.04);
}

@media (max-width: 520px) {
  .film-frame,
  .film-start:focus-visible {
    border-radius: 14px;
  }

  .film-play {
    top: 80%;
    width: 52px;
    height: 52px;
  }

  .film-play-icon {
    width: 22px;
    height: 22px;
    margin-left: 3px;
  }

  .film-sound {
    right: 10px;
    bottom: 10px;
    gap: 6px;
    padding: 6px 12px 6px 10px;
    font-size: 12.5px;
  }

  .film-sound > :first-child {
    width: 14px;
    height: 14px;
  }
}
</style>
