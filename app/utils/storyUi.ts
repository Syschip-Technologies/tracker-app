export const storySwatchColorValue = (swatch: string) =>
  `var(--story-phase-${swatch}-500, var(--story-phase-neutral-500))`

const storyColorFamilies = new Set([
  'blue', 'rose', 'emerald', 'amber', 'violet', 'cyan', 'lime', 'orange',
  'pink', 'red', 'yellow', 'teal', 'indigo', 'purple', 'neutral'
])

export const storyColorValue = (key: string | null | undefined) => {
  const safe = (key || 'neutral').toLowerCase().replace(/[^a-z0-9-]/g, '')
  const [family, shadePart] = safe.split('-')
  const tokenFamily = storyColorFamilies.has(family || '') ? family : 'neutral'
  const shade = /^\d+$/.test(shadePart || '') ? shadePart : '500'
  return `var(--story-phase-${tokenFamily}-${shade})`
}

export const storyDotStyle = (swatch: string) => ({
  backgroundColor: storySwatchColorValue(swatch)
})

export const storySelectedStyle = (swatch: string) => ({
  backgroundColor: `color-mix(in srgb, ${storySwatchColorValue(swatch)} 18%, var(--habit-modal-flat-bg))`,
  borderColor: `color-mix(in srgb, ${storySwatchColorValue(swatch)} 58%, var(--ui-border))`,
  color: `color-mix(in srgb, ${storySwatchColorValue(swatch)} 78%, var(--ui-text))`
})
