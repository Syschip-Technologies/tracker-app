export function clearDemoClientCaches() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('tracker.diary.v1');
    localStorage.removeItem('tracker.diary.last.v1');
  } catch {}
  try {
    sessionStorage.removeItem('pendingVerificationEmail');
  } catch {}
}
