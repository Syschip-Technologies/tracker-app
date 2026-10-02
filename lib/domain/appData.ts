import { z } from 'zod';
import {
  dayColorSchema,
  journalStatusSelectionsSchema,
  journalTagIdsSchema
} from './journal';
import { MEDIA_KIND_VALUES } from './media';

export const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, 'Date must be YYYY-MM-DD');
export const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime()).optional().nullable();

export const habitIdSchema = z.string().min(1);

export const appDataHabitSchema = z.object({
  id: habitIdSchema,
  title: z.string().min(1),
  startDate: dateKeySchema,
  completedAt: dateKeySchema.optional().nullable(),
  description: z.string().optional().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const dayEntrySchema = z.object({
  date: dateKeySchema,
  text: z.string().default(''),
  journalEntry: z.string().optional().nullable(),
  color: dayColorSchema,
  statusSelections: journalStatusSelectionsSchema.default({}),
  tagIds: journalTagIdsSchema.default([]),
  completedHabits: z.array(habitIdSchema).default([]),
  mediaCount: z.number().int().nonnegative().default(0),
  mediaThumbUrl: z.string().min(1).optional().nullable(),
  mediaThumbPreviewUrl: z.string().min(1).optional().nullable(),
  mediaThumbKind: z.enum(MEDIA_KIND_VALUES).optional().nullable(),
  mediaThumbWidth: z.number().int().positive().optional().nullable(),
  mediaThumbHeight: z.number().int().positive().optional().nullable(),
  mediaThumbDurationMs: z.number().int().nonnegative().optional().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const appDataSchema = z.object({
  version: z.literal(1).default(1),
  days: z.array(dayEntrySchema).max(1000),
  habits: z.array(appDataHabitSchema).max(200)
});

export type DateKey = z.infer<typeof dateKeySchema>;
export type DayColor = z.infer<typeof dayColorSchema>;
export type AppDataHabit = z.infer<typeof appDataHabitSchema>;
export type DayEntry = z.infer<typeof dayEntrySchema>;
export type AppData = z.infer<typeof appDataSchema>;

export const appDataUpsertSchema = appDataSchema.extend({
  version: z.literal(1).default(1)
});
