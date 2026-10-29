<!-- Outlined wordmark (design/brand/final/wordmark.svg) drawn in currentColor through a CSS mask, for
     surfaces where the ink must change colour (white on the native auth splash). The box is the ink
     extent; cap height is 72% of it. Decorative: the caller keeps "All My Days" as accessible text. -->
<template>
  <span aria-hidden="true" class="brand-wordmark" />
</template>

<style scoped>
.brand-wordmark {
  display: block;
  aspect-ratio: 5563 / 970;
  background-color: currentColor;
  -webkit-mask: url('/brand/wordmark.svg?v=1') center / contain no-repeat;
  mask: url('/brand/wordmark.svg?v=1') center / contain no-repeat;
}
</style>
