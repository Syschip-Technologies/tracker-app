<template>
  <svg viewBox="0 0 26 28" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      fill="currentColor"
      d="M2.5 26.2V11.3C2.5 5.34 7.2.8 13 .8s10.5 4.54 10.5 10.5v14.9a1.2 1.2 0 0 1-1.2 1.2H3.7a1.2 1.2 0 0 1-1.2-1.2Z"
    />
    <circle cx="13" cy="8.15" r="3" class="app-home-mark-cutout" />
    <path d="M23.5 13.9C19.3 13.68 15.6 14.87 13 17.5" class="app-home-mark-arc" />
    <path d="M2.5 13.9C6.7 13.68 10.4 14.87 13 17.5s4.22 5.52 4.92 9.4" class="app-home-mark-arc" />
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
