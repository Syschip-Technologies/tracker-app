import { cleanupAllLifeSetupRecordings } from '~/composables/useLifeSetupRecorder';
import { userPreferencesSchema } from '~~/lib/domain/userPreferences';

const GLOBAL_PRIVATE_KEYS = new Set([
  'tracker.mobile.offline.capture.queue.v1',
  'tracker.native.device.id.fallback.v1',
  'tracker.auth.native.session.v1',
  'tracker.auth.native.pending',
  'tracker.auth.native.callback.seen',
  'tracker.auth.oauth.result',
  'tracker.auth.apple.sub',
  'tracker.auth.apple.captured',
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
  'media-access',
  'mobile.settings.status-',
  'native.pending-reminder-',
  'native.push.',
  'reminder_',
  'reminders_',
  'settings.status-',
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

const EMPTY_ARRAY_STATE_KEYS = new Set([
  'billing_offers', 'habits.api.items', 'journal.scope.availableYears', 'journal:cachedRanges',
  'mobile.offlineCapture.queue', 'mobile.settings.status-deleted-options',
  'reminder_schedules', 'story.events', 'story.phases'
]);
const EMPTY_OBJECT_STATE_KEYS = new Set([
  'habits.entries.map', 'habits.entries.lastFetchedByHabit',
  'habits.entries.lastLocalMutationByHabit', 'habits.entries.loadedRanges',
  'habits.entries.fullyLoaded', 'journal.mobile-month-summaries.state',
  'user.preferences.pendingPatch', 'user.preferences.unsyncedPatch'
]);
const FALSE_STATE_KEYS = new Set([
  'billing_acquisition_offer_open', 'billing_catalog_loading', 'billing_contextual_paywall_open', 'billing_loading',
  'billing_pending_purchase', 'billing_purchasing', 'billing_restoring',
  'habits.addHabit.hasEntries', 'habits.addHabit.open', 'habits.manager.open',
  'habits.addHabit.suspended', 'habits.addHabit.resuming',
  'habits.api.hasLoaded', 'habits.api.loading', 'home.loading', 'home.ready',
  'journal.scope.contentLoading',
  'journal.mobile-month-summaries.ready', 'journal:loading', 'journal:ready',
  'mobile.settings.status-saving', 'native.push.registering', 'story.loading',
  'story.ready', 'reminders_loading', 'user.preferences.applying',
  'user.preferences.dirty', 'user.preferences.pendingDurable', 'user.preferences.fetching', 'user.preferences.hydrated',
  'user.preferences.pendingServerPush', 'user.preferences.saving'
]);
const ZERO_STATE_KEYS = new Set([
  'habits.addHabit.requestRevision', 'habits.mobile.detail.closeRevision',
  'habits.api.lastLocalMutationAt', 'habits.api.mutationsInFlight', 'user.preferences.ownerGeneration',
  'habits.entries.pending', 'user.preferences.writeSeq'
]);
const EMPTY_STRING_STATE_KEYS = new Set([
  'auth:draft-email', 'journal.editDayInput', 'journal.mobile-browse.user',
  'journal.mobile-month-summaries.user'
]);

function resetPrivateState(key: string): unknown {
  if (key === 'journal:data') return { version: 1, days: [], habits: [] };
  if (key === 'journal:meta') return { earliestDate: null, yearsWithEntries: [] };
  if (key === 'journal.mobile-browse.state') {
    const now = new Date();
    return { listYear: now.getFullYear(), listMonth: now.getMonth() + 1, calendarYear: now.getFullYear() };
  }
  if (key === 'user.preferences.state') return userPreferencesSchema.parse({});
  if (key === 'habits.addHabit.mode') return 'create';
  if (key === 'story.sectionMode') return 'calendar';
  if (key === 'story.rightPanelWidthPx') return 260;
  if (key === 'story.rightPanelOpen') return true;
  if (key.startsWith('habits.section.') && key.endsWith('.expanded')) return true;
  if (key.startsWith('habits.chart.') || key === 'journal.media.byDay') return {};
  if (EMPTY_ARRAY_STATE_KEYS.has(key)) return [];
  if (EMPTY_OBJECT_STATE_KEYS.has(key)) return {};
  if (FALSE_STATE_KEYS.has(key)) return false;
  if (ZERO_STATE_KEYS.has(key)) return 0;
  if (EMPTY_STRING_STATE_KEYS.has(key)) return '';
  // Remaining classified state owners are nullable status, owner, error,
  // timestamp, draft, payload, or result refs whose declared empty value is null.
  return null;
}

export function redactPrivateNuxtState(state: Record<string, unknown>) {
  for (const storedKey of Object.keys(state)) {
    const key = storedKey.startsWith(NUXT_STATE_PREFIX) ? storedKey.slice(NUXT_STATE_PREFIX.length) : storedKey;
    if (shouldPurgeAccountStateKey(key)) state[storedKey] = resetPrivateState(key);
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
  cleanupNative?: (userId: string, isAccountCurrent?: () => boolean) => Promise<void>;
};

function browserStorage(name: 'localStorage' | 'sessionStorage') {
  try { return window[name]; } catch { return null; }
}

async function cleanupNativeAccountFiles(userId: string, isAccountCurrent?: () => boolean) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId) || isAccountCurrent?.() === false) return;
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  if (isAccountCurrent?.() === false) return;
  // New share files are owner-scoped. Install-level device/push identifiers are
  // intentionally retained: server registration is deleted, and removing a
  // global token after an account switch could erase the successor's state.
  await Filesystem.rmdir({ path: `share/${userId}`, directory: Directory.Cache, recursive: true }).catch(() => undefined);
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

  await (options.cleanupRecordings
    ?? (() => cleanupAllLifeSetupRecordings(userId, {
      ownerUserId: () => options.isAccountCurrent?.() === false ? null : userId
    })))().catch(() => undefined);
  if (options.isAccountCurrent?.() === false) return false;
  const native = options.native ?? isCapacitorNativeRuntime();
  if (native) {
    await (options.cleanupNative ?? cleanupNativeAccountFiles)(userId, options.isAccountCurrent).catch(() => undefined);
    if (options.isAccountCurrent?.() === false) return false;
  }
  return true;
}
