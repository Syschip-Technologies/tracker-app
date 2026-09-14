import type { StoryEventMediaItem } from './story'
import { storyMediaAspectRatio, storyMediaOrientation } from './storyMediaLayout'

export type StoryExportCoverMode = 'fill' | 'full' | 'hidden'
export type StoryExportNoteSize = 'small' | 'medium' | 'large'
export const STORY_EXPORT_EXCERPT_MAX_LENGTH = 420

function normalizeStoryExportNotes(value: string | null | undefined) {
  return (value ?? '').replace(/\r\n?/g, '\n').trim()
}

export function storyExportExcerpt(
  value: string | null | undefined,
  enabled: boolean,
  maxLength = STORY_EXPORT_EXCERPT_MAX_LENGTH
) {
  if (!enabled) return ''
  const text = normalizeStoryExportNotes(value)
  const limit = Math.max(1, Math.floor(maxLength))
  if (text.length <= limit) return text
  if (limit === 1) return '…'

  const candidate = text.slice(0, limit - 1)
  const boundary = Math.max(candidate.lastIndexOf(' '), candidate.lastIndexOf('\n'), candidate.lastIndexOf('\t'))
  const excerpt = (boundary > Math.floor(limit * 0.55) ? candidate.slice(0, boundary) : candidate).trimEnd()
  return `${excerpt}…`
}

export function storyExportExcerptWasShortened(
  value: string | null | undefined,
  maxLength = STORY_EXPORT_EXCERPT_MAX_LENGTH
) {
  return normalizeStoryExportNotes(value).length > Math.max(1, Math.floor(maxLength))
}

export function storyExportCoverAspectRatio(
  item: Pick<StoryEventMediaItem, 'aspectRatio' | 'width' | 'height'>,
  mode: StoryExportCoverMode
) {
  if (mode === 'hidden') return 1
  const ratio = storyMediaAspectRatio(item)
  // Keep the exported card within a useful share-image shape while preserving
  // the whole image inside the frame. Extreme portrait/landscape media uses a
  // soft backdrop rather than making the card taller or wider without bound.
  if (mode === 'full') return Math.min(16 / 9, Math.max(3 / 4, ratio))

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
