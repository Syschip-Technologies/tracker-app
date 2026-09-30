type HistoryPeriod = { key: string; isInactive?: boolean };

/** Keep the window steady until selection crosses an edge. Key anchors survive prepends. */
export function habitHistoryWindow<T extends HistoryPeriod>(items: T[], selectedKey?: string, limit = 7, previousEndKey?: string): T[] {
  if (!items.length) return [];
  const selectedIndex = items.findIndex(item => item.key === selectedKey);
  const previousEndIndex = items.findIndex(item => item.key === previousEndKey);
  let end = previousEndIndex < 0 ? items.length : Math.min(items.length, Math.max(limit, previousEndIndex + 1));
  let start = Math.max(0, end - limit);
  if (selectedIndex < 0) {
    end = items.length;
    start = Math.max(0, end - limit);
  } else if (selectedIndex < start) {
    start = selectedIndex;
    end = Math.min(items.length, start + limit);
  } else if (selectedIndex >= end) {
    end = selectedIndex + 1;
    start = Math.max(0, end - limit);
  }
  return items.slice(start, end);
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
