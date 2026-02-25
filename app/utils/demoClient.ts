export function clearDemoClientCaches() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('tracker.journal.v1');
    localStorage.removeItem('tracker.journal.last.v1');
  } catch { /* ignore */ }
  try {
    sessionStorage.removeItem('pendingVerificationEmail');
  } catch { /* ignore */ }
}
