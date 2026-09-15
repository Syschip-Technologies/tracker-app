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
