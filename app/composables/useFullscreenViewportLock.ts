import type { Ref } from 'vue';

const FULLSCREEN_VIEWPORT_LOCK_CLASS = 'app-fullscreen-viewport-lock';

type ViewportLockSnapshot = {
  x: number;
  y: number;
  location: string;
};

function applyFullscreenViewportLock(locked: boolean) {
  if (!import.meta.client) return;

  document.documentElement.classList.toggle(FULLSCREEN_VIEWPORT_LOCK_CLASS, locked);
  document.body.classList.toggle(FULLSCREEN_VIEWPORT_LOCK_CLASS, locked);
}

export function useFullscreenViewportLock(open: Ref<boolean>) {
  const lockCount = useState('app.fullscreenViewportLockCount', () => 0);
  const lockSnapshot = useState<ViewportLockSnapshot | null>('app.fullscreenViewportLockSnapshot', () => null);
  let acquired = false;

  const acquire = () => {
    if (!import.meta.client) return;
    if (acquired) return;
    acquired = true;

    if (lockCount.value === 0) {
      lockSnapshot.value = {
        x: window.scrollX,
        y: window.scrollY,
        location: window.location.href
      };
      document.documentElement.style.setProperty('--app-viewport-lock-top', `${-lockSnapshot.value.y}px`);
    }

    lockCount.value += 1;
    applyFullscreenViewportLock(lockCount.value > 0);
  };

  const release = () => {
    if (!import.meta.client) return;
    if (!acquired) return;
    acquired = false;
    lockCount.value = Math.max(0, lockCount.value - 1);
    if (lockCount.value > 0) return;

    const snapshot = lockSnapshot.value;
    applyFullscreenViewportLock(false);
    document.documentElement.style.removeProperty('--app-viewport-lock-top');
    lockSnapshot.value = null;
    if (snapshot?.location === window.location.href) {
      window.scrollTo(snapshot.x, snapshot.y);
    }
  };

  watch(
    open,
    (isOpen) => {
      if (isOpen) {
        acquire();
      } else {
        release();
      }
    },
    { immediate: true, flush: 'sync' }
  );

  onBeforeUnmount(release);
}
