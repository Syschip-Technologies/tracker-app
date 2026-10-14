<!-- One-colour brand mark (design/brand/final/mark-mono.svg) for the Today tab. Gaps and the
     sun's ring are painted in --app-home-mark-cutout, so they read as cuts on the tab bar. -->
<template>
  <svg viewBox="56 27 144 201.6" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      fill="currentColor"
      d="M56 219.5V106.6C56 61.4 88.2 27 128 27s72 34.4 72 79.6v112.9a9.1 9.1 0 0 1-9.1 9.1H65.1a9.1 9.1 0 0 1-9.1-9.1Z"
    />
    <path class="app-home-mark-cut" d="M30 127.8 56 126.3C84.8 124.6 110.2 133.6 128 152 145.8 133.6 171.2 124.6 200 126.3L226 127.8M128 152V240" />
    <circle cx="128" cy="82" r="28.5" class="app-home-mark-cut" />
    <circle cx="128" cy="82" r="24" fill="currentColor" />
  </svg>
</template>

<style scoped>
.app-home-mark-cut {
  fill: none;
  stroke: var(--app-home-mark-cutout, var(--ui-bg));
  stroke-width: 9;
  stroke-linejoin: round;
}
</style>
