import type { StoryEventMediaItem } from './story'
import { storyMediaAspectRatio, storyMediaOrientation } from './storyMediaLayout'
import { truncateTextAtWordBoundary } from '../utils/textExcerpt'

export type StoryExportCoverMode = 'fill' | 'full' | 'hidden'

export function storyExportExcerpt(value: string | null | undefined, enabled: boolean, maxLength = 420) {
  if (!enabled) return ''
  return truncateTextAtWordBoundary(value ?? '', maxLength)
}

export function storyExportCoverAspectRatio(
  item: Pick<StoryEventMediaItem, 'aspectRatio' | 'width' | 'height'>,
  mode: StoryExportCoverMode
) {
  if (mode === 'hidden') return 1
  const ratio = storyMediaAspectRatio(item)
  if (mode === 'full') return ratio

  const orientation = storyMediaOrientation(item)
  if (orientation === 'portrait') return 4 / 5
  if (orientation === 'square') return 1
  return Math.min(2, Math.max(4 / 3, ratio))
}

export function storyMediaCollectionLabel(items: Pick<StoryEventMediaItem, 'mediaKind'>[]) {
  const count = items.length
  const imageCount = items.filter(item => item.mediaKind === 'image').length
  const noun = imageCount === count
    ? count === 1 ? 'photo' : 'photos'
    : imageCount === 0
      ? count === 1 ? 'video' : 'videos'
      : 'photos and videos'
  return `View all ${count} ${noun}`
}
