import { createForegroundPoller } from '~/utils/foregroundPoller';

export function useForegroundPolling(options: {
  isActive: () => boolean;
  poll: () => Promise<string | undefined>;
  initialDelayMs?: number;
  maxDelayMs?: number;
}) {
  let nativeActive = true;
  let disposed = false;
  let nativeListener: { remove: () => Promise<void> } | undefined;
  const poller = createForegroundPoller({
    ...options,
    isAvailable: () => import.meta.client && !disposed && nativeActive
      && document.visibilityState === 'visible' && navigator.onLine
  });
  onMounted(async () => {
    document.addEventListener('visibilitychange', poller.wake);
    window.addEventListener('online', poller.wake);
    window.addEventListener('offline', poller.wake);
    poller.wake();
    if (!isCapacitorNativeRuntime()) return;
    try {
      const { App } = await import('@capacitor/app');
      if (disposed) return;
      const listener = await App.addListener('appStateChange', ({ isActive }) => {
        nativeActive = isActive;
        poller.wake();
      });
      if (disposed) await listener.remove();
      else nativeListener = listener;
    } catch { /* Web visibility still protects polling if the native bridge is unavailable. */ }
  });
  onBeforeUnmount(() => {
    disposed = true;
    poller.stop();
    document.removeEventListener('visibilitychange', poller.wake);
    window.removeEventListener('online', poller.wake);
    window.removeEventListener('offline', poller.wake);
    void nativeListener?.remove().catch(() => undefined);
  });
  return poller;
}
