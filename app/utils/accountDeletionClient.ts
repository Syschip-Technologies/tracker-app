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
  'tracker.habits',
  'tracker.habits.last',
  'story.lifeSetup.tempAudio.v1'
]);

let accountClientEpoch = 0;

export const currentAccountClientEpoch = () => accountClientEpoch;

export const invalidateCurrentAccountClientOperations = () => {
  accountClientEpoch += 1;
};

export function shouldPurgeAccountStorageKey(key: string, userId: string) {
  return key.includes(userId) || GLOBAL_PRIVATE_KEYS.has(key)
    || key.startsWith('sb-') || key.startsWith('supabase.auth');
}

export async function purgeCurrentAccountClientData(userId: string) {
  if (!import.meta.client) return;
  invalidateCurrentAccountClientOperations();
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
