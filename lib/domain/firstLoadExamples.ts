import { z } from 'zod';
import { dateKeySchema, type DayEntry } from './appData';
import { MEDIA_KIND_VALUES } from './media';
import type { StoryEvent, StoryEventMediaItem, StoryPhase } from './story';

export const exampleVisibilityKeySchema = z.enum(['journal', 'story', 'habits', 'resurfacing']);

export const exampleDismissalsSchema = z.object({
  journal: z.boolean().default(false),
  story: z.boolean().default(false),
  habits: z.boolean().default(false),
  resurfacing: z.boolean().default(false)
}).default({
  journal: false,
  story: false,
  habits: false,
  resurfacing: false
});

export const exampleMediaSchema = z.object({
  id: z.string().min(1),
  mediaKind: z.enum(MEDIA_KIND_VALUES).default('image'),
  contentType: z.string().nullable().default(null),
  originalUrl: z.string().min(1),
  thumbUrl: z.string().min(1),
  aspect: z.enum(['portrait', 'landscape', 'square']).default('landscape'),
  width: z.number().int().positive().nullable().default(null),
  height: z.number().int().positive().nullable().default(null),
  aspectRatio: z.number().positive().nullable().default(null),
  durationMs: z.number().int().nonnegative().nullable().default(null)
});

export const journalExampleSchema = z.object({
  date: dateKeySchema,
  weekdayLabel: z.string().min(1),
  dateLabel: z.string().min(1),
  summary: z.string().min(1),
  journalEntry: z.string().min(1),
  media: z.array(exampleMediaSchema).default([])
});

export const storyExampleSchema = z.object({
  phase: z.object({
    title: z.string().min(1),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    colorKey: z.string().min(1),
    description: z.string().nullable(),
    media: z.array(exampleMediaSchema).default([])
  }),
  event: z.object({
    title: z.string().min(1),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    colorKey: z.string().min(1),
    description: z.string().nullable(),
    media: z.array(exampleMediaSchema).default([])
  })
});

export const habitExampleSchema = z.object({
  title: z.string().min(1),
  cadenceLabel: z.string().min(1),
  statusLabel: z.string().min(1),
  progressLabel: z.string().min(1),
  progressFill: z.number().min(0).max(1),
  streak: z.number().int().nonnegative()
});

export const firstLoadExamplesObjectSchema = z.object({
  journal: journalExampleSchema.nullable().default(null),
  story: storyExampleSchema.nullable().default(null),
  habits: habitExampleSchema.nullable().default(null),
  resurfacing: z.unknown().nullable().default(null)
});

export const firstLoadExamplesSchema = firstLoadExamplesObjectSchema.default({
  journal: null,
  story: null,
  habits: null,
  resurfacing: null
});

export const FIRST_LOAD_EXAMPLE_MEDIA = {
  journal1: {
    id: 'example-journal-1',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/journal-1.png',
    thumbUrl: '/example-fixtures/journal-1.png',
    aspect: 'landscape',
    width: 1184,
    height: 800,
    aspectRatio: 1184 / 800
  },
  journal2: {
    id: 'example-journal-2',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/journal-2.png',
    thumbUrl: '/example-fixtures/journal-2.png',
    aspect: 'landscape',
    width: 1184,
    height: 800,
    aspectRatio: 1184 / 800
  },
  phase1: {
    id: 'example-phase-1',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/phase-1.png',
    thumbUrl: '/example-fixtures/phase-1.png',
    aspect: 'landscape'
  },
  phase2: {
    id: 'example-phase-2',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/phase-2.png',
    thumbUrl: '/example-fixtures/phase-2.png',
    aspect: 'landscape'
  },
  phase3: {
    id: 'example-phase-3',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/phase-3.png',
    thumbUrl: '/example-fixtures/phase-3.png',
    aspect: 'landscape'
  },
  event1: {
    id: 'example-event-1',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/event-1.png',
    thumbUrl: '/example-fixtures/event-1.png',
    aspect: 'portrait',
    width: 784,
    height: 1200,
    aspectRatio: 784 / 1200
  },
  event2: {
    id: 'example-event-2',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/event-2.png',
    thumbUrl: '/example-fixtures/event-2.png',
    aspect: 'portrait',
    width: 578,
    height: 792,
    aspectRatio: 578 / 792
  },
  resurfacing1: {
    id: 'example-resurfacing-1',
    mediaKind: 'image',
    contentType: 'image/png',
    originalUrl: '/example-fixtures/resurfacing-1.png',
    thumbUrl: '/example-fixtures/resurfacing-1.png',
    aspect: 'landscape'
  }
} as const;

