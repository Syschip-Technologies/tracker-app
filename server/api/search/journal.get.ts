import { disableCache, requireUserId } from '~~/server/utils/auth';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { getDb } from '~~/server/db/client';
import { unwrapRows } from '~~/server/db/utils';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { sql } from 'drizzle-orm';
import {
  JOURNAL_SEARCH_MIN_CHARS,
  JOURNAL_SEARCH_DEFAULT_LIMIT,
  JOURNAL_SEARCH_MAX_LIMIT,
  JOURNAL_SEARCH_SNIPPET_START
} from '~~/lib/constants/search';

const sanitizeToken = (token: string) => token
  .toLowerCase()
  .replace(/[^a-z0-9]/gi, '')
  .slice(0, 40);

const normalizeLabel = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Every token is a prefix match over the shared FTS index, so short tokens and long
// token lists are bounded to keep one query from scanning most of the corpus.
const FTS_MIN_TOKEN_CHARS = 2;
const FTS_MAX_TOKENS = 8;

function buildFtsQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map(sanitizeToken)
    .filter((token) => token.length >= FTS_MIN_TOKEN_CHARS)
    .slice(0, FTS_MAX_TOKENS);

  if (!tokens.length) return null;
  return tokens.map((token) => `${token}*`).join(' AND ');
}

const toQueryTokens = (raw: string) =>
  raw
    .trim()
    .split(/\s+/)
    .map(sanitizeToken)
    .filter(Boolean);

type SearchRow = {
  date: string;
  summarySnippet: string | null;
  journalSnippet: string | null;
  score: number;
  summary: string;
  journalEntry: string | null;
  tagIdsJson: string | null;
  mediaCount: number;
};

type SearchResultTag = {
  id: string;
  label: string;
};

const readField = (source: Record<string, unknown>, keys: Array<string | number>) => {
  for (const key of keys) {
    const value = source[String(key)];
    if (value !== undefined) return value;
  }
  return undefined;
};

const toStringValue = (value: unknown): string => (typeof value === 'string' ? value : '');

const toNullableString = (value: unknown): string | null => {
  if (value == null) return null;
  return typeof value === 'string' ? value : String(value);
};

const toNumberValue = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeSearchRow = (row: unknown): SearchRow | null => {
  if (Array.isArray(row)) {
    const date = toStringValue(row[0]);
    if (!date) return null;
    return {
      date,
      summarySnippet: toNullableString(row[1]),
      journalSnippet: toNullableString(row[2]),
      score: toNumberValue(row[3]),
      summary: toStringValue(row[4]),
      journalEntry: toNullableString(row[5]),
      tagIdsJson: toNullableString(row[6]),
      mediaCount: toNumberValue(row[7])
    };
  }

  if (!row || typeof row !== 'object') return null;
  const source = row as Record<string, unknown>;
  const date = toStringValue(readField(source, ['date', 0]));
  if (!date) return null;
  return {
    date,
    summarySnippet: toNullableString(readField(source, ['summary_snippet', 'summarySnippet', 1])),
    journalSnippet: toNullableString(readField(source, ['journal_snippet', 'journalSnippet', 2])),
    score: toNumberValue(readField(source, ['score', 3])),
    summary: toStringValue(readField(source, ['summary', 4])),
    journalEntry: toNullableString(readField(source, ['journal_entry', 'journalEntry', 5])),
    tagIdsJson: toNullableString(readField(source, ['tag_ids_json', 'tagIdsJson', 6])),
    mediaCount: toNumberValue(readField(source, ['media_count', 'mediaCount', 7]))
  };
};

const parseTagIds = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  } catch {
    return [];
  }
};

