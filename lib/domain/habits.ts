import { z } from 'zod';
import { dateKeySchema, writableDateKeySchema } from './appData';

const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime());

export const habitIdSchema = z.string().min(1);
/** Habit ids per /api/habits/entries request: keeps the body well inside the route's 16 KB bound (a UUID is about
 * 39 bytes as JSON). Pro habits are unlimited, so callers batch with `fetchHabitEntriesInBatches`. */
export const HABIT_ENTRIES_REQUEST_MAX_IDS = 200;
export const habitTrackingModeSchema = z.enum(['boolean', 'measured']);
export const habitGoalDirectionSchema = z.enum(['at-least', 'at-most']);
export const habitMissedEntryModeSchema = z.enum(['neutral', 'not-done']);
export const habitFrequencyUnitSchema = z.enum(['day', 'week', 'month']);
export const measurementCategorySchema = z.enum(['time', 'distance', 'volume', 'weight', 'energy', 'money', 'count']);
export const measurementTimeFormatSchema = z.enum(['minutes', 'hours', 'hh:mm', 'mm:ss', 'hh:mm:ss']);
export type MeasurementCategory = z.infer<typeof measurementCategorySchema>;

export const timePartsSchema = z.object({
  hh: z.number().int().min(0).max(999).optional(),
  mm: z.number().int().min(0).max(59).optional(),
  ss: z.number().int().min(0).max(59).optional()
}).partial().refine((parts) => Object.keys(parts).length > 0, {
  message: 'Provide at least one time part'
});

export const booleanConfigSchema = z.object({
  count: z.number().int().min(1).max(100),
  interval: z.number().int().min(1).max(365),
  unit: habitFrequencyUnitSchema,
  oncePerDay: z.boolean().optional().default(false)
});

export const measurementConfigSchema = z.object({
  category: measurementCategorySchema,
  unit: z.string().min(1).optional(),
  timeFormat: measurementTimeFormatSchema.optional(),
  goalValue: z.number().nonnegative().optional().nullable(),
  goalParts: timePartsSchema.optional(),
  goalUnit: z.string().min(1).optional(),
  cadenceInterval: z.number().int().min(1).max(365),
  cadenceUnit: habitFrequencyUnitSchema,
  everyCount: z.number().int().min(1).max(1_000_000_000).optional(),
  countLabelSingular: z.string().max(40).optional(),
  countLabelPlural: z.string().max(40).optional(),
  customCountLabel: z.boolean().optional()
}).superRefine((val, ctx) => {
  // Category-specific requirements
  if (val.category === 'time') {
    if (!val.timeFormat) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['timeFormat'], message: 'Select a time format' });
      return;
    }
    const fmt = val.timeFormat;
    if (fmt === 'minutes' || fmt === 'hours') {
      if (val.goalValue == null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['goalValue'], message: 'Provide a numeric time goal' });
      }
      if (!val.unit) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unit'], message: 'Unit is required for minutes/hours' });
      }
    } else {
      // Parts-based formats
      if (!val.goalParts) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['goalParts'], message: 'Provide time parts for this format' });
      }
      // unit optional here
    }
  } else if (val.category === 'count') {
    // count has optional unit/labels; ensure everyCount set if used
    if (val.everyCount != null && val.everyCount <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['everyCount'], message: 'everyCount must be > 0' });
    }
  } else {
    // All other measured categories require a unit
    if (!val.unit) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unit'], message: 'Unit is required' });
    }
  }
});
export type MeasurementConfig = z.infer<typeof measurementConfigSchema>;

export const habitCountPresetCatalog = {
  steps: { singular: 'step', plural: 'steps' },
  reps: { singular: 'rep', plural: 'reps' },
  pages: { singular: 'page', plural: 'pages' },
  servings: { singular: 'serving', plural: 'servings' }
} as const;

const cumulativeCountPresetLabels = new Set(
  Object.values(habitCountPresetCatalog).flatMap((preset) => [preset.singular, preset.plural].map((label) => label.toLowerCase()))
);

