export function detectBrowserTimeZone(): string | null {
  if (!import.meta.client) return null;
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone?.trim();
    if (!timeZone || timeZone.length > 64) return null;
    new Intl.DateTimeFormat('en', { timeZone }).format(new Date(0));
    return timeZone;
  } catch {
    return null;
  }
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const timeZone = value.trim();
  if (!timeZone || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

const COMMON_TIME_ZONES = [
  'UTC',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland'
] as const;

export type TimeZoneOption = { label: string; value: string };

export function buildTimeZoneOptions(...preferred: Array<string | null | undefined>): TimeZoneOption[] {
  let supported: string[] = [];
  try {
    const supportedValuesOf = (Intl as unknown as {
      supportedValuesOf?: (key: 'timeZone') => string[];
    }).supportedValuesOf;
    supported = typeof supportedValuesOf === 'function'
      ? supportedValuesOf('timeZone')
      : [];
  } catch {
    supported = [];
  }

  return [...new Set([...preferred, ...COMMON_TIME_ZONES, ...supported]
    .filter(isValidTimeZone)
    .map(timeZone => timeZone.trim()))]
    .sort((left, right) => left.localeCompare(right))
    .map(value => ({ label: value.replaceAll('_', ' '), value }));
}
