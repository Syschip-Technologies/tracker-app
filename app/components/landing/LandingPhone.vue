<script setup lang="ts">
// Invariants: the landing page's phone (T0044): a generic body with no maker's marks (a light metal rim, a black
// bezel), the screen at the captures' 1170:2532 with a drawn status bar and home indicator over the recordings'
// status and home strips (filled with each screen's header colour by design/video/capture/landing-media.sh). The
// parent sets the screen width with --phone-screen; everything scales from it in the capture phone's points.
</script>

<template>
  <div class="phone">
    <div class="phone-bezel">
      <div class="phone-screen">
        <slot />
        <div class="status" aria-hidden="true">
          <span class="status-time">9:41</span>
          <i class="status-island" />
          <span class="status-glyphs">
            <svg viewBox="0 0 18 12"><rect v-for="i in 4" :key="i" :x="(i - 1) * 5" :y="12 - i * 3" width="3.2" :height="i * 3" rx="0.9" /></svg>
            <svg viewBox="0 0 16 12"><path d="M8 11.2 5.6 8.8a3.4 3.4 0 0 1 4.8 0Z" /><path d="M3.5 6.7a6.4 6.4 0 0 1 9 0l-1.4 1.4a4.4 4.4 0 0 0-6.2 0Z" /><path d="M1.4 4.6a9.4 9.4 0 0 1 13.2 0l-1.4 1.4a7.4 7.4 0 0 0-10.4 0Z" /></svg>
            <svg viewBox="0 0 27 13"><rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" stroke-opacity="0.4" /><rect x="2" y="2" width="20" height="9" rx="2.4" /><path d="M25 4.5v4a2.2 2.2 0 0 0 0-4Z" fill-opacity="0.4" /></svg>
          </span>
        </div>
        <i class="home-indicator" aria-hidden="true" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* A generic phone with no maker's marks: a light metal rim, a black bezel and the screen at the capture's
   1170:2532. Status bar sizes are in the recording phone's points (a 390 pt wide screen). */
.phone {
  --screen: var(--phone-screen, 240px);
  --pt: calc(var(--screen) / 390);
  width: calc(var(--screen) + 26 * var(--pt));
  padding: calc(2.5 * var(--pt));
  border-radius: calc(60 * var(--pt));
  background: linear-gradient(150deg, #a3a8b1 0%, #4a4e56 22%, #2a2d33 50%, #4a4e56 78%, #a3a8b1 100%);
  box-shadow: 0 40px 100px rgba(0, 0, 0, 0.55), 0 0 80px rgba(59, 130, 246, 0.08);
}

.phone-bezel {
  padding: calc(10.5 * var(--pt));
  border-radius: calc(57.5 * var(--pt));
  background: #050506;
}

.phone-screen {
  position: relative;
  overflow: hidden;
  aspect-ratio: 1170 / 2532;
  border-radius: calc(47 * var(--pt));
  background: #121212;
}

.phone-screen > :deep(img),
.phone-screen > :deep(video) {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.status {
  position: absolute;
  inset: 0 0 auto;
  display: grid;
  grid-template-columns: 1fr calc(112 * var(--pt)) 1fr;
  align-items: center;
  height: calc(48 * var(--pt));
  color: #fff;
}

.status-time {
  justify-self: center;
  padding-left: calc(14 * var(--pt));
  font-family: var(--lp-display);
  font-size: calc(16 * var(--pt));
  font-weight: 600;
  line-height: 1;
}

.status-island {
  height: calc(31 * var(--pt));
  border-radius: 999px;
  background: #000;
}

.status-glyphs {
  display: flex;
  align-items: center;
  justify-self: center;
  gap: calc(5 * var(--pt));
  padding-right: calc(14 * var(--pt));
  fill: currentColor;
}

.status-glyphs svg:nth-child(1) { width: calc(17 * var(--pt)); height: calc(11 * var(--pt)); }
.status-glyphs svg:nth-child(2) { width: calc(15 * var(--pt)); height: calc(11 * var(--pt)); }
.status-glyphs svg:nth-child(3) { width: calc(25 * var(--pt)); height: calc(12 * var(--pt)); }

.home-indicator {
  position: absolute;
  bottom: calc(8 * var(--pt));
  left: 50%;
  width: calc(134 * var(--pt));
  height: calc(5 * var(--pt));
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  transform: translateX(-50%);
}
</style>
