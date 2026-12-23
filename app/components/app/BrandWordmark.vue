<!-- A text-only SVG mask uses currentColor. The caller provides the accessible name. -->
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
