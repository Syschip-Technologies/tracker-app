<script setup lang="ts">
// cut="small" is the small-size cut (wider gaps) for marks under 32px tall; the regular cut fills the gaps in there.
const props = withDefaults(defineProps<{ cut?: 'regular' | 'small' }>(), { cut: 'regular' })
const src = computed(() => props.cut === 'small' ? '/brand/mark-small.svg?v=1' : '/brand/mark.svg?v=3')
</script>

<!-- Full-colour brand mark (design/brand/final/mark(-small).svg via pnpm brand:assets). Keeps the mark's
     144:202 aspect, so callers set only a height; a square size letterboxes it. Never on brand blue:
     put it on a white tile there (AuthSplash). The image is out of flow, so the box's size comes only from the
     caller's height and the aspect: iOS WebKit otherwise sized rows around the image's natural 144px width,
     which pushed the auth brand left of centre. -->
<template>
  <span class="relative inline-block aspect-[144/202]">
    <img
      :src="src"
      alt="All My Days logo"
      class="absolute inset-0 block size-full object-contain"
      loading="eager"
      decoding="async"
      width="144"
      height="202"
    >
  </span>
</template>
