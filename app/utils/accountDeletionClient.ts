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
  'tracker.habits.last.v2'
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
const NUXT_STATE_PREFIX = '$s';

let accountClientEpoch = 0;

export const currentAccountClientEpoch = () => accountClientEpoch;

export const invalidateCurrentAccountClientOperations = () => {
  accountClientEpoch += 1;
};

export class AccountClientOperationInvalidatedError extends Error {
  constructor() {
    super('Account request was invalidated');
    this.name = 'AccountClientOperationInvalidatedError';
  }
}

export function accountClientOperationIsCurrent(input: {
  expectedEpoch: number;
  expectedUserId: string | null;
  currentUserId: string | null;
}) {
  return input.expectedEpoch === accountClientEpoch && input.expectedUserId === input.currentUserId;
}

export function shouldPurgeAccountStorageKey(key: string, userId: string) {
  return key.includes(userId) || GLOBAL_PRIVATE_KEYS.has(key)
    || key.startsWith('sb-') || key.startsWith('supabase.auth');
}

export function shouldPurgeAccountStateKey(key: string) {
  return key === OFFLINE_CAPTURE_STATE_KEY || key.startsWith(`${OFFLINE_CAPTURE_STATE_KEY}.`)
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

function redactedPrivateState(key: string, value: unknown): unknown {
  if (key === 'journal:data') return { version: 1, days: [], habits: [] };
  if (key === 'journal:meta') return { earliestDate: null, yearsWithEntries: [] };
  if (key.startsWith('account-data-export-status:') || key === 'billing_status' || key === 'home.payload') return null;
  if (key === 'journal.mobile-month-summaries.state'
    || key.endsWith('.map') || key.includes('.chart.') || key.endsWith('ByHabit')
    || key.endsWith('.loadedRanges') || key.endsWith('.fullyLoaded')) return {};
  if (Array.isArray(value)) return [];
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return '';
  if (typeof value === 'number') return 0;
  if (typeof value === 'boolean') return false;
  if (typeof value !== 'object') return null;
  return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, redactedPrivateState(key, child)]));
}

export function redactPrivateNuxtState(state: Record<string, unknown>) {
  for (const storedKey of Object.keys(state)) {
    const key = storedKey.startsWith(NUXT_STATE_PREFIX) ? storedKey.slice(NUXT_STATE_PREFIX.length) : storedKey;
    if (shouldPurgeAccountStateKey(key)) state[storedKey] = redactedPrivateState(key, state[storedKey]);
  }
}

type AccountClientCleanupOptions = {
  nuxtState?: Record<string, unknown>;
  isAccountCurrent?: () => boolean;
  client?: boolean;
  native?: boolean;
  localStorage?: Storage | null;
  sessionStorage?: Storage | null;
  cleanupRecordings?: () => Promise<void>;
  cleanupNative?: () => Promise<void>;
};

function browserStorage(name: 'localStorage' | 'sessionStorage') {
  try { return window[name]; } catch { return null; }
}

async function cleanupNativeAccountFiles() {
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  const { nativeSecureRemove } = await import('~/utils/nativeSecureStorage');
  await Promise.allSettled([
    nativeSecureRemove('tracker.native.device.id.v1'),
    nativeSecureRemove('tracker.native.push.token.v1')
  ]);
  // Share files are app-owned temporary copies. User-saved Documents exports
  // are intentionally outside this cleanup boundary.
  await Filesystem.rmdir({ path: 'share', directory: Directory.Cache, recursive: true }).catch(() => undefined);
}

export async function purgeCurrentAccountClientData(userId: string, options: AccountClientCleanupOptions = {}) {
  const client = options.client ?? import.meta.client;
  if (!client || options.isAccountCurrent?.() === false) return false;
  invalidateCurrentAccountClientOperations();
  if (options.nuxtState) redactPrivateNuxtState(options.nuxtState);

  // Storage removal is synchronous and happens before another login can run.
  // The recording registry is deliberately excluded above: its cleanup owner
  // retains failed paths so startup can retry them safely.
  for (const storage of [
    options.localStorage === undefined ? browserStorage('localStorage') : options.localStorage,
    options.sessionStorage === undefined ? browserStorage('sessionStorage') : options.sessionStorage
  ]) {
    if (!storage) continue;
    for (const key of Object.keys(storage)) {
      if (shouldPurgeAccountStorageKey(key, userId)) storage.removeItem(key);
    }
  }

  await (options.cleanupRecordings ?? cleanupAllLifeSetupRecordings)().catch(() => undefined);
  if (options.isAccountCurrent?.() === false) return false;
  const native = options.native ?? isCapacitorNativeRuntime();
  if (native) {
    await (options.cleanupNative ?? cleanupNativeAccountFiles)().catch(() => undefined);
    if (options.isAccountCurrent?.() === false) return false;
  }
  return true;
}
