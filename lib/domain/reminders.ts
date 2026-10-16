import { z } from 'zod';
import {
  CalendarDate,
  Time,
  fromDate,
  getDayOfWeek,
  toCalendarDateTime,
  toZoned
} from '@internationalized/date';

export const REMINDER_KINDS = ['checkin', 'habit', 'resurfacing'] as const;
export type ReminderKind = typeof REMINDER_KINDS[number];
export const HABIT_REMINDER_MODES = ['selected_days', 'when_due'] as const;
export type HabitReminderMode = typeof HABIT_REMINDER_MODES[number];
export const NOTIFICATION_KINDS = [...REMINDER_KINDS, 'reactivation'] as const;
export type NotificationKind = typeof NOTIFICATION_KINDS[number];
export const REMINDER_DESTINATIONS = ['home', 'journal', 'habits', 'story'] as const;
export type ReminderDestination = typeof REMINDER_DESTINATIONS[number];

export const QUIET_HOURS_START_HOUR = 22; // 10:00 PM
export const QUIET_HOURS_END_HOUR = 8;    // 8:00 AM
export const MIN_DELIVERY_SPACING_MS = 60 * 60 * 1000; // Automatic engagement yields near explicit schedules.
export const MAX_GROUPED_HABIT_REMINDERS = 200;

export const reminderScheduleSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  kind: z.enum(REMINDER_KINDS),
  habitId: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  destination: z.enum(REMINDER_DESTINATIONS),
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  daysOfWeek: z.array(z.number().int().min(0).max(6)),
  habitReminderMode: z.enum(HABIT_REMINDER_MODES).default('selected_days'),
  timezone: z.string().min(1),
  enabled: z.boolean(),
  pausedDueToDowngrade: z.boolean(),
  revision: z.number().int().positive(),
  nextDueUtc: z.string(),
  lastDeliveredAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type ReminderSchedule = z.infer<typeof reminderScheduleSchema>;

/** The due filter never expands the weekdays explicitly selected by the user. */
export function reminderRecurrenceDays(schedule: {
  kind: string; habitReminderMode?: string; daysOfWeek: readonly number[];
}): number[] {
  return [...schedule.daysOfWeek];
}

export const reminderAccountSettingsSchema = z.object({
  deliveryOptIn: z.boolean(),
  timezone: z.string().min(1),
  legacyMigratedAt: z.string().nullable(),
  reactivationEnabled: z.boolean().default(false),
  photoPreviewsEnabled: z.boolean().default(true),
  contextualOfferState: z.enum(['unseen', 'available', 'shown', 'dismissed']).default('unseen'),
  /** 'device' follows the zone the app reports; 'user' was picked in Settings. */
  timezoneSource: z.enum(['device', 'user']).default('device')
});
export type ReminderAccountSettings = z.infer<typeof reminderAccountSettingsSchema>;

export function isAutomaticNotification(kind: string): boolean {
  return kind === 'resurfacing' || kind === 'reactivation';
}

export const reminderOutboxPayloadSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  kind: z.enum(NOTIFICATION_KINDS),
  destination: z.enum(REMINDER_DESTINATIONS),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  sourceKind: z.enum(['journal-day', 'media-day', 'story-event', 'phase-start', 'habit-milestone', 'habit-reminder']).nullable().default(null),
  opaqueRecordId: z.string().min(1).max(200).nullable(),
  occurrenceId: z.string().uuid(),
  scheduleRefs: z.array(z.object({
    id: z.string().min(1),
    revision: z.number().int().positive()
  })).max(MAX_GROUPED_HABIT_REMINDERS),
  memberIdentities: z.array(z.string().min(1).max(220)).max(MAX_GROUPED_HABIT_REMINDERS).default([]),
  resurfacingKey: z.string().min(1).max(500).nullable(),
  sourceIdentity: z.string().min(1).max(300).nullable().default(null),
  categoryRef: z.enum(['reactivation']).nullable().default(null),
  activityGeneration: z.number().int().positive().nullable().default(null),
  reactivationStage: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(5), z.literal(7), z.literal(14), z.literal(30)]).nullable().default(null)
});
export type ReminderOutboxPayload = z.infer<typeof reminderOutboxPayloadSchema>;

