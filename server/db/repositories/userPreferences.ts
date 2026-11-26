import { and, eq } from 'drizzle-orm';
import { assertContentWriteAccess } from '~~/server/utils/entitlements';
import { createError } from 'h3';
import { getDb } from '../client';
import { userPreferences as userPreferencesTable } from '../schema';
import {
  userPreferencesSchema,
  userPreferencesPatchSchema,
  type UserPreferences
} from '~~/lib/domain/userPreferences';

const DEFAULT_PREFERENCES = userPreferencesSchema.parse({});

const nowIso = () => new Date().toISOString();
const PREFERENCE_WRITE_ATTEMPTS = 5;

type PreferencesRow = {
  userId: string;
  prefs: string;
  updatedAt: string;
};

function parseRawPrefsObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function toPersistablePrefsPayload(rawExisting: Record<string, unknown>, knownPrefs: UserPreferences): string {
  const payload: Record<string, unknown> = {
    ...rawExisting,
    ...knownPrefs
  };

  delete payload.tintJournalCards;

  return JSON.stringify(payload);
}

function safeParsePrefs(raw: string | null | undefined): UserPreferences {
  if (!raw) return { ...DEFAULT_PREFERENCES };
  // Drop only the fields that fail validation: one bad stored value must not reset (or, on the next write,
  // overwrite) every other setting.
  const value: Record<string, unknown> = { ...parseRawPrefsObject(raw) };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = userPreferencesSchema.safeParse(value);
    if (result.success) {
      if (attempt) console.warn('[userPreferences] invalid_stored_preferences', { code: 'fields_dropped' });
      return result.data;
    }
    for (const issue of result.error.issues) Reflect.deleteProperty(value, String(issue.path[0]));
  }
  console.warn('[userPreferences] invalid_stored_preferences', { code: 'schema_invalid' });
  return { ...DEFAULT_PREFERENCES };
}

export async function fetchUserPreferences(userId: string): Promise<{
  prefs: UserPreferences;
  updatedAt: string | null;
}> {
  const db = getDb();
  const row = await db
    .select()
    .from(userPreferencesTable)
    .where(eq(userPreferencesTable.userId, userId))
    .get() as PreferencesRow | undefined;

  if (!row) {
    return {
      prefs: { ...DEFAULT_PREFERENCES },
      updatedAt: null
    };
  }

  return {
    prefs: safeParsePrefs(row.prefs),
    updatedAt: row.updatedAt ?? null
  };
}

export async function fetchLegacyReminderPreference(userId: string): Promise<{
  present: boolean;
  enabled: boolean;
  time: string;
  storyTimeZone: string | null;
}> {
  const row = await getDb()
    .select({ prefs: userPreferencesTable.prefs })
    .from(userPreferencesTable)
    .where(eq(userPreferencesTable.userId, userId))
    .get() as Pick<PreferencesRow, 'prefs'> | undefined;
  const raw = parseRawPrefsObject(row?.prefs);
  const parsed = safeParsePrefs(row?.prefs);
  return {
    present: Object.hasOwn(raw, 'dailyReminderEnabled') || Object.hasOwn(raw, 'dailyReminderTime'),
    enabled: parsed.dailyReminderEnabled,
    time: parsed.dailyReminderTime,
    storyTimeZone: parsed.storyTimeZone
  };
}

/** True when `next` is `previous` with nothing added or changed: equal apart from position (`sortOrder`,
 * which removals renumber) and nested lists that only lost entries (a status series losing an option). */
function isRemovalOnly(next: unknown, previous: unknown): boolean {
  if (Array.isArray(next) && Array.isArray(previous)) {
    return next.every(item => previous.some(old => isRemovalOnly(item, old)));
  }
  if (next && previous && typeof next === 'object' && typeof previous === 'object') {
    const nextRecord = next as Record<string, unknown>;
    const previousRecord = previous as Record<string, unknown>;
    const keys = new Set([...Object.keys(nextRecord), ...Object.keys(previousRecord)]);
    keys.delete('sortOrder');
    return [...keys].every(key => isRemovalOnly(nextRecord[key], previousRecord[key]));
  }
  return next === previous;
}

const CONTENT_DEFINITION_KEYS = ['journalTags', 'journalStatusSeries', 'storyCategories'] as const;

function addsOrEditsContentDefinitions(existing: UserPreferences, merged: UserPreferences, patch: Record<string, unknown>) {
  return CONTENT_DEFINITION_KEYS.some((key) => {
    if (!Object.hasOwn(patch, key)) return false;
    const previous = (existing[key] ?? []) as unknown[];
    return ((merged[key] ?? []) as unknown[]).some(item => !previous.some(old => isRemovalOnly(item, old)));
  });
}

