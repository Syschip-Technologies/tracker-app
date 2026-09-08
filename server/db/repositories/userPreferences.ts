import { eq } from 'drizzle-orm';
import { getDb } from '../client';
import { userPreferences as userPreferencesTable } from '../schema';
import {
  userPreferencesSchema,
  userPreferencesPatchSchema,
  type UserPreferences
} from '~~/lib/domain/userPreferences';

const DEFAULT_PREFERENCES = userPreferencesSchema.parse({});

const nowIso = () => new Date().toISOString();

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
  try {
    const parsed = JSON.parse(raw);
    return userPreferencesSchema.parse(parsed);
  } catch (error) {
    console.warn('[userPreferences] Failed to parse stored preferences, returning defaults', error);
    return { ...DEFAULT_PREFERENCES };
  }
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

export async function upsertUserPreferences(
  userId: string,
  patch: unknown
): Promise<{
  prefs: UserPreferences;
  updatedAt: string;
}> {
  const parsedPatch = userPreferencesPatchSchema.parse(patch ?? {});
  const db = getDb();
  const row = await db
    .select()
    .from(userPreferencesTable)
    .where(eq(userPreferencesTable.userId, userId))
    .get() as PreferencesRow | undefined;

  const rawExisting = parseRawPrefsObject(row?.prefs);
  const existingPrefs = row
    ? safeParsePrefs(row.prefs)
    : { ...DEFAULT_PREFERENCES };

  const mergedCandidate = userPreferencesSchema.parse({
    ...existingPrefs,
    ...parsedPatch
  });
  const merged = userPreferencesSchema.parse({
    ...mergedCandidate,
    lifeSetupDismissed: existingPrefs.lifeSetupDismissed || mergedCandidate.lifeSetupDismissed,
    examplesDismissed: Object.fromEntries(
      Object.keys(existingPrefs.examplesDismissed).map((key) => [
        key,
        existingPrefs.examplesDismissed[key as keyof typeof existingPrefs.examplesDismissed]
          || mergedCandidate.examplesDismissed[key as keyof typeof mergedCandidate.examplesDismissed]
      ])
    )
  });

  const updatedAt = nowIso();
  const payload = toPersistablePrefsPayload(rawExisting, merged);

  await db
    .insert(userPreferencesTable)
    .values({
      userId,
      prefs: payload,
      updatedAt
    })
    .onConflictDoUpdate({
      target: userPreferencesTable.userId,
      set: {
        prefs: payload,
        updatedAt
      }
    })
    .run();

  return {
    prefs: merged,
    updatedAt
  };
}
