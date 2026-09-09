export const storySwatchColorValue = (swatch: string) =>
  `var(--story-phase-${swatch}-500, var(--story-phase-neutral-500))`

export const storyDotStyle = (swatch: string) => ({
  backgroundColor: storySwatchColorValue(swatch)
})

export const storySelectedStyle = (swatch: string) => ({
  backgroundColor: `color-mix(in srgb, ${storySwatchColorValue(swatch)} 18%, var(--habit-modal-flat-bg))`,
  borderColor: `color-mix(in srgb, ${storySwatchColorValue(swatch)} 58%, var(--ui-border))`,
  color: `color-mix(in srgb, ${storySwatchColorValue(swatch)} 78%, var(--ui-text))`
})
