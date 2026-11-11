<script setup lang="ts">
// Invariants: the landing page's laptop (T0044, proportions with Astra 2026-11-11), in the same materials as
// LandingPhone (light metal rim, black bezel, no maker's marks): front-facing, a lid around the screen with a camera
// dot, on a shallow base 105% of the lid's width; no perspective or keyboard. The screen takes the slotted capture
// at its own aspect ratio; everything else scales with the laptop's width (container units), so the UI is never
// shrunk to make room for the frame.
</script>

<template>
  <div class="laptop">
    <div class="laptop-lid">
      <div class="laptop-bezel">
        <i class="laptop-camera" aria-hidden="true" />
        <div class="laptop-screen">
          <slot />
        </div>
      </div>
    </div>
    <div class="laptop-base" aria-hidden="true">
      <i class="laptop-notch" />
    </div>
  </div>
</template>

<style scoped>
.laptop {
  container-type: inline-size;
  position: relative;
}

.laptop-lid {
  padding: 0.3cqw;
  border-radius: 1.9cqw 1.9cqw 0.5cqw 0.5cqw;
  background: linear-gradient(150deg, #a3a8b1 0%, #4a4e56 22%, #2a2d33 50%, #4a4e56 78%, #a3a8b1 100%);
  box-shadow: 0 40px 120px rgba(0, 0, 0, 0.55), 0 0 90px rgba(59, 130, 246, 0.08);
}

.laptop-bezel {
  position: relative;
  padding: 1.6cqw 1.1cqw 1.8cqw;
  border-radius: 1.6cqw 1.6cqw 0.3cqw 0.3cqw;
  background: #050506;
}

.laptop-camera {
  position: absolute;
  top: 0.55cqw;
  left: 50%;
  width: 0.5cqw;
  height: 0.5cqw;
  border-radius: 50%;
  background: #1c1f26;
  box-shadow: inset 0 0 0 0.1cqw #2c313b;
  transform: translateX(-50%);
}

.laptop-screen {
  overflow: hidden;
  border-radius: 0.35cqw;
  background: #121212;
}

.laptop-screen > :deep(img),
.laptop-screen > :deep(picture),
.laptop-screen > :deep(picture img) {
  display: block;
  width: 100%;
  height: auto;
}

/* The base: a thin deck wider than the lid, lit along its top edge, with the opening notch in the middle. */
.laptop-base {
  position: relative;
  width: 105%;
  height: 1.25cqw;
  margin: 0 -2.5%;
  border-radius: 0.2cqw 0.2cqw 1.6cqw 1.6cqw / 0.2cqw 0.2cqw 1.1cqw 1.1cqw;
  background: linear-gradient(180deg, #b9bec7 0%, #6b7079 18%, #2f3238 70%, #1b1d21 100%);
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.5);
}

.laptop-notch {
  position: absolute;
  top: 0;
  left: 50%;
  width: 12%;
  height: 0.5cqw;
  border-radius: 0 0 0.6cqw 0.6cqw;
  background: linear-gradient(180deg, #3a3e45, #50555e);
  transform: translateX(-50%);
}
</style>
