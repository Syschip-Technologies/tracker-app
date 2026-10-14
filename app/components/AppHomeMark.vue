<!-- One-colour brand mark (design/brand/final/mark-mono.svg) for the Today tab. The sun is a true
     hole; the gaps between sky and pages are painted in --app-home-mark-cutout so they read as cuts
     on the tab bar. main.css positions the glyph so the hole's top (y 58) meets the underside of the bar's top border. -->
<template>
  <svg viewBox="56 27 144 201.6" fill="none" xmlns="http://www.w3.org/2000/svg"><g transform="translate(56 27) scale(1.44 2.016)"><rect width="100" height="100" rx="13" fill="currentColor"/><rect x="24" y="27" width="52" height="10" rx="2" fill="var(--app-home-mark-cutout, #f8fafc)"/><rect x="24" y="45" width="52" height="10" rx="2" fill="var(--app-home-mark-cutout, #f8fafc)"/><rect x="24" y="63" width="35" height="10" rx="2" fill="var(--app-home-mark-cutout, #f8fafc)"/></g></svg>
</template>

<style scoped>
.app-home-mark-cut {
  fill: none;
  stroke: var(--app-home-mark-cutout, var(--ui-bg));
  stroke-width: 9;
  stroke-linejoin: round;
}
</style>