export const habitMeasuredUnitCatalog: Record<Exclude<MeasurementCategory, 'count'>, Array<{ label: string; value: string; description: string }>> = {
  time: [
    { label: 'min', value: 'min', description: 'Minutes' },
    { label: 'hr', value: 'hr', description: 'Hours' }
  ],
  distance: [
    { label: 'km', value: 'km', description: 'Kilometers' },
    { label: 'm', value: 'm', description: 'Meters' },
    { label: 'cm', value: 'cm', description: 'Centimeters' },
    { label: 'mi', value: 'mi', description: 'Miles' },
    { label: 'ft', value: 'ft', description: 'Feet' }
  ],
  volume: [
    { label: 'ml', value: 'ml', description: 'Milliliters' },
    { label: 'l', value: 'l', description: 'Liters' },
    { label: 'fl oz', value: 'fl oz', description: 'Fluid ounces' },
    { label: 'cups', value: 'cups', description: 'Cups' },
    { label: 'pt', value: 'pt', description: 'Pints' },
    { label: 'qt', value: 'qt', description: 'Quarts' },
    { label: 'gal', value: 'gal', description: 'Gallons' }
  ],
  weight: [
    { label: 'mg', value: 'mg', description: 'Milligrams' },
    { label: 'g', value: 'g', description: 'Grams' },
    { label: 'kg', value: 'kg', description: 'Kilograms' },
    { label: 'oz', value: 'oz', description: 'Ounces' },
    { label: 'lb', value: 'lb', description: 'Pounds' }
  ],
  energy: [
    { label: 'kcal', value: 'kcal', description: 'Calories' },
    { label: 'cal', value: 'cal', description: 'Calories (small c)' },
    { label: 'kJ', value: 'kJ', description: 'Kilojoules' }
  ],
  money: [
    { label: 'USD', value: 'USD', description: 'US Dollar ($)' },
    { label: 'EUR', value: 'EUR', description: 'Euro (€)' },
    { label: 'GBP', value: 'GBP', description: 'British Pound (£)' },
    { label: 'JPY', value: 'JPY', description: 'Japanese Yen (¥)' },
    { label: 'AUD', value: 'AUD', description: 'Australian Dollar (A$)' },
    { label: 'CAD', value: 'CAD', description: 'Canadian Dollar (C$)' },
    { label: 'INR', value: 'INR', description: 'Indian Rupee (₹)' },
    { label: 'CNY', value: 'CNY', description: 'Chinese Yuan (¥)' }
  ]
};

export type MeasuredMilestoneSemantics = 'cumulative-total' | 'log-count';

const measuredUnitSemanticsCatalog: Record<Exclude<MeasurementCategory, 'count' | 'time'>, MeasuredMilestoneSemantics> = {
  distance: 'cumulative-total',
  volume: 'cumulative-total',
  weight: 'log-count',
  energy: 'cumulative-total',
  money: 'cumulative-total'
};

export function classifyMeasuredMilestoneSemantics(measured: MeasurementConfig | null | undefined): MeasuredMilestoneSemantics {
  if (!measured) return 'log-count';

  if (measured.category === 'time') return 'cumulative-total';

  if (measured.category === 'count') {
    const normalizedCountUnit = (measured.countLabelPlural || measured.countLabelSingular || '').trim().toLowerCase();
    return normalizedCountUnit && cumulativeCountPresetLabels.has(normalizedCountUnit)
      ? 'cumulative-total'
      : 'log-count';
  }

  const categoryUnits = habitMeasuredUnitCatalog[measured.category];
  const normalizedUnit = (measured.goalUnit || measured.unit || '').trim().toLowerCase();
  if (!categoryUnits.some((option) => option.value.toLowerCase() === normalizedUnit)) return 'log-count';
  return measuredUnitSemanticsCatalog[measured.category];
}

export const habitConfigInputSchema = z.object({
  trackingMode: habitTrackingModeSchema,
  direction: habitGoalDirectionSchema.default('at-least'),
  boolean: booleanConfigSchema.optional(),
  measured: measurementConfigSchema.optional(),
  effectiveFrom: dateKeySchema.optional(),
  applyScope: z.enum(['history', 'future']).default('future')
}).superRefine((val, ctx) => {
  if (val.trackingMode === 'boolean' && !val.boolean) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['boolean'], message: 'Boolean config required' });
  }
  if (val.trackingMode === 'measured' && !val.measured) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['measured'], message: 'Measurement config required' });
  }
});

export const habitCreateSchema = z.object({
  id: habitIdSchema.optional(),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  startDate: writableDateKeySchema.optional(),
  endDate: dateKeySchema.optional().nullable(),
  missedEntryMode: habitMissedEntryModeSchema.optional(),
  config: habitConfigInputSchema
});

