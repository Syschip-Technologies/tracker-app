import { cleanupAllLifeSetupRecordings } from '~/composables/useLifeSetupRecorder';

const GLOBAL_PRIVATE_KEYS = new Set([
  'tracker.mobile.offline.capture.queue.v1',
  'tracker.native.device.id.fallback.v1',
  'tracker.auth.native.session.v1',
  'tracker.auth.native.pending',
  'tracker.auth.native.callback.seen',
  'tracker.auth.oauth.result',
  'supabaseSession',
  'pendingVerificationEmail',
  'tracker.user.preferences.v2',
  'tracker.story.setup.v1',
  'tracker.story.setup.v1.anon',
  'tracker.milestones.setup.v1',
  'tracker.milestones.setup.v1.anon',
  'tracker.journal.v1',
  'tracker.journal.last.v1',
  'tracker.journal.range.v1',
  'tracker.journal.v2',
  'tracker.journal.last.v2',
  'tracker.journal.range.v2',
  'tracker.journal.v3',
  'tracker.journal.last.v3',
  'tracker.journal.range.v3',
  'tracker.habits',
  'tracker.habits.last',
  'tracker.habits.v2',
  'tracker.habits.last.v2',
  'story.lifeSetup.tempAudio.v1'
]);

const PRIVATE_ACCOUNT_STATE_PREFIXES = [
  'account-data-export-status:',
  'auth:',
  'billing_',
  'habits.',
  'home.',
  'journal:',
  'journal.',
  'mobile.settings.status-',
  'native.pending-reminder-',
  'native.push.',
  'reminder_',
  'reminders_',
  'story.',
  'user.preferences.'
];

const OFFLINE_CAPTURE_STATE_KEY = 'mobile.offlineCapture.queue';

let accountClientEpoch = 0;

export const currentAccountClientEpoch = () => accountClientEpoch;

export const invalidateCurrentAccountClientOperations = () => {
  accountClientEpoch += 1;
};

export function shouldPurgeAccountStorageKey(key: string, userId: string) {
  return key.includes(userId) || GLOBAL_PRIVATE_KEYS.has(key)
    || key.startsWith('sb-') || key.startsWith('supabase.auth');
}

export function shouldPurgeAccountStateKey(key: string) {
  return key === OFFLINE_CAPTURE_STATE_KEY
    || PRIVATE_ACCOUNT_STATE_PREFIXES.some(prefix => key.startsWith(prefix));
}

export function isAuthoritativeMissingAccountError(error: unknown) {
  const code = String((error as any)?.code ?? '').trim().toLowerCase();
  if (code === 'user_not_found') return true;
  const status = Number((error as any)?.status ?? (error as any)?.statusCode ?? 0);
  const message = String((error as any)?.message ?? '').toLowerCase();
  return [401, 403, 404].includes(status)
    && /user/.test(message)
    && /(not found|does not exist)/.test(message);
}

export async function purgeCurrentAccountClientData(userId: string) {
  if (!import.meta.client) return;
  invalidateCurrentAccountClientOperations();
  // Keep the existing queue ref alive but empty so an in-flight capture callback
  // can only persist an empty queue after deletion. Other private Nuxt state is
  // invalidated before any asynchronous cleanup yields.
  useState<unknown[]>(OFFLINE_CAPTURE_STATE_KEY, () => []).value = [];
  clearNuxtState(key => key !== OFFLINE_CAPTURE_STATE_KEY && shouldPurgeAccountStateKey(key));
  try { localStorage.removeItem('tracker.mobile.offline.capture.queue.v1'); } catch { /* unavailable storage */ }
  await cleanupAllLifeSetupRecordings().catch(() => undefined);
  for (const storageName of ['localStorage', 'sessionStorage'] as const) {
    try {
      const storage = window[storageName];
      for (const key of Object.keys(storage)) {
        if (shouldPurgeAccountStorageKey(key, userId)) {
          storage.removeItem(key);
        }
      }
    } catch { /* storage may be disabled */ }
  }
  if (isCapacitorNativeRuntime()) {
    try {
      const { Directory, Filesystem } = await import('@capacitor/filesystem');
      const { nativeSecureRemove } = await import('~/utils/nativeSecureStorage');
      await Promise.allSettled([
        nativeSecureRemove('tracker.native.device.id.v1'),
        nativeSecureRemove('tracker.native.push.token.v1')
      ]);
      // Share files are app-owned temporary copies. User-saved Documents exports
      // are intentionally outside this cleanup boundary.
      await Filesystem.rmdir({ path: 'share', directory: Directory.Cache, recursive: true }).catch(() => undefined);
    } catch { /* native cleanup is best-effort; auth sign-out must still proceed */ }
  }
}
