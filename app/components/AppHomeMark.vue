<template>
  <svg viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      fill="currentColor"
      d="M2.5 12.7v-1.4C2.5 5.34 6.75.8 12 .8s9.5 4.54 9.5 10.5v1.4C17.72 12.48 14.36 13.66 12 16.3 9.64 13.66 6.28 12.48 2.5 12.7Z"
    />
    <path
      fill="currentColor"
      d="M2.5 15.05C6.28 14.83 9.64 16.01 12 18.65c2.36-2.64 5.72-3.82 9.5-3.6V26.4h-19V15.05Z"
    />
    <circle cx="12" cy="8.15" r="2.6" class="app-home-mark-cutout" />
    <path d="M11.3 17.86c.17.19.464.526.7.79 2.36 2.64 3.82 4.93 4.45 7.75" class="app-home-mark-seam" />
  </svg>
</template>

<style scoped>
.app-home-mark-cutout {
  fill: var(--app-home-mark-cutout, var(--ui-bg));
}

.app-home-mark-seam {
  fill: none;
  stroke: var(--app-home-mark-cutout, var(--ui-bg));
  stroke-width: 1.35;
  stroke-linecap: butt;
}
</style>
