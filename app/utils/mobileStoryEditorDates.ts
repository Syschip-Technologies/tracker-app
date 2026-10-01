import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import {
  projectStoryDate,
  storyDateInputFromProjection,
  storyDateInputSchema,
  type StoryDateInput,
  type StoryDatePrecision
} from '~~/lib/domain/storyDates';

export type MobileStoryPhaseEndState = 'ongoing' | 'ended' | 'unknown';

export type MobileStoryEditorDateState = {
  dateInput: StoryDateInput;
  endDateInput: StoryDateInput | null;
  phaseEndState: MobileStoryPhaseEndState;
};

export function initializeMobileStoryEditorDates(args: {
  kind: 'memory' | 'phase';
  item: StoryEvent | StoryPhase | null;
  defaultDate: string;
}): MobileStoryEditorDateState {
  if (args.item && 'eventDate' in args.item) {
    return {
      dateInput: storyDateInputFromProjection(
        args.item.eventDate,
        args.item.eventDatePrecision ?? 'day'
      ),
      endDateInput: null,
      phaseEndState: 'unknown'
    };
  }

  if (args.item && 'startDate' in args.item) {
    return {
      dateInput: storyDateInputFromProjection(
        args.item.startDate,
        args.item.startDatePrecision ?? 'day'
      ),
      endDateInput: args.item.endDate
        ? storyDateInputFromProjection(args.item.endDate, args.item.endDatePrecision ?? 'day')
        : null,
      phaseEndState: args.item.endDate ? 'ended' : 'ongoing'
    };
  }

  return {
    dateInput: storyDateInputFromProjection(args.defaultDate, 'day'),
    endDateInput: null,
    phaseEndState: args.kind === 'phase' ? 'ongoing' : 'unknown'
  };
}

export type MobileStoryEditorDateValues =
  | { eventDate: string; eventDatePrecision: StoryDatePrecision }
  | {
      startDate: string;
      startDatePrecision: StoryDatePrecision;
      endDate: string | null;
      endDatePrecision: StoryDatePrecision | null;
    };

export function mobileStoryEditorDateValues(args: {
  kind: 'memory' | 'phase';
  dateInput: StoryDateInput;
  endDateInput: StoryDateInput | null;
  phaseEndState: MobileStoryPhaseEndState;
  currentDay: string;
}): MobileStoryEditorDateValues {
  const primary = storyDateInputSchema.parse(args.dateInput);
  if (args.kind === 'memory') {
    return {
      eventDate: projectStoryDate(primary, 'event'),
      eventDatePrecision: primary.precision
    };
  }

  if (args.phaseEndState === 'ongoing') {
    return {
      startDate: projectStoryDate(primary, 'start'),
      startDatePrecision: primary.precision,
      endDate: null,
      endDatePrecision: null
    };
  }

  const end = storyDateInputSchema.parse(args.endDateInput);
  return {
    startDate: projectStoryDate(primary, 'start'),
    startDatePrecision: primary.precision,
    endDate: projectStoryDate(end, 'end', args.currentDay),
    endDatePrecision: end.precision
  };
}
