import { eq } from 'drizzle-orm';
import { localDateKey } from '~~/lib/domain/reminders';
import { getDb } from '~~/server/db/client';
import { reminderAccountSettings } from '~~/server/db/schema';

// The one owner of "today" on the server. Workers run in UTC, but users' days do not, and clients send their
// device's local date. Pick the function by the question being asked:
// - accountTodayKey: the user's today, for defaults when the client did not send a date. Uses the account time
//   zone (reminder_account_settings: synced from the device unless chosen in Account settings), else UTC.
// - latestTodayKey / earliestTodayKey: the range of dates that are "today" somewhere on Earth (UTC+14 / UTC−12),
//   for validating a date the client sent. A device date is never rejected as future or past for its time zone.

const HOUR_MS = 60 * 60_000;
const dateKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const latestTodayKey = (now = Date.now()) => dateKey(now + 14 * HOUR_MS);
export const earliestTodayKey = (now = Date.now()) => dateKey(now - 12 * HOUR_MS);

export async function accountTimezone(userId: string): Promise<string> {
  const row = await getDb().select({ timezone: reminderAccountSettings.timezone })
    .from(reminderAccountSettings).where(eq(reminderAccountSettings.userId, userId)).get();
  return row?.timezone || 'UTC';
}

export async function accountTodayKey(userId: string, now = new Date()): Promise<string> {
  const timezone = await accountTimezone(userId);
  try {
    return localDateKey(now, timezone);
  } catch {
    // A stored zone the runtime does not know (renamed IANA zone) must not break the request.
    return localDateKey(now, 'UTC');
  }
}
