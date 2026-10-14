<script setup lang="ts">
withDefaults(defineProps<{
  align?: 'start' | 'end' | 'center'
}>(), {
  align: 'end'
})
</script>

<template>
  <div
    class="app-export-brand"
    :class="{
      'justify-start': align === 'start',
      'justify-end': align === 'end',
      'justify-center': align === 'center'
    }"
  >
    <span>Made with</span>
    <!-- Small-cut mark (wider gaps) because it renders at 18px; a local raster so the export can wait for it. -->
    <img src="/brand/mark-small-96.png" alt="" width="96" height="96" data-export-required="true">
    <strong>All My Days</strong>
  </div>
</template>

<style scoped>
/* The two labels differ in size and face, so they share a baseline; the mark stays centred. */
.app-export-brand {
  display: flex;
  min-height: 20px;
  align-items: baseline;
  gap: 6px;
  color: var(--story-export-muted, var(--ui-text-muted));
}

.app-export-brand > span {
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
}

.app-export-brand > img {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  align-self: center;
  object-fit: contain;
}

.app-export-brand > strong {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-weight: 750;
  line-height: 1;
  color: var(--story-export-heading, var(--ui-text-highlighted));
}
</style>
