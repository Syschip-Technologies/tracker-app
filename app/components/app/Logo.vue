<!-- Full-colour brand mark (design/brand/final/mark.svg via pnpm brand:assets). Keeps the mark's
     144:202 aspect, so callers set only a height; a square size letterboxes it. Never on brand blue:
     put it on a white tile there (AuthSplash). -->
<template>
  <span class="inline-flex aspect-[144/202] items-center justify-center">
    <img
      src="/brand/mark.svg?v=3"
      alt="All My Days logo"
      class="block h-full w-full object-contain"
      loading="eager"
      decoding="async"
      width="144"
      height="202"
    >
  </span>
</template>
