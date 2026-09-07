import { z } from 'zod';

export const REMINDER_KINDS = ['checkin', 'weekly_reflection', 'custom', 'habit', 'resurfacing'] as const;
export type ReminderKind = typeof REMINDER_KINDS[number];

export const QUIET_HOURS_START_HOUR = 22; // 10:00 PM
export const QUIET_HOURS_END_HOUR = 8;    // 8:00 AM
export const MAX_DAILY_DELIVERIES_BUDGET = 3;
export const MIN_DELIVERY_SPACING_MS = 60 * 60 * 1000; // 60 minutes

export const reminderScheduleSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  kind: z.enum(REMINDER_KINDS),
  habitId: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  daysOfWeek: z.array(z.number().int().min(0).max(6)),
  timezone: z.string().min(1),
  enabled: z.boolean(),
  pausedDueToDowngrade: z.boolean(),
  nextDueUtc: z.string(),
  lastDeliveredAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type ReminderSchedule = z.infer<typeof reminderScheduleSchema>;

/**
 * Checks if a 24-hour time string ("HH:mm") falls within quiet hours (22:00 to 08:00).
 */
export function isTimeInQuietHours(timeStr: string): boolean {
  const [hourStr] = timeStr.split(':');
  const hour = Number.parseInt(hourStr || '0', 10);
  return hour >= QUIET_HOURS_START_HOUR || hour < QUIET_HOURS_END_HOUR;
}

/**
 * Validates whether a time string is allowed for reminder configuration.
 */
export function validateScheduleTime(timeStr: string): { valid: boolean; error?: string } {
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr)) {
    return { valid: false, error: 'Time must be in HH:mm 24-hour format.' };
  }
  if (isTimeInQuietHours(timeStr)) {
    return {
      valid: false,
      error: 'Quiet hours are 22:00 to 08:00. Please select a time between 08:00 and 21:59.'
    };
  }
  return { valid: true };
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

  // Search up to 14 days in the future for the next occurrence
  for (let dayOffset = 0; dayOffset <= 14; dayOffset++) {
    // Generate candidate date in local target timezone
    const testDate = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);

    // Get the year, month, day in target timezone
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'narrow'
    });

    const parts = formatter.formatToParts(testDate);
    const year = Number(parts.find((p) => p.type === 'year')?.value);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);

    // Approximate UTC candidate by ISO string formatting then shifting
    // Using Intl to find the exact UTC offset for this local date & time
    const localIsoNoTz = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(targetHour).padStart(2, '0')}:${String(targetMinute).padStart(2, '0')}:00`;

    // Determine UTC offset for this instant in the given timezone
    const utcCandidate = resolveLocalTimeToUtc(localIsoNoTz, timezone);
    if (!utcCandidate) continue;

    // Check weekday in target timezone
    const dowStr = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(utcCandidate);
    const dowMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = dowMap[dowStr] ?? 0;

    if (!daysSet.has(dow)) {
      continue;
    }

    // Must be strictly after `now` (with at least 5s margin)
    if (utcCandidate.getTime() > now.getTime() + 5000) {
      return utcCandidate.toISOString();
    }
  }

  // Fallback 24h from now
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Resolves a local ISO datetime string (e.g. "2026-09-08T20:00:00") in a given IANA timezone to its exact UTC Date.
 */
function resolveLocalTimeToUtc(localIso: string, timezone: string): Date | null {
  try {
    // 1. Parse parts
    const [datePart, timePart] = localIso.split('T');
    const [yStr, mStr, dStr] = datePart!.split('-');
    const [hStr, minStr] = timePart!.split(':');
    const y = Number(yStr);
    const m = Number(mStr);
    const d = Number(dStr);
    const h = Number(hStr);
    const min = Number(minStr);

    // Guess as UTC
    const guessUtc = Date.UTC(y, m - 1, d, h, min, 0);
    const guessDate = new Date(guessUtc);

    // See what time it produces in the target timezone
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });

    const parts = formatter.formatToParts(guessDate);
    const tzYear = Number(parts.find((p) => p.type === 'year')?.value);
    const tzMonth = Number(parts.find((p) => p.type === 'month')?.value);
    const tzDay = Number(parts.find((p) => p.type === 'day')?.value);
    let tzHour = Number(parts.find((p) => p.type === 'hour')?.value);
    if (tzHour === 24) tzHour = 0;
    const tzMin = Number(parts.find((p) => p.type === 'minute')?.value);

    // Compute diff in ms
    const tzAsUtc = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMin, 0);
    const diffMs = tzAsUtc - guessUtc;

    // Offset the guess by diff
    return new Date(guessUtc - diffMs);
  } catch {
    return null;
  }
}

/**
 * Evaluates whether a new notification can be delivered according to the account-wide budget.
 */
export function canDeliverNotification(
  lastDeliveredAt: string | null | undefined,
  deliveriesTodayCount: number,
  now = new Date()
): { allowed: boolean; reason?: string } {
  if (deliveriesTodayCount >= MAX_DAILY_DELIVERIES_BUDGET) {
    return {
      allowed: false,
      reason: `Daily delivery budget of ${MAX_DAILY_DELIVERIES_BUDGET} reached.`
    };
  }

  if (lastDeliveredAt) {
    const lastDeliveredTime = new Date(lastDeliveredAt).getTime();
    if (now.getTime() - lastDeliveredTime < MIN_DELIVERY_SPACING_MS) {
      return {
        allowed: false,
        reason: 'Minimum 60-minute spacing between notifications required.'
      };
    }
  }

  return { allowed: true };
}
