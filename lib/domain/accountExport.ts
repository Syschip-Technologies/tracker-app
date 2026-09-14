import { z } from 'zod';

export const ACCOUNT_EXPORT_FORMAT = 'all-my-days-export' as const;
export const ACCOUNT_EXPORT_SCHEMA_VERSION = 2 as const;
export const ACCOUNT_EXPORT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const nullableString = z.string().nullable();
const timestamp = z.string().datetime({ offset: true });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeParts = z.object({
  hh: z.number().int().nonnegative().max(999).optional(),
  mm: z.number().int().nonnegative().max(59).optional(),
  ss: z.number().int().nonnegative().max(59).optional()
}).strict();

export const exportMediaLinkSchema = z.object({
  kind: z.enum(['journal', 'event', 'phase']),
  id: z.string().min(1),
  order: z.number().int().nonnegative()
}).strict();

export const exportMediaSchema = z.object({
  id: z.string().min(1),
  path: z.string().regex(/^media\/[A-Za-z0-9_-]+\.[a-z0-9]+$/),
  originalFilename: nullableString,
  mimeType: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  kind: z.enum(['image', 'video']),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  createdAt: timestamp,
  originalFidelity: z.enum(['source-preserved', 'legacy-stored']),
  links: z.array(exportMediaLinkSchema)
}).strict();

export const exportJournalEntrySchema = z.object({
  id: z.string().min(1),
  date,
  summary: z.string(),
  journalText: nullableString,
  color: z.string(),
  statusSelections: z.record(z.string(), z.string()),
  tagIds: z.array(z.string()),
  unresolvedStatusReferences: z.array(z.string()),
  unresolvedTagIds: z.array(z.string()),
  legacyCompletedHabitIds: z.array(z.string()),
  mediaIds: z.array(z.string()),
  createdAt: timestamp,
  updatedAt: timestamp
}).strict();

export const exportHabitConfigSchema = z.object({
  id: z.string(), effectiveFrom: date, trackingMode: z.enum(['boolean', 'measured']),
  direction: z.enum(['at-least', 'at-most']),
  booleanCount: z.number().int().nullable(), booleanOncePerDay: z.boolean(),
  booleanInterval: z.number().int().nullable(), booleanUnit: nullableString,
  measurementCategory: z.enum(['time', 'distance', 'volume', 'weight', 'energy', 'money', 'count']).nullable(),
  measurementUnit: nullableString,
  measurementTimeFormat: z.enum(['minutes', 'hours', 'hh:mm', 'mm:ss', 'hh:mm:ss']).nullable(),
  measurementGoalValue: z.number().nullable(),
  measurementGoalUnit: nullableString, measurementGoalParts: timeParts.nullable(),
  measurementEveryInterval: z.number().int().nullable(),
  measurementEveryUnit: z.enum(['day', 'week', 'month']).nullable(),
  measurementEveryCount: z.number().int().nullable(), measurementCountLabelSingular: nullableString,
  measurementCountLabelPlural: nullableString, customCountLabel: z.boolean(),
  createdAt: timestamp, updatedAt: timestamp
}).strict();

export const exportHabitEntrySchema = z.object({
  id: z.string(), date, valueNumber: z.number().nullable(), valueCount: z.number().int().nullable(),
  valueParts: timeParts.nullable(), note: nullableString, createdAt: timestamp, updatedAt: timestamp
}).strict();

export const exportHabitBaseSchema = z.object({
  id: z.string(), title: z.string(), description: nullableString, startDate: date,
  endDate: date.nullable(), completedAt: nullableString, archivedAt: nullableString,
  missedEntryMode: z.enum(['neutral', 'not-done']), order: z.number().int(), currentConfigId: nullableString,
  createdAt: timestamp, updatedAt: timestamp
}).strict();

export const exportHabitSchema = exportHabitBaseSchema.extend({
  configurations: z.array(exportHabitConfigSchema),
  entries: z.array(exportHabitEntrySchema)
}).strict();