const hasLongJournalEntry = (value: string | null): boolean => (
  Boolean(value?.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim())
);

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const db = getDb();

  const queryParams = getQuery(event);
  const rawQuery = (Array.isArray(queryParams.q) ? queryParams.q[0] : queryParams.q) ?? '';
  const trimmed = rawQuery.trim();

  if (trimmed.length < JOURNAL_SEARCH_MIN_CHARS) {
    return { query: trimmed, results: [] };
  }
  await enforceBurstRateLimit(event, 'search', userId);

  const ftsQuery = buildFtsQuery(trimmed);
  const queryTokens = toQueryTokens(trimmed);

  const limitParam = Array.isArray(queryParams.limit) ? queryParams.limit[0] : queryParams.limit;
  const parsedLimit = Number(limitParam ?? JOURNAL_SEARCH_DEFAULT_LIMIT);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(1, Math.trunc(parsedLimit)), JOURNAL_SEARCH_MAX_LIMIT)
    : JOURNAL_SEARCH_DEFAULT_LIMIT;

  const { prefs } = await fetchUserPreferences(userId);
  const allTags = (prefs.journalTags ?? [])
    .map((tag): SearchResultTag | null => {
      const id = typeof tag.id === 'string' ? tag.id.trim() : '';
      const label = typeof tag.label === 'string' ? tag.label.trim() : '';
      if (!id || !label) return null;
      return { id, label };
    })
    .filter((tag): tag is SearchResultTag => Boolean(tag));

  const matchedTagIds = allTags
    .filter((tag) => {
      if (!queryTokens.length) return false;
      const normalized = normalizeLabel(tag.label);
      if (!normalized) return false;
      return queryTokens.some((token) => normalized.includes(token));
    })
    .map((tag) => tag.id);

  if (!ftsQuery && matchedTagIds.length === 0) {
    return { query: trimmed, results: [] };
  }

  let textResult: unknown = [];
  let tagResult: unknown = [];
  try {
    [textResult, tagResult] = await Promise.all([
      ftsQuery
        ? db.run(sql`
            SELECT
              d.date AS date,
              snippet(days_fts, 0, '[[__H__]]', '[[/__H__]]', '…', 24) AS summary_snippet,
              snippet(days_fts, 1, '[[__H__]]', '[[/__H__]]', '…', 24) AS journal_snippet,
              bm25(days_fts) AS score,
              d.summary AS summary,
              -- A bounded prefix serves the 160-char fallback and the has-entry check.
              substr(d.journal_entry, 1, 2000) AS journal_entry,
              d.tag_ids_json AS tag_ids_json,
              (
                SELECT COUNT(*)
                FROM day_media dm
                WHERE dm.user_id = d.user_id
                  AND dm.day_date = d.date
              ) AS media_count
            FROM days_fts
            JOIN days d ON d.rowid = days_fts.rowid
            WHERE d.user_id = ${userId}
              AND days_fts MATCH ${ftsQuery}
            ORDER BY d.date DESC
            LIMIT ${limit}
          `)
        : Promise.resolve([]),
      matchedTagIds.length > 0
        ? db.run(sql`
            SELECT
              d.date AS date,
              NULL AS summary_snippet,
              NULL AS journal_snippet,
              0 AS score,
              d.summary AS summary,
              -- A bounded prefix serves the 160-char fallback and the has-entry check.
              substr(d.journal_entry, 1, 2000) AS journal_entry,
              d.tag_ids_json AS tag_ids_json,
              (
                SELECT COUNT(*)
                FROM day_media dm
                WHERE dm.user_id = d.user_id
                  AND dm.day_date = d.date
              ) AS media_count
            FROM days d
            WHERE d.user_id = ${userId}
              AND EXISTS (
                SELECT 1
                FROM json_each(COALESCE(d.tag_ids_json, '[]')) jt
                WHERE jt.value IN (${sql.join(matchedTagIds.map((id) => sql`${id}`), sql`,`)})
              )
            ORDER BY d.date DESC
            LIMIT ${limit}
          `)
        : Promise.resolve([])
    ]);
  } catch {
    console.error('[search/journal] query_failed', { code: 'query_failed' });
    throw createError({ statusCode: 500, statusMessage: 'Search temporarily unavailable. Please try again.' });
  }

  const mergedByDate = new Map<string, SearchRow>();
  for (const row of unwrapRows<unknown>(textResult)) {
    const normalized = normalizeSearchRow(row);
    if (!normalized) continue;
    mergedByDate.set(normalized.date, normalized);
  }

  for (const row of unwrapRows<unknown>(tagResult)) {
    const normalized = normalizeSearchRow(row);
    if (!normalized) continue;
    const existing = mergedByDate.get(normalized.date);
    if (!existing) {
      mergedByDate.set(normalized.date, normalized);
      continue;
    }

    mergedByDate.set(normalized.date, {
      ...existing,
      summarySnippet: existing.summarySnippet ?? normalized.summarySnippet,
      journalSnippet: existing.journalSnippet ?? normalized.journalSnippet,
      summary: existing.summary || normalized.summary,
      journalEntry: existing.journalEntry ?? normalized.journalEntry,
      tagIdsJson: existing.tagIdsJson ?? normalized.tagIdsJson,
      mediaCount: Math.max(existing.mediaCount, normalized.mediaCount)
    });
  }

  const tagsById = new Map(allTags.map((tag) => [tag.id, tag.label]));
  const matchedTagIdSet = new Set(matchedTagIds);

  const rows = Array.from(mergedByDate.values())
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, limit);

  const payload = rows.map((row) => {
    const tagIds = parseTagIds(row.tagIdsJson);
    const tags = tagIds.map((id) => ({
      id,
      label: tagsById.get(id) ?? id
    }));
    const matchedIds = tagIds.filter((id) => matchedTagIdSet.has(id));
    const summaryMatched = row.summarySnippet?.includes(JOURNAL_SEARCH_SNIPPET_START) === true;
    const journalMatched = row.journalSnippet?.includes(JOURNAL_SEARCH_SNIPPET_START) === true;
    const matchKind = summaryMatched ? 'summary' : journalMatched ? 'journal' : 'tag';
    const fallback = row.summary.trim()
      ? row.summary.slice(0, 160)
      : row.journalEntry?.slice(0, 160) ?? '';
    const snippet = summaryMatched
      ? row.summarySnippet
      : journalMatched
        ? row.journalSnippet
        : row.summarySnippet ?? row.journalSnippet ?? fallback;
    return {
      date: row.date,
      snippet: snippet ?? '',
      fallback,
      matchKind,
      tagIds,
      tags,
      matchedTagIds: matchedIds,
      hasJournalEntry: hasLongJournalEntry(row.journalEntry),
      mediaCount: row.mediaCount
    };
  });

  return {
    query: trimmed,
    results: payload
  };
});
