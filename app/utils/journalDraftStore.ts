import { changedJournalDayFields, journalDayFields, type JournalDayFieldPatch, type JournalDayFields } from '~~/lib/domain/journal';

/**
 * Invariants (T0058): unsaved journal text survives the app closing.
 * - One record per account and day, holding the draft, the confirmed fields it was edited from (baseline) and the
 *   editor revision it was written at. The key contains the account id, so account deletion on the device removes
 *   it (accountDeletionClient.shouldPurgeAccountStorageKey) and another account never reads it.
 * - A confirmed save removes the record only if it still holds the revision that save sent; newer edits stay.
 * - On restore, a field the server changed since the baseline keeps the server value (owner, 2026-11-16); the draft's
 *   version of that field is returned as dropped so the caller can offer it, never applied silently.
 * - A write that cannot be stored is reported to the caller, never skipped silently.
 */
const PREFIX = 'tracker.journal.unsaved.v1';
/** Far above what the server accepts for one day (64 KB request); a draft this big cannot be saved anyway. */
const MAX_RECORD_CHARS = 1_000_000;

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export type StoredJournalDraft = {
  v: 1;
  userId: string;
  dateKey: string;
  revision: number;
  baseline: JournalDayFields;
  draft: JournalDayFields;
};

export type JournalDraftWriteResult = 'stored' | 'too_large' | 'unavailable';

const keyFor = (userId: string, dateKey: string) => `${PREFIX}.${userId}.${dateKey}`;

function defaultStorage(): DraftStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const isFields = (value: unknown): value is JournalDayFields => {
  if (!value || typeof value !== 'object') return false;
  const fields = value as JournalDayFields;
  return typeof fields.text === 'string' && typeof fields.journalEntry === 'string'
    && Boolean(fields.statusSelections) && typeof fields.statusSelections === 'object' && Array.isArray(fields.tagIds);
};

export function readJournalDraft(userId: string, dateKey: string, storage = defaultStorage()): StoredJournalDraft | null {
  if (!storage) return null;
  try {
    const parsed = JSON.parse(storage.getItem(keyFor(userId, dateKey)) ?? 'null') as StoredJournalDraft | null;
    if (!parsed || parsed.v !== 1 || parsed.userId !== userId || parsed.dateKey !== dateKey
      || !Number.isInteger(parsed.revision) || !isFields(parsed.baseline) || !isFields(parsed.draft)) return null;
    return { ...parsed, baseline: journalDayFields(parsed.baseline), draft: journalDayFields(parsed.draft) };
  } catch {
    return null;
  }
}

/** Stores the draft, or removes the record when the draft has nothing unsaved. */
export function writeJournalDraft(
  input: Omit<StoredJournalDraft, 'v'>,
  storage = defaultStorage()
): JournalDraftWriteResult {
  if (!storage) return 'unavailable';
  const key = keyFor(input.userId, input.dateKey);
  try {
    if (!Object.keys(changedJournalDayFields(input.baseline, input.draft)).length) {
      storage.removeItem(key);
      return 'stored';
    }
    const serialized = JSON.stringify({ v: 1, ...input } satisfies StoredJournalDraft);
    if (serialized.length > MAX_RECORD_CHARS) return 'too_large';
    storage.setItem(key, serialized);
    return 'stored';
  } catch {
    return 'unavailable';
  }
}

/** After a confirmed save of `revision`: drop the record if nothing newer was stored, else move its baseline on. */
export function settleJournalDraft(
  input: { userId: string; dateKey: string; revision: number; confirmed: JournalDayFields },
  storage = defaultStorage()
) {
  const stored = readJournalDraft(input.userId, input.dateKey, storage);
  if (!stored || !storage) return;
  try {
    if (stored.revision <= input.revision) storage.removeItem(keyFor(input.userId, input.dateKey));
    else writeJournalDraft({ ...stored, baseline: input.confirmed }, storage);
  } catch { /* the record stays; a later save or restore settles it */ }
}

export function removeJournalDraft(userId: string, dateKey: string, storage = defaultStorage()) {
  try {
    storage?.removeItem(keyFor(userId, dateKey));
  } catch { /* unavailable storage holds nothing to remove */ }
}

/** Whether this account has any unsaved journal draft on the device (sign-out warns about it). */
export function hasJournalDrafts(userId: string, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    const prefix = `${PREFIX}.${userId}.`;
    for (let index = 0; index < storage.length; index += 1) {
      if (storage.key(index)?.startsWith(prefix)) return true;
    }
  } catch { /* treat unreadable storage as empty */ }
  return false;
}

/**
 * What to do with a stored draft when its day is opened again. `apply` holds the user's edits to put back into the
 * editor; `dropped` holds edits to fields the server changed since the draft's baseline (the server value stays).
 * An edit the server already holds (the save went through but the record was not settled) is neither.
 */
export function restoreJournalDraft(stored: StoredJournalDraft, server: JournalDayFields): {
  apply: JournalDayFieldPatch;
  dropped: JournalDayFieldPatch;
} {
  const edited = changedJournalDayFields(stored.baseline, stored.draft);
  const serverChanged = changedJournalDayFields(stored.baseline, server);
  const differsFromServer = changedJournalDayFields(server, stored.draft);
  const apply: Record<string, unknown> = {};
  const dropped: Record<string, unknown> = {};
  for (const key of Object.keys(edited) as Array<keyof JournalDayFields>) {
    if (!(key in differsFromServer)) continue;
    if (key in serverChanged) dropped[key] = edited[key];
    else apply[key] = edited[key];
  }
  return { apply: apply as JournalDayFieldPatch, dropped: dropped as JournalDayFieldPatch };
}

/**
 * The editor's fields once a restored draft has been checked against the server's current day (review
 * r20261116083331-9dr F1). Per field: an edit made after the restore stands; a restored edit stands unless the server
 * changed that field since the draft's baseline (then the server's value wins and the edit is `dropped`); every
 * other field takes the server's value, never the possibly older cached copy the editor opened with.
 */
export function reconcileRestoredDraft(input: {
  stored: StoredJournalDraft;
  /** What the editor opened with (the device cache), before the draft was put back. */
  loaded: JournalDayFields;
  /** The draft edits put back into the editor. */
  applied: JournalDayFieldPatch;
  /** The editor now. */
  current: JournalDayFields;
  /** The day as the server holds it now. */
  server: JournalDayFields;
}): { fields: JournalDayFields; dropped: JournalDayFieldPatch } {
  const restored = { ...input.loaded, ...input.applied } as JournalDayFields;
  const editedSinceRestore = changedJournalDayFields(restored, input.current);
  const { dropped } = restoreJournalDraft(input.stored, input.server);
  const fields: Record<string, unknown> = {};
  const lost: Record<string, unknown> = {};
  for (const key of ['text', 'journalEntry', 'statusSelections', 'tagIds'] as const) {
    if (key in editedSinceRestore) fields[key] = input.current[key];
    else if (key in input.applied && !(key in dropped)) fields[key] = input.current[key];
    else {
      fields[key] = input.server[key];
      if (key in input.applied && key in dropped) lost[key] = input.applied[key];
    }
  }
  return { fields: journalDayFields(fields as JournalDayFields), dropped: lost as JournalDayFieldPatch };
}
