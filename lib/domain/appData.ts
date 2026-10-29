import { z } from 'zod';
import {
  dayColorSchema,
  journalStatusSelectionsSchema,
  journalTagIdsSchema
} from './journal';
import { MEDIA_KIND_VALUES } from './media';

export const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, 'Date must be YYYY-MM-DD');

/** Write-side date keys must be real calendar dates in a supported range. The shape
 * alone admitted keys such as 9999-99-99, so one account could create unbounded
 * distinct day rows. Reads keep `dateKeySchema` so stored history always parses. */
export function isWritableDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && year <= 2100 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const writableDateKeySchema = z.string().refine(isWritableDateKey, 'Date must be a valid YYYY-MM-DD');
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
