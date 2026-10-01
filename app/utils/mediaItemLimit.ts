import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media'

export function mediaItemLimitMessage(subject: 'journal entry' | 'memory' | 'phase') {
  return `A ${subject} can have up to ${MAX_DAY_MEDIA_ITEMS} photos or videos. Remove one before adding another.`
}

export function mediaSelectionLimitMessage(
  remaining: number,
  subject: 'journal entry' | 'memory' | 'phase'
) {
  if (remaining <= 0) return mediaItemLimitMessage(subject)
  return `Only ${remaining} media slot${remaining === 1 ? '' : 's'} remain for this ${subject}. The rest were not added.`
}
