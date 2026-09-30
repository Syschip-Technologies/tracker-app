type HistoryPeriod = { key: string; isInactive?: boolean };

/** Keep a bounded footer window containing the selected period, oldest first. */
export function habitHistoryWindow<T extends HistoryPeriod>(items: T[], selectedKey?: string, limit = 7): T[] {
  const selectedIndex = items.findIndex(item => item.key === selectedKey);
  const end = selectedIndex < 0 ? items.length : Math.min(items.length, Math.max(limit, selectedIndex + 1));
  return items.slice(Math.max(0, end - limit), end);
}

export function adjacentHabitHistoryKey(items: HistoryPeriod[], selectedKey: string | null, direction: -1 | 1): string | null {
  const index = items.findIndex(item => item.key === selectedKey);
  if (index < 0) return null;
  for (let next = index + direction; next >= 0 && next < items.length; next += direction) {
    const item = items[next];
    if (item && !item.isInactive) return item.key;
  }
  return null;
}