/** Preferences as the settings API returns them: the checkout number stays server-side (read by
 * the billing offers endpoint, export and deletion only). */
export function preferencesForClient<T extends { prefs: UserPreferences }>(result: T): T {
  return { ...result, prefs: { ...result.prefs, billingPhone: null } };
}

export function upsertUserPreferences(userId: string, patch: unknown) {
  return writePreferences(userId, patch, false);
}

/** The mobile number web checkout last used (prefilled next time). Only checkout writes it: settings
 * sync ignores the key, so a device pushing an older full state can neither clear nor restore it. */
export function saveBillingPhone(userId: string, phone: string) {
  return writePreferences(userId, { billingPhone: phone }, true);
}

async function writePreferences(
  userId: string,
  patch: unknown,
  fromCheckout: boolean
): Promise<{
  prefs: UserPreferences;
  updatedAt: string | null;
}> {
  const parsedPatch = userPreferencesPatchSchema.parse(patch ?? {});
  if (!fromCheckout) delete parsedPatch.billingPhone;
  const db = getDb();
  const hasPatch = Object.keys(parsedPatch).length > 0;

  // Merge in code and compare-and-swap on the exact stored value: a concurrent write is re-read and re-merged,
  // never overwritten, and the statement binds a fixed handful of values whatever the patch size (D1 allows 100;
  // a per-key json_set chain failed once a sign-in pushed ~48 keys).
  for (let attempt = 0; attempt < PREFERENCE_WRITE_ATTEMPTS; attempt += 1) {
    const row = await db
      .select()
      .from(userPreferencesTable)
      .where(eq(userPreferencesTable.userId, userId))
      .get() as PreferencesRow | undefined;
    const existingPrefs = row ? safeParsePrefs(row.prefs) : { ...DEFAULT_PREFERENCES };
    if (!hasPatch) return { prefs: existingPrefs, updatedAt: row?.updatedAt ?? null };

    const mergedCandidate = userPreferencesSchema.parse({ ...existingPrefs, ...parsedPatch });
    // Life Setup markers, the trial notice and example dismissals are irreversible per account (example keys merge individually).
    const merged = userPreferencesSchema.parse({
      ...mergedCandidate,
      lifeSetupDismissed: existingPrefs.lifeSetupDismissed || mergedCandidate.lifeSetupDismissed,
      lifeSetupFirstRunOffered: existingPrefs.lifeSetupFirstRunOffered || mergedCandidate.lifeSetupFirstRunOffered,
      lifeSetupNextStepShown: existingPrefs.lifeSetupNextStepShown || mergedCandidate.lifeSetupNextStepShown,
      trialNoticeDismissed: existingPrefs.trialNoticeDismissed || mergedCandidate.trialNoticeDismissed,
      billingPhone: fromCheckout ? mergedCandidate.billingPhone : existingPrefs.billingPhone,
      examplesDismissed: Object.fromEntries(
        Object.keys(existingPrefs.examplesDismissed).map((key) => [
          key,
          existingPrefs.examplesDismissed[key as keyof typeof existingPrefs.examplesDismissed]
            || mergedCandidate.examplesDismissed[key as keyof typeof mergedCandidate.examplesDismissed]
        ])
      )
    });
    // T0051 archive: tag, status and Story category definitions are content; adding or editing one needs
    // write access, while removing or reordering (and every other setting) stays available.
    if (addsOrEditsContentDefinitions(existingPrefs, merged, parsedPatch)) await assertContentWriteAccess(userId);
    const updatedAt = nowIso();
    // Only the patched keys change on an existing row; everything else stays exactly as stored.
    const prefs = row
      ? JSON.stringify({
        ...parseRawPrefsObject(row.prefs),
        ...Object.fromEntries(Object.keys(parsedPatch).map(key => [key, merged[key as keyof UserPreferences]]))
      })
      : toPersistablePrefsPayload({}, merged);
    const written = row
      ? await db.update(userPreferencesTable).set({ prefs, updatedAt })
        .where(and(eq(userPreferencesTable.userId, userId), eq(userPreferencesTable.prefs, row.prefs)))
        .returning({ userId: userPreferencesTable.userId })
      : await db.insert(userPreferencesTable).values({ userId, prefs, updatedAt }).onConflictDoNothing()
        .returning({ userId: userPreferencesTable.userId });
    if (written.length) {
      const saved = await fetchUserPreferences(userId);
      return { prefs: saved.prefs, updatedAt: saved.updatedAt ?? updatedAt };
    }
  }
  throw createError({ statusCode: 409, statusMessage: 'Preferences changed at the same time. Try again.' });
}