export const habitUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  startDate: writableDateKeySchema.optional(),
  endDate: dateKeySchema.optional().nullable(),
  missedEntryMode: habitMissedEntryModeSchema.optional(),
  archivedAt: isoDateTimeSchema.optional().nullable(),
  lifecycleDate: dateKeySchema.optional()
});

export const habitArchivePeriodSchema = z.object({
  startedAt: isoDateTimeSchema,
  startDate: dateKeySchema,
  endedAt: isoDateTimeSchema.nullable(),
  endDate: dateKeySchema.nullable()
});

export const habitConfigVersionSchema = z.object({
  id: z.string(),
  habitId: habitIdSchema,
  effectiveFrom: dateKeySchema,
  trackingMode: habitTrackingModeSchema,
  direction: habitGoalDirectionSchema,
  boolean: booleanConfigSchema.nullable(),
  measured: measurementConfigSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const habitSchema = z.object({
  id: habitIdSchema,
  title: z.string(),
  description: z.string().nullable().optional(),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable().optional(),
  missedEntryMode: habitMissedEntryModeSchema,
  sortOrder: z.number().int().default(0),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  archivedAt: isoDateTimeSchema.nullable().optional(),
  archivePeriods: z.array(habitArchivePeriodSchema).default([]),
  hasEntries: z.boolean().default(false),
  currentConfig: habitConfigVersionSchema.nullable()
});

export const habitEntryInputSchema = z.object({
  id: z.string().optional(),
  entryDate: dateKeySchema,
  valueNumber: z.number().optional().nullable(),
  valueCount: z.number().int().optional().nullable(),
  valueParts: timePartsSchema.optional(),
  note: z.string().max(500).optional().nullable()
});

export const habitEntryUpdateSchema = habitEntryInputSchema.partial().extend({
  entryDate: dateKeySchema.optional()
});

export function habitEntryMutationIncludesReport(input: {
  valueNumber?: number | null
  valueCount?: number | null
  valueParts?: unknown
}) {
  return input.valueNumber != null || input.valueCount != null || input.valueParts != null
}

export function habitEntryMutationChangesReport(
  current: Pick<HabitEntry, 'valueNumber' | 'valueCount' | 'valueParts'> | null,
  input: { valueNumber?: number | null; valueCount?: number | null; valueParts?: unknown }
) {
  if (!habitEntryMutationIncludesReport(input)) return false
  if (input.valueNumber != null && input.valueNumber !== current?.valueNumber) return true
  if (input.valueCount != null && input.valueCount !== current?.valueCount) return true
  if (input.valueParts != null && JSON.stringify(input.valueParts) !== JSON.stringify(current?.valueParts)) return true
  return false
}

export const habitEntrySchema = z.object({
  id: z.string(),
  habitId: habitIdSchema,
  entryDate: dateKeySchema,
  valueNumber: z.number().nullable(),
  valueCount: z.number().int().nullable(),
  valueParts: timePartsSchema.nullable(),
  note: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export type HabitTrackingMode = z.infer<typeof habitTrackingModeSchema>;
export type HabitGoalDirection = z.infer<typeof habitGoalDirectionSchema>;
export type HabitMissedEntryMode = z.infer<typeof habitMissedEntryModeSchema>;
export type HabitConfigInput = z.infer<typeof habitConfigInputSchema>;
export type HabitCreateInput = z.infer<typeof habitCreateSchema>;
export type HabitUpdateInput = z.infer<typeof habitUpdateSchema>;
export type HabitConfigVersion = z.infer<typeof habitConfigVersionSchema>;
export type HabitEntryInput = z.infer<typeof habitEntryInputSchema>;
export type HabitEntry = z.infer<typeof habitEntrySchema>;
export type Habit = z.infer<typeof habitSchema>;

export function isSingleDayBinaryHabit(habit: Pick<Habit, 'currentConfig'>): boolean {
  const config = habit.currentConfig;
  const boolean = config?.trackingMode === 'boolean' ? config.boolean : null;

  return Boolean(
    boolean
    && boolean.unit === 'day'
    && (boolean.interval || 1) === 1
    && (boolean.count || 1) === 1
    && boolean.oncePerDay
  );
}