const storyDateFields = {
  precision: z.enum(['day', 'month', 'year']),
  approximate: z.boolean()
};
export const exportStoryPhaseSchema = z.object({
  id: z.string(), title: z.string(), description: nullableString, startDate: date,
  startDatePrecision: storyDateFields.precision, startDateApproximate: storyDateFields.approximate,
  endDate: date.nullable(), endDatePrecision: storyDateFields.precision.nullable(),
  endDateApproximate: storyDateFields.approximate, categoryId: nullableString,
  categoryUnresolved: z.boolean(), color: z.string(), order: z.number().int(), mediaIds: z.array(z.string()),
  createdAt: timestamp, updatedAt: timestamp
}).strict();
export const exportStoryEventSchema = z.object({
  id: z.string(), title: z.string(), description: nullableString, date,
  datePrecision: storyDateFields.precision, dateApproximate: storyDateFields.approximate,
  categoryId: nullableString, categoryUnresolved: z.boolean(), legacyCategory: nullableString, color: nullableString,
  phaseId: nullableString, mediaIds: z.array(z.string()), createdAt: timestamp, updatedAt: timestamp
}).strict();
export const exportStoryPlanSchema = z.object({
  id: z.string(), title: z.string(), description: nullableString, targetDate: date.nullable(),
  status: z.string(), color: nullableString, createdAt: timestamp, updatedAt: timestamp
}).strict();

export const exportWeeklyReflectionSchema = z.object({
  weekStart: date,
  weekEndExclusive: date,
  timezone: z.string().min(1),
  note: z.string().max(1000),
  selectedSource: z.object({
    kind: z.enum(['journal-day', 'story-event', 'story-phase', 'habit-achievement']),
    id: z.string().min(1)
  }).strict().nullable(),
  revision: z.number().int().positive(),
  createdAt: timestamp,
  updatedAt: timestamp
}).strict();

const journalStatusMetadataSchema = z.object({
  id: z.string(), label: z.string(), source: z.enum(['preset', 'custom']), enabled: z.boolean(),
  options: z.array(z.object({
    id: z.string(), label: z.string(), swatch: z.string(), order: z.number().int()
  }).strict())
}).strict();
const namedMetadataSchema = z.object({
  id: z.string(), label: z.string(), swatch: z.string(), order: z.number().int(), enabled: z.boolean()
}).strict();

const exportSettingsSchema = z.object({
  appearance: z.object({
    theme: z.enum(['system', 'light', 'dark']),
    bodyFont: z.enum(['ibm-plex-sans', 'outfit', 'source-sans-3', 'figtree', 'inter', 'geist']),
    titleFont: z.enum(['ibm-plex-sans', 'outfit', 'source-sans-3', 'figtree', 'inter', 'geist']),
    neutralPalette: z.enum(['neutral', 'slate', 'gray', 'zinc', 'stone']),
    sidebarPinned: z.boolean()
  }).strict(),
  journal: z.object({
    layout: z.enum(['calendar', 'month-flow', 'week-flow']),
    viewMode: z.enum(['recent', 'none']),
    mobileView: z.enum(['list', 'calendar']),
    listSortOrder: z.enum(['asc', 'desc']),
    calendarSortOrder: z.enum(['asc', 'desc']),
    currentMonthSummaryOpen: z.boolean(),
    showMonthFlowWeekSeparator: z.boolean(),
    weekStartsOn: z.union([z.literal(0), z.literal(1)]),
    expandMonthsWithData: z.boolean(),
    showMonths: z.boolean(),
    statusColoringMode: z.enum(['none', 'dots', 'tint', 'both']),
    tintStatusGroupId: nullableString
  }).strict(),
  habits: z.object({
    showHistoryFooter: z.boolean(), sectionCollapse: z.boolean(),
    mobileDivideIntoSections: z.boolean(), showStreakPill: z.boolean(),
    usePartialFill: z.boolean(), homeShowStatusFilters: z.boolean()
  }).strict(),
  story: z.object({
    timezone: nullableString,
    showStats: z.boolean(),
    descriptionDisplayMode: z.enum(['both', 'events', 'phases', 'neither'])
  }).strict(),
  reminders: z.object({
    account: z.object({
      deliveryOptIn: z.boolean(), timezone: z.string().min(1),
      reactivationEnabled: z.boolean(), contextualOfferState: z.enum(['unseen', 'available', 'shown', 'dismissed']),
      createdAt: timestamp, updatedAt: timestamp
    }).strict().nullable(),
    schedules: z.array(z.object({
      id: z.string().min(1),
      kind: z.enum(['checkin', 'weekly_reflection', 'custom', 'habit', 'resurfacing']),
      habitId: nullableString, title: nullableString,
      destination: z.enum(['home', 'journal', 'habits', 'story', 'review']),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      daysOfWeek: z.array(z.number().int().min(0).max(6)),
      timezone: z.string().min(1), enabled: z.boolean(), pausedDueToDowngrade: z.boolean(),
      createdAt: timestamp, updatedAt: timestamp
    }).strict())
  }).strict()
}).strict();

