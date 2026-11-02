<script setup lang="ts">
// One anchored part of a LegalDocument; `id` is a published anchor, keep it stable.
defineProps<{ id: string, title: string }>()
</script>

<template>
  <section :id="id" class="legal-section">
    <h2>{{ title }}</h2>
    <slot />
  </section>
</template>

<style scoped>
.legal-section {
  margin-top: 48px;
  padding-top: 40px;
  border-top: 1px solid var(--lp-line);
  scroll-margin-top: 104px;
}

h2 {
  margin-bottom: 14px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.2vw, 26px);
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

/* Sub-parts (h3 with their own anchors, e.g. #delete-account) land below the fixed nav too. */
:slotted([id]) {
  scroll-margin-top: 104px;
}
</style>
