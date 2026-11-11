<script setup lang="ts">
// Invariants: the approved launch film "A year ago today" (T0044), unchanged, 16:9 at every width. A poster with a
// play action below its central question until the visitor starts it; the video and its source attach only then,
// playing inline with sound, native controls (fullscreen) and English captions (the film also burns its narration
// in), never looping or autoplaying. The hero's "Watch the film" calls start().
const FILM = {
  src: '/landing/film/a-year-ago-today.mp4',
  poster: '/landing/film/a-year-ago-today-poster.webp',
  captions: '/landing/film/a-year-ago-today.en.vtt',
  title: 'A year ago today',
  length: '1:05'
} as const

const playing = ref(false)
const videoEl = ref<HTMLVideoElement | null>(null)

const start = async () => {
  playing.value = true
  await nextTick()
  videoEl.value?.focus()
  // A rejected play() (a blocked autoplay policy) leaves the native controls for the visitor to press.
  videoEl.value?.play().catch(() => {})
}

defineExpose({ start, length: FILM.length })
</script>

<template>
  <figure class="film">
    <div class="film-frame">
      <video
        v-if="playing"
        ref="videoEl"
        class="film-media"
        :src="FILM.src"
        :poster="FILM.poster"
        controls
        playsinline
        preload="auto"
        :aria-label="`Film: ${FILM.title}`"
      >
        <track kind="captions" srclang="en" label="English" :src="FILM.captions">
      </video>
      <button v-else type="button" class="film-start" @click="start">
        <img class="film-media" :src="FILM.poster" alt="" width="1280" height="720" loading="lazy" decoding="async">
        <span class="film-play">
          <UIcon name="i-lucide-play" class="film-play-icon" aria-hidden="true" />
          <span>Watch “{{ FILM.title }}”</span>
          <span class="film-length">{{ FILM.length }}</span>
        </span>
      </button>
    </div>
  </figure>
</template>

<style scoped>
.film {
  margin: clamp(48px, 7vw, 80px) 0 0;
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

/* Below the poster's question, never over it. */
.film-play {
  position: absolute;
  left: 50%;
  top: 74%;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 12px 22px 12px 16px;
  border-radius: 999px;
  background: var(--lp-primary);
  color: #fff;
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 500;
  white-space: nowrap;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  transform: translate(-50%, -50%);
  transition: background 0.2s;
}

.film-start:hover .film-play,
.film-start:focus-visible .film-play {
  background: var(--lp-primary-b);
}

.film-start:focus-visible {
  outline: 2px solid var(--lp-accent-text);
  outline-offset: -4px;
  border-radius: 22px;
}

.film-play-icon {
  width: 18px;
  height: 18px;
}

.film-length {
  color: rgba(255, 255, 255, 0.72);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 520px) {
  .film-frame,
  .film-start:focus-visible {
    border-radius: 14px;
  }

  .film-play {
    top: 80%;
    gap: 8px;
    padding: 9px 16px 9px 12px;
    font-size: 14px;
  }
}
</style>
