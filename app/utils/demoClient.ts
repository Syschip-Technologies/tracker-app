export function clearDemoClientCaches() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('tracker.journal.v1');
    localStorage.removeItem('tracker.journal.last.v1');
    localStorage.removeItem('tracker.milestones.v1');
    localStorage.removeItem('tracker.milestones.last.v1');
  } catch {}
  try {
    sessionStorage.removeItem('pendingVerificationEmail');
  } catch {}
}
