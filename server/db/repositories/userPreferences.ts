import { eq, sql } from 'drizzle-orm';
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
  updatedAt: string | null;
}> {
  const parsedPatch = userPreferencesPatchSchema.parse(patch ?? {});
  const db = getDb();
  const patchEntries = Object.entries(parsedPatch) as Array<[keyof UserPreferences, UserPreferences[keyof UserPreferences]]>;
  const row = await db
    .select()
    .from(userPreferencesTable)
    .where(eq(userPreferencesTable.userId, userId))
    .get() as PreferencesRow | undefined;

  const rawExisting = parseRawPrefsObject(row?.prefs);
  const existingPrefs = row
    ? safeParsePrefs(row.prefs)
    : { ...DEFAULT_PREFERENCES };

  if (!patchEntries.length) {
    return { prefs: existingPrefs, updatedAt: row?.updatedAt ?? null };
  }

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

  // Apply only explicitly supplied top-level fields to the current row. This
  // makes independent settings writes commute instead of replacing a newer row
  // with the stale snapshot read above.
  let persistedPayload = sql`${userPreferencesTable.prefs}`;
  for (const [key, value] of patchEntries) {
    if (key === 'examplesDismissed') continue;
    persistedPayload = sql`json_set(${persistedPayload}, ${`$.${key}`}, json(${JSON.stringify(value)}))`;
  }

  // Example dismissals are irreversible per account and merge per child key.
  if (parsedPatch.examplesDismissed) {
    for (const key of ['journal', 'story', 'habits', 'resurfacing'] as const) {
      const path = `$.examplesDismissed.${key}`;
      persistedPayload = sql`json_set(${persistedPayload}, ${path}, json(CASE
        WHEN json_extract(${userPreferencesTable.prefs}, ${path}) = 1
          OR ${parsedPatch.examplesDismissed[key] ? 1 : 0} = 1
        THEN 'true' ELSE 'false' END))`;
    }
  }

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
        ...(patchEntries.length ? { prefs: persistedPayload } : {}),
        updatedAt
      }
    })
    .run();

  const saved = await fetchUserPreferences(userId);
  return { prefs: saved.prefs, updatedAt: saved.updatedAt ?? updatedAt };
}
