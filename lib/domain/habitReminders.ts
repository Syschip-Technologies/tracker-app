import { habitEntryMutationIncludesReport, type Habit, type HabitEntry } from './habits';
import { getHabitPeriodStatus } from './habitProgress';
import { getHomeHabitStatusSummary, isHabitScheduledOnDate } from './homeHabits';
import type { HabitReminderMode } from './reminders';

/** An explicit reminder supports either planned practice or Today's due status. */
export function isHabitReminderActionable(
  habit: Habit, entries: HabitEntry[], date: string,
  mode: HabitReminderMode, options: Parameters<typeof getHabitPeriodStatus>[3] = {}
): boolean {
  if (habit.archivedAt || !isHabitScheduledOnDate(habit, date)) return false;
  const status = getHabitPeriodStatus(habit, entries, date, options);
  if (status.required == null) return false;
  const config = habit.currentConfig;
  const atMost = String(config?.direction ?? '').replace('_', '-') === 'at-most';
  const reportedToday = entries.some(entry => entry.entryDate === date && habitEntryMutationIncludesReport(entry));
  // Limits are logging prompts, never encouragement to approach the cap.
  // A successful limit so far is not a completed current period.
  if (atMost) {
    if (reportedToday) return false;
  } else {
    if (status.satisfied) return false;
    if (config?.trackingMode === 'boolean' && config.boolean?.oncePerDay && reportedToday) return false;
  }
  return mode === 'selected_days' || getHomeHabitStatusSummary(habit, entries, date, options).needsAttention;
}