export const FIRST_LOAD_EXAMPLE_JOURNAL_ENTRY = `A fairly ordinary day for the most part. Spent the afternoon running errands and ticking off the usual chores. On my way back from the supermarket, I decided to pick up an Americano at Starbucks. I was waiting in line, when a couple who'd picked up their order and was walking out looked vaguely familiar, and I had to look again. As it turned out, they were staring back at me too. The woman was the first one to shout, "Kevin!"

It took a few seconds to click, but it was Josh and Sarah from Mattos High! I hadn't seen them in years, maybe a decade at this point, and we'd completely lost touch. Apparently, they had both been working together for the past year at an office just down the road.

We abandoned our plans for the evening and grabbed a table at a nearby restaurant instead. We stayed out way too late talking about old teachers, where everyone from our class ended up, and how weirdly fast time is moving. Josh was just as funny as I remembered him, and it was easily the most I'd laughed all month. Sarah, still the party girl, dragged us to a bar afterward where we got drunk just like we used to when we were 18.

Thankfully, I managed to get their numbers before we all caught our cabs. I couldn't help smiling all the way through the ride home.`;

export function parseDateKeyToLocalDate(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map((value) => Number.parseInt(value, 10));
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

export function formatDateKeyFromLocalDate(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = parseDateKeyToLocalDate(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateKeyFromLocalDate(date);
}

export function buildJournalExample(todayDateKey: string) {
  const date = todayDateKey;
  const localDate = parseDateKeyToLocalDate(date);
  return journalExampleSchema.parse({
    date,
    weekdayLabel: new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(localDate),
    dateLabel: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(localDate),
    summary: 'Ran into Josh and Sarah from school! What are the odds!',
    journalEntry: FIRST_LOAD_EXAMPLE_JOURNAL_ENTRY,
    media: [FIRST_LOAD_EXAMPLE_MEDIA.journal1, FIRST_LOAD_EXAMPLE_MEDIA.journal2]
  });
}

const EXAMPLE_CREATED_AT = '2024-01-01T00:00:00.000Z';

export function toExampleStoryMediaItem(item: ExampleMedia): StoryEventMediaItem {
  return {
    id: item.id,
    mediaKind: item.mediaKind,
    source: 'desktop',
    createdAt: EXAMPLE_CREATED_AT,
    updatedAt: EXAMPLE_CREATED_AT,
    originalContentType: item.contentType ?? 'image/jpeg',
    thumbContentType: item.contentType ?? 'image/jpeg',
    originalFilename: null,
    originalUrl: item.originalUrl,
    thumbUrl: item.thumbUrl,
    width: item.width,
    height: item.height,
    aspectRatio: item.aspectRatio,
    durationMs: item.durationMs,
    posterTimeMs: null
  };
}

export function buildJournalExampleDayEntry(todayDateKey: string): DayEntry {
  const example = buildJournalExample(todayDateKey);
  return {
    date: example.date,
    text: example.summary,
    journalEntry: example.journalEntry,
    color: 'green',
    statusSelections: { mood: 'great' },
    tagIds: ['friends'],
    completedHabits: [],
    mediaCount: example.media.length,
    mediaThumbUrl: example.media[0]?.thumbUrl ?? null,
    mediaThumbWidth: example.media[0]?.width ?? null,
    mediaThumbHeight: example.media[0]?.height ?? null,
    mediaThumbPreviewUrl: example.media[0]?.thumbUrl ?? null,
    mediaThumbKind: example.media[0]?.mediaKind ?? null,
    mediaThumbDurationMs: example.media[0]?.durationMs ?? null,
    createdAt: `${example.date}T12:00:00.000Z`,
    updatedAt: `${example.date}T12:00:00.000Z`
  };
}

export function exampleResurfacingSourceDate(todayDateKey: string): string {
  const today = parseDateKeyToLocalDate(todayDateKey);
  const sourceYear = today.getFullYear() - 1;
  const sourceMonth = today.getMonth();
  const sourceDay = Math.min(today.getDate(), new Date(sourceYear, sourceMonth + 1, 0).getDate());
  return formatDateKeyFromLocalDate(new Date(sourceYear, sourceMonth, sourceDay));
}

export const FIRST_LOAD_EXAMPLES = {
  story: storyExampleSchema.parse({
    phase: {
      title: 'Joseph ❤️ Clara',
      startDate: '2022-02-14',
      endDate: null,
      colorKey: 'rose',
      description: null,
      media: [FIRST_LOAD_EXAMPLE_MEDIA.phase1, FIRST_LOAD_EXAMPLE_MEDIA.phase2, FIRST_LOAD_EXAMPLE_MEDIA.phase3]
    },
    event: {
      title: 'Florida trip to remember!',
      eventDate: '2023-08-18',
      colorKey: 'cyan',
      description: 'The girls\' trip finally made it out of the group chat! Beach all day, fries for dinner twice, and we laughed until our faces hurt. Already planning the next one.',
      media: [FIRST_LOAD_EXAMPLE_MEDIA.event1, FIRST_LOAD_EXAMPLE_MEDIA.event2]
    }
  }),
  habits: habitExampleSchema.parse({
    title: 'Reading time',
    cadenceLabel: 'Weekly',
    statusLabel: 'Due today',
    progressLabel: 'Weekly goal',
    progressFill: 0.75,
    streak: 6
  })
};

export function buildStoryExamplePhase(): StoryPhase {
  const phase = FIRST_LOAD_EXAMPLES.story.phase;
  return {
    id: 'example-phase',
    title: phase.title,
    startDate: phase.startDate,
    startDatePrecision: 'day',
    endDate: phase.endDate,
    endDatePrecision: phase.endDate ? 'day' : null,
    categoryId: 'relationships',
    colorKey: phase.colorKey,
    description: phase.description,
    detailPromptDismissed: false,
    media: phase.media.map(toExampleStoryMediaItem),
    sortOrder: 0,
    revision: 1,
    createdAt: EXAMPLE_CREATED_AT,
    updatedAt: EXAMPLE_CREATED_AT
  };
}

export function buildStoryExampleEvent(): StoryEvent {
  const event = FIRST_LOAD_EXAMPLES.story.event;
  return {
    id: 'example-event',
    title: event.title,
    eventDate: event.eventDate,
    eventDatePrecision: 'day',
    categoryId: 'travel',
    colorKey: event.colorKey,
    description: event.description,
    detailPromptDismissed: false,
    media: event.media.map(toExampleStoryMediaItem),
    revision: 1,
    createdAt: EXAMPLE_CREATED_AT,
    updatedAt: EXAMPLE_CREATED_AT
  };
}

export type ExampleVisibilityKey = z.infer<typeof exampleVisibilityKeySchema>;
export type ExampleDismissals = z.infer<typeof exampleDismissalsSchema>;
export type ExampleMedia = z.infer<typeof exampleMediaSchema>;
export type JournalExample = z.infer<typeof journalExampleSchema>;
export type StoryExample = z.infer<typeof storyExampleSchema>;
export type HabitExample = z.infer<typeof habitExampleSchema>;
export type FirstLoadExamples = z.infer<typeof firstLoadExamplesSchema>;