export type HabitNotificationPrompt = 'practice' | 'due' | 'progress' | 'report';

/** Habit names are intentional previews; other saved text and progress counts stay private. */
export function reminderNotificationBody(
  payload: Pick<ReminderOutboxPayload, 'kind' | 'sourceKind' | 'destination' | 'reactivationStage'>,
  context: { habitPrompts?: HabitNotificationPrompt[]; habitNames?: string[]; localHour?: number } = {}
): string {
  switch (payload.kind) {
    case 'checkin':
      return context.localHour !== undefined && context.localHour < 17
        ? 'Take a moment for your day. Save a thought or check in on your habits.'
        : 'How was your day? Save a thought or check in on your habits.';
    case 'habit': {
      const prompts = context.habitPrompts ?? [];
      const names = (context.habitNames ?? []).map(name => {
        const normalized = name.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim();
        const characters = Array.from(normalized);
        return characters.length > 60 ? `${characters.slice(0, 59).join('')}…` : normalized;
      }).filter(Boolean);
      if (prompts.length > 1 && names.length) {
        return `Habit reminders: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ', and more' : ''}. Open your habits to log an update.`;
      }
      if (prompts.length !== 1) return 'Time to check in on your habits. Open your reminders to log an update.';
      const habit = names[0] || 'your habit';
      switch (prompts[0]) {
        case 'report': return `Time to log ${habit}. Record how today went.`;
        case 'progress': return `Time for ${habit}. Log your progress when you’re ready.`;
        case 'due': return `${names[0] ? habit : 'Your habit'} is due today. Open it to log an update.`;
        case 'practice': return `Time for ${habit}. Take a small step toward your goal.`;
      }
      return 'Time to check in on your habit. Open it to log an update.';
    }
    case 'resurfacing':
      switch (payload.sourceKind) {
        case 'journal-day': return 'On this day: revisit a day from your journal.';
        case 'media-day': return 'On this day: revisit a moment you captured.';
        case 'story-event': return 'An anniversary from your story. Revisit the moment.';
        case 'phase-start': return 'A chapter of your life began on this day. Look back at its beginning.';
        case 'habit-milestone': return 'A habit achievement worth celebrating. Look back at your progress.';
        default: return 'A memory to revisit. Take a moment to look back.';
      }
    case 'reactivation':
      switch (payload.reactivationStage) {
        case 0: return 'Start your story with a thought or memory.';
        case 1: return 'A small moment today can become a memory tomorrow. Save one.';
        case 3: return 'Pick up where you left off. Save a thought or memory.';
        case 5: return 'What would you like to remember about today? Save a small moment.';
        case 7: return 'Your story is here whenever you’re ready to add to it.';
        case 14: return 'A photo or a few words is enough to capture today.';
        case 30: return 'Start again with one small moment. Your story is still here.';
        default: return 'Make room for a small moment today. Save a thought or memory.';
      }
  }
}

export const reminderNotificationDataSchema = z.object({
  destination: z.enum(REMINDER_DESTINATIONS),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  recordId: z.string().max(200),
  occurrenceId: z.string().uuid(),
  kind: z.enum(NOTIFICATION_KINDS),
  sourceKind: z.enum(['journal-day', 'media-day', 'story-event', 'phase-start', 'habit-milestone', 'habit-reminder']).or(z.literal('')),
  routeVersion: z.coerce.number().int().min(1).max(10).default(1)
});
export type ReminderNotificationData = z.infer<typeof reminderNotificationDataSchema>;

export function reminderDestinationForSource(
  sourceKind: ReminderOutboxPayload['sourceKind'],
  fallback: ReminderDestination
): ReminderDestination {
  if (sourceKind === 'journal-day' || sourceKind === 'media-day') return 'journal';
  if (sourceKind === 'story-event' || sourceKind === 'phase-start') return 'story';
  if (sourceKind === 'habit-milestone' || sourceKind === 'habit-reminder') return 'habits';
  return fallback;
}

