import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getDb } from '~~/server/db/client';
import { unwrapRows } from '~~/server/db/utils';
import { sql } from 'drizzle-orm';
import {
  JOURNAL_SEARCH_MIN_CHARS,
  JOURNAL_SEARCH_DEFAULT_LIMIT,
  JOURNAL_SEARCH_MAX_LIMIT
} from '~~/lib/constants/search';

const sanitizeToken = (token: string) => token
  .toLowerCase()
  .replace(/[^a-z0-9]/gi, '')
  .slice(0, 40);

function buildFtsQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map(sanitizeToken)
    .filter(Boolean);

  if (!tokens.length) return null;
  return tokens.map((token) => `${token}*`).join(' AND ');
}

type SearchRow = {
  date: string;
  snippet: string | null;
  score: number;
  summary: string;
  journal_entry: string | null;
};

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

  const ftsQuery = buildFtsQuery(trimmed);
  if (!ftsQuery) {
    return { query: trimmed, results: [] };
  }

  const limitParam = Array.isArray(queryParams.limit) ? queryParams.limit[0] : queryParams.limit;
  const parsedLimit = Number(limitParam ?? JOURNAL_SEARCH_DEFAULT_LIMIT);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(1, parsedLimit), JOURNAL_SEARCH_MAX_LIMIT)
    : JOURNAL_SEARCH_DEFAULT_LIMIT;

  let result;
  try {
    result = await db.run(sql`
      SELECT
        d.date AS date,
        COALESCE(
          snippet(days_fts, -1, '[[__H__]]', '[[/__H__]]', '…', 24),
          substr(d.summary, 1, 160)
        ) AS snippet,
        bm25(days_fts) AS score,
        d.summary AS summary,
        d.journal_entry AS journal_entry
      FROM days_fts
      JOIN days d ON d.rowid = days_fts.rowid
      WHERE d.user_id = ${userId}
        AND days_fts MATCH ${ftsQuery}
      -- Sort strictly by most recent date to oldest as requested
      ORDER BY d.date DESC
      LIMIT ${limit}
    `);
  } catch (err: any) {
    console.error('[search/journal] query failed', {
      userId,
      query: trimmed,
      ftsQuery,
      limit,
      error: err?.message || err
    });
    throw createError({ statusCode: 500, statusMessage: 'Search temporarily unavailable. Please try again.' });
  }

  const rows: SearchRow[] = unwrapRows<SearchRow>(result);

  const payload = rows.map((row) => ({
    date: row.date,
    snippet: row.snippet ?? row.summary ?? '',
    fallback: row.summary?.slice(0, 160) ?? row.journal_entry?.slice(0, 160) ?? ''
  }));

  return {
    query: trimmed,
    results: payload
  };
});
