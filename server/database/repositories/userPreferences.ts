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
    .get<PreferencesRow | undefined>();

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

export async function upsertUserPreferences(
  userId: string,
  patch: unknown
): Promise<{
  prefs: UserPreferences;
  updatedAt: string;
}> {
  const parsedPatch = userPreferencesPatchSchema.parse(patch ?? {});
  const existing = await fetchUserPreferences(userId);

  const merged = userPreferencesSchema.parse({
    ...existing.prefs,
    ...parsedPatch
  });

  const updatedAt = nowIso();
  const payload = JSON.stringify(merged);

  const db = getDb();
  // D1 can be finicky about UPSERT syntax across versions; do a simple
  // insert-then-update fallback for maximum compatibility.
  try {
    await db
      .insert(userPreferencesTable)
      .values({
        userId,
        prefs: payload,
        updatedAt
      })
      .run();
  } catch (_err) {
    await db
      .update(userPreferencesTable)
      .set({
        prefs: payload,
        updatedAt
      })
      .where(eq(userPreferencesTable.userId, userId))
      .run();
  }

  return {
    prefs: merged,
    updatedAt
  };
}
