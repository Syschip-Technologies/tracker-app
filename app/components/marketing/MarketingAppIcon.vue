<script setup lang="ts">
import type { Brand } from '~~/lib/marketing/brands'

// Invariants: every app's icon on the comparison pages sits on one tile shape (owner, 2026-12-03: the logos read as
// one set): the same size (--icon, default 32px) and corners everywhere. An app icon that is a tile of its own
// (`full`) fills it; a mark (ours, Day One) is inset on its plate, white as their own app icons are, so each keeps
// its shape on dark and on either colour of a split opening. Decorative: the app's name always sits beside it.
// `lazy`: where the icon starts hidden (the header's Compare menu), so it loads only when shown.
defineProps<{ brand: Brand, lazy?: boolean }>()
</script>

<template>
  <span class="app-icon" :class="{ full: brand.full }" :style="{ '--app': brand.hue, '--plate': brand.plate }" aria-hidden="true">
    <img :src="brand.logo" alt="" width="64" height="64" :loading="lazy ? 'lazy' : undefined">
  </span>
</template>

<style scoped>
.app-icon {
  display: inline-grid;
  flex-shrink: 0;
  place-items: center;
  width: var(--icon, 32px);
  height: var(--icon, 32px);
  overflow: hidden;
  border-radius: 24%;
  background: var(--plate, color-mix(in srgb, var(--app) 14%, var(--lp-surface)));
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}

.app-icon img {
  width: 68%;
  height: 68%;
  object-fit: contain;
}

.app-icon.full {
  background: none;
}

.app-icon.full img {
  width: 100%;
  height: 100%;
}
</style>
