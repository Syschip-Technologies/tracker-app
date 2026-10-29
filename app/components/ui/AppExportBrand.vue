<template>
  <div class="app-export-brand">
    <span class="app-export-brand__label">Made with</span>
    <!-- Small-cut mark (wider gaps) because it renders at 18px; a local raster so the export can wait for it. -->
    <img src="/brand/mark-small-96.png" alt="" width="96" height="96" data-export-required="true">
    <!-- The name is the outlined wordmark (Varela Round, design/brand), never live text in the user's title font. -->
    <span class="sr-only">All My Days</span>
    <BrandWordmark class="app-export-brand__name" />
  </div>
</template>

<style scoped>
/* Centred signature: label, mark and name share one centre line. The label is trimmed to its cap height and the
   wordmark is shifted by its descender share, so both centre on their capitals, as the mark centres on itself. */
.app-export-brand {
  display: flex;
  min-height: 20px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--story-export-muted, var(--ui-text-muted));
}

.app-export-brand__label {
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  text-box: trim-both cap alphabetic;
}

.app-export-brand > img {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  object-fit: contain;
}

/* Box = ink extent (caps 700 of 970 units above a 235-unit descender), so the caps' centre sits 101/970 above the
   box's: move it down by that share. 13px gives ~9.4px caps, a step above the label. */
.app-export-brand__name {
  height: 13px;
  flex: 0 0 auto;
  transform: translateY(10.4%);
  color: var(--story-export-heading, var(--ui-text-highlighted));
}
</style>
