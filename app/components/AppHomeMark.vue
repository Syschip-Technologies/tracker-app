<template>
  <svg viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg"><g transform="translate(0 0) scale(0.24 0.28)"><rect width="100" height="100" rx="13" fill="currentColor"/><rect x="24" y="27" width="52" height="10" rx="2" fill="var(--app-home-mark-cutout, #f8fafc)"/><rect x="24" y="45" width="52" height="10" rx="2" fill="var(--app-home-mark-cutout, #f8fafc)"/><rect x="24" y="63" width="35" height="10" rx="2" fill="var(--app-home-mark-cutout, #f8fafc)"/></g></svg>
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
