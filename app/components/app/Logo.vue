<script setup lang="ts">
// cut="small" is the small-size cut (wider gaps) for marks under 32px tall; the regular cut fills the gaps in there.
const props = withDefaults(defineProps<{ cut?: 'regular' | 'small' }>(), { cut: 'regular' })
const src = computed(() => props.cut === 'small' ? '/brand/mark-small.svg?v=1' : '/brand/mark.svg?v=3')
</script>

<!-- Full-colour brand mark (design/brand/final/mark(-small).svg via pnpm brand:assets). Keeps the mark's
     144:202 aspect, so callers set only a height; a square size letterboxes it. Never on brand blue:
     put it on a white tile there (AuthSplash). -->
<template>
  <span class="inline-flex aspect-[144/202] items-center justify-center">
    <img
      :src="src"
      alt="All My Days logo"
      class="block h-full w-full object-contain"
      loading="eager"
      decoding="async"
      width="144"
      height="202"
    >
  </span>
</template>