export const accountExportDataSchema = z.object({
  format: z.literal(ACCOUNT_EXPORT_FORMAT),
  schemaVersion: z.literal(ACCOUNT_EXPORT_SCHEMA_VERSION),
  snapshotAt: timestamp,
  profile: z.object({
    displayName: nullableString,
    storyBirthDate: date.nullable(),
    storyLifeExpectancyYears: z.number().int()
  }).strict(),
  privacy: z.object({
    optionalUsageAnalytics: z.object({
      state: z.enum(['unknown', 'allowed', 'denied']),
      revision: z.number().int().nonnegative(),
      decidedAt: timestamp.nullable(),
      source: z.enum(['account', 'anonymous']).nullable()
    }).strict(),
    activationMeasurement: z.object({
      version: z.literal(1), observedFromAt: timestamp, verifiedSignupAt: timestamp.nullable(),
      cohortEligible: z.boolean(), signupEmittedAt: timestamp.nullable(), storyThresholdAt: timestamp.nullable(),
      qualifyingActionAt: timestamp.nullable(), storyViewedAt: timestamp.nullable(), activatedAt: timestamp.nullable(),
      acquisition: z.object({
        source: nullableString, medium: nullableString, campaign: nullableString
      }).strict()
    }).strict().nullable()
  }).strict().optional(),
  settings: exportSettingsSchema,
  metadata: z.object({
    journalStatusGroups: z.array(journalStatusMetadataSchema),
    journalTags: z.array(namedMetadataSchema),
    storyCategories: z.array(namedMetadataSchema)
  }).strict(),
  journalEntries: z.array(exportJournalEntrySchema),
  habits: z.array(exportHabitSchema),
  story: z.object({
    phases: z.array(exportStoryPhaseSchema),
    events: z.array(exportStoryEventSchema),
    plans: z.array(exportStoryPlanSchema)
  }).strict(),
  media: z.array(exportMediaSchema),
  weeklyReflections: z.array(exportWeeklyReflectionSchema)
}).strict();

export type AccountExportData = z.infer<typeof accountExportDataSchema>;

export const accountExportManifestSchema = z.object({
  format: z.literal(ACCOUNT_EXPORT_FORMAT),
  schemaVersion: z.literal(ACCOUNT_EXPORT_SCHEMA_VERSION),
  exportId: z.string().min(1),
  generatedAt: timestamp,
  snapshotAt: timestamp,
  dataFile: z.literal('data.json'),
  journalFile: z.literal('journal.md'),
  mediaDirectory: z.literal('media/'),
  consistency: z.literal('revision-verified-snapshot'),
  scope: z.literal('saved-history'),
  counts: z.record(z.string(), z.number().int().nonnegative()),
  mediaFiles: z.number().int().nonnegative(),
  mediaBytes: z.number().int().nonnegative(),
  notes: z.array(z.string())
}).strict();

export type AccountExportManifest = z.infer<typeof accountExportManifestSchema>;

export const accountExportStatusSchema = z.object({
  id: z.string(),
  state: z.enum(['queued', 'preparing', 'ready', 'failed', 'expired']),
  phase: z.enum(['snapshot', 'archive', 'finalize', 'cleanup']),
  snapshotAt: nullableString,
  readyAt: nullableString,
  expiresAt: nullableString,
  archiveBytes: z.number().int().nonnegative().nullable(),
  progressEntries: z.number().int().nonnegative(),
  progressBytes: z.number().int().nonnegative(),
  totalEntries: z.number().int().nonnegative().nullable(),
  totalBytes: z.number().int().nonnegative().nullable(),
  retryable: z.boolean(),
  errorCode: nullableString,
  downloadPath: nullableString
}).strict();
export type AccountExportStatus = z.infer<typeof accountExportStatusSchema>;

export function safeExportMediaPath(mediaId: string, mimeType: string) {
  const safeId = Array.from(new TextEncoder().encode(mediaId), byte => byte.toString(16).padStart(2, '0')).join('') || 'media';
  const extension = mimeType === 'image/jpeg' ? 'jpg'
    : mimeType === 'image/png' ? 'png'
    : mimeType === 'image/webp' ? 'webp'
      : mimeType === 'image/heic' || mimeType === 'image/heif' ? mimeType.slice(6)
        : mimeType === 'video/mp4' ? 'mp4'
          : mimeType === 'video/webm' ? 'webm'
            : mimeType === 'video/quicktime' ? 'mov' : 'bin';
  return `media/${safeId}.${extension}`;
}

export function parseStoredJson(value: string | null | undefined, field: string): unknown {
  if (value == null || value === '') return null;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`export_invalid_json:${field}`);
  }
}

export function inertMarkdownText(value: string) {
  return value.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function markdownLabel(value: string) {
  return inertMarkdownText(value).replaceAll('\\', '\\\\').replaceAll('[', '\\[').replaceAll(']', '\\]');
}
