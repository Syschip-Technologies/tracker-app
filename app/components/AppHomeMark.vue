<template>
  <svg viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      fill="currentColor"
      d="M2.5 26.2V11.3C2.5 5.34 6.75.8 12 .8s9.5 4.54 9.5 10.5v14.9a1.2 1.2 0 0 1-1.2 1.2H3.7a1.2 1.2 0 0 1-1.2-1.2Z"
    />
    <circle cx="12" cy="8.15" r="2.6" class="app-home-mark-cutout" />
    <path d="M21.5 13.9C17.7 13.68 14.35 14.87 12 17.5" class="app-home-mark-arc" />
    <path d="M2.5 13.9C6.3 13.68 9.65 14.87 12 17.5c2.35 2.63 3.82 5.52 4.45 9.4" class="app-home-mark-arc" />
  </svg>
</template>

<style scoped>
.app-home-mark-cutout {
  fill: var(--app-home-mark-cutout, var(--ui-bg));
}

.app-home-mark-arc {
  fill: none;
  stroke: var(--app-home-mark-cutout, var(--ui-bg));
  stroke-width: 1.65;
  stroke-linecap: butt;
  stroke-linejoin: round;
}
</style>