/**
 * Checks if a 24-hour time string ("HH:mm") falls within quiet hours (22:00 to 08:00).
 */
export function isTimeInQuietHours(timeStr: string): boolean {
  const [hourStr] = timeStr.split(':');
  const hour = Number.parseInt(hourStr || '0', 10);
  return hour >= QUIET_HOURS_START_HOUR || hour < QUIET_HOURS_END_HOUR;
}

/** Only automatic engagement needs an overnight safeguard; chosen reminders honor their time. */
export function usesReminderQuietHours(kind: string): boolean {
  return isAutomaticNotification(kind);
}

/** Validates schedule input without restricting user-selected times. */
export function validateScheduleTime(timeStr: string, kind: ReminderKind = 'checkin'): { valid: boolean; error?: string } {
  if (!REMINDER_KINDS.includes(kind)) return { valid: false, error: 'Unsupported reminder category.' };
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr)) {
    return { valid: false, error: 'Time must be in HH:mm 24-hour format.' };
  }
  return { valid: true };
}

// Devices name some zones differently (iOS "Asia/Kolkata", Android "Asia/Calcutta"); ICU resolves aliases to
// one ID, so two phones in the same zone never count as a timezone change.
export function sameReminderTimezone(left: string, right: string): boolean {
  if (left === right) return true;
  try {
    const canonical = (timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
    return canonical(left) === canonical(right);
  } catch {
    return false;
  }
}

export function isValidReminderTimezone(timezone: string): boolean {
  try {
    fromDate(new Date(0), timezone);
    return true;
  } catch {
    return false;
  }
}

/**
 * Calculates the next UTC instant when a schedule is due.
 * timeStr: "HH:mm" in schedule's timezone
 * daysOfWeek: array of integers (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
 * timezone: IANA timezone string (e.g. "America/New_York", "UTC")
 */
export function calculateNextDueUtc(
  timeStr: string,
  daysOfWeek: number[],
  timezone: string,
  now = new Date()
): string {
  const [hourStr, minuteStr] = timeStr.split(':');
  const targetHour = Number.parseInt(hourStr!, 10);
  const targetMinute = Number.parseInt(minuteStr!, 10);
  const daysSet = new Set(daysOfWeek.length > 0 ? daysOfWeek : [0, 1, 2, 3, 4, 5, 6]);

  let localDate: CalendarDate;
  try {
    const localNow = fromDate(now, timezone);
    localDate = new CalendarDate(localNow.year, localNow.month, localNow.day);
  } catch {
    throw new RangeError('Invalid IANA timezone');
  }

  for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
    const date = localDate.add({ days: dayOffset });
    if (!daysSet.has(getDayOfWeek(date, 'en-US', 'sun'))) continue;
    const localDateTime = toCalendarDateTime(date, new Time(targetHour, targetMinute));
    // "compatible" advances nonexistent spring-forward times and chooses the first
    // occurrence of repeated fall-back times, so each logical occurrence is unique.
    const candidate = toZoned(localDateTime, timezone, 'compatible').toDate();
    if (candidate.getTime() > now.getTime() + 5000) return candidate.toISOString();
  }

  throw new RangeError('Could not calculate the next reminder occurrence');
}

export function localDateKey(now: Date, timezone: string): string {
  const local = fromDate(now, timezone);
  return `${String(local.year).padStart(4, '0')}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
}

/** Stable identity for one logical occurrence of an ordinary schedule.
 * Schedule revisions and wall-clock instants intentionally do not participate. */
export function reminderOccurrenceKey(
  kind: ReminderKind,
  userId: string,
  occurrenceDate: string,
  scheduleIds: readonly string[]
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDate)) throw new RangeError('Invalid reminder occurrence date');
  const members = [...new Set(scheduleIds)].sort();
  if (!members.length || members.some(id => !id)) throw new RangeError('Reminder occurrence requires schedule identity');
  return `${kind}:${userId}:${occurrenceDate}:${members.join(',')}`;
}
