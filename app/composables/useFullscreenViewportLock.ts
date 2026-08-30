import type { Ref } from 'vue';

const FULLSCREEN_VIEWPORT_LOCK_CLASS = 'app-fullscreen-viewport-lock';

function applyFullscreenViewportLock(locked: boolean) {
  if (!import.meta.client) return;

  document.documentElement.classList.toggle(FULLSCREEN_VIEWPORT_LOCK_CLASS, locked);
  document.body.classList.toggle(FULLSCREEN_VIEWPORT_LOCK_CLASS, locked);
}

export function useFullscreenViewportLock(open: Ref<boolean>) {
  const lockCount = useState('app.fullscreenViewportLockCount', () => 0);
  let acquired = false;

  const acquire = () => {
    if (acquired) return;
    acquired = true;
    lockCount.value += 1;
    applyFullscreenViewportLock(lockCount.value > 0);
  };

  const release = () => {
    if (!acquired) return;
    acquired = false;
    lockCount.value = Math.max(0, lockCount.value - 1);
    applyFullscreenViewportLock(lockCount.value > 0);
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
