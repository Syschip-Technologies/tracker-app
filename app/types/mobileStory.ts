import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import type { StoryDatePrecision } from '~~/lib/domain/storyDates'

export type MobileStoryEditorKind = 'memory' | 'phase'
export type MobileStoryEditorFocusTarget = 'description' | 'media'

export type MobileStoryEditorSave = {
  kind: MobileStoryEditorKind
  id?: string
  clientId: string
  values: {
    title: string
    eventDate?: string
    eventDatePrecision?: StoryDatePrecision
    startDate?: string
    startDatePrecision?: StoryDatePrecision
    endDate?: string | null
    endDatePrecision?: StoryDatePrecision | null
    categoryId: string | null
    colorKey: string
    description: string | null
  }
  files: Array<{ id: string; file: File }>
  mediaOrderIds: string[]
  removedMediaIds: string[]
}

export type MobileStorySelection =
  | { kind: 'memory'; item: StoryEvent }
  | { kind: 'phase'; item: StoryPhase }
  | null
