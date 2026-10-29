import type { StoryEventMediaItem } from './story'

export type StoryMediaOrientation = 'portrait' | 'square' | 'landscape'
export type StoryMediaMosaicLayout =
  | 'single-portrait'
  | 'single-square'
  | 'single-landscape'
  | 'pair-columns'
  | 'pair-stacked'
  | 'pair-mixed'
  | 'trio-portrait-lead'
  | 'trio-landscape-lead'

export function storyMediaAspectRatio(item: Pick<StoryEventMediaItem, 'aspectRatio' | 'width' | 'height'>) {
  if (typeof item.aspectRatio === 'number' && Number.isFinite(item.aspectRatio) && item.aspectRatio > 0) {
    return item.aspectRatio
  }
  if (typeof item.width === 'number' && typeof item.height === 'number' && item.width > 0 && item.height > 0) {
    return item.width / item.height
  }
  return 1
}

export function storyMediaOrientation(item: Pick<StoryEventMediaItem, 'aspectRatio' | 'width' | 'height'>): StoryMediaOrientation {
  const ratio = storyMediaAspectRatio(item)
  if (ratio < 0.88) return 'portrait'
  if (ratio > 1.2) return 'landscape'
  return 'square'
}

export function storyMediaMosaicLayout(items: StoryEventMediaItem[]): StoryMediaMosaicLayout | null {
  if (!items.length) return null
  const lead = storyMediaOrientation(items[0]!)
  if (items.length === 1) return `single-${lead}`
  if (items.length === 2) {
    const second = storyMediaOrientation(items[1]!)
    if (lead === 'landscape' && second === 'landscape') return 'pair-stacked'
    if (lead === 'portrait' && second === 'portrait') return 'pair-columns'
    return 'pair-mixed'
  }
  return lead === 'portrait' ? 'trio-portrait-lead' : 'trio-landscape-lead'
}

export function buildStoryMediaMasonryColumns<T extends Pick<StoryEventMediaItem, 'aspectRatio' | 'width' | 'height'>>(
  items: T[],
  columnCount = 2
) {
  const safeColumnCount = Math.max(1, Math.floor(columnCount))
  const columns: T[][] = Array.from({ length: safeColumnCount }, () => [])
  const columnHeights = Array.from({ length: safeColumnCount }, () => 0)

  items.forEach((item) => {
    const nextColumn = columnHeights.reduce(
      (shortestIndex, height, index) => height < columnHeights[shortestIndex]! ? index : shortestIndex,
      0
    )
    columns[nextColumn]!.push(item)
    columnHeights[nextColumn] += 1 / storyMediaAspectRatio(item)
  })

  return columns
}
