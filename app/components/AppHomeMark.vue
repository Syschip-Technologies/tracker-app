<template>
  <svg viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      fill="currentColor"
      d="M2.5 12.7v-1.4C2.5 5.34 6.75.8 12 .8s9.5 4.54 9.5 10.5v1.4c-3.78-.16-6.84.83-9.5 3.58-2.66-2.75-5.72-3.74-9.5-3.58Z"
    />
    <path
      fill="currentColor"
      d="M2.5 15.25c4.14-.24 7.48 1.02 9.82 3.78 1.74 2.05 2.77 4.48 3.25 7.37H2.5V15.25Z"
    />
    <path
      fill="currentColor"
      d="M21.5 15.25c-3.18-.18-5.85.52-8.02 2.47 1.91 2.35 3.08 5.19 3.57 8.68h4.45V15.25Z"
    />
    <circle cx="12" cy="8.15" r="2.6" class="app-home-mark-cutout" />
    <path d="M12.32 19.03c2.2-2.7 5.18-3.95 9.18-3.78" class="app-home-mark-seam" />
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
  stroke-linecap: round;
}
</style>
