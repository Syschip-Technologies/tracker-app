import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getDb } from '~~/server/db/client'
import { days, userPreferences as userPreferencesTable } from '~~/server/db/schema'
import { assertDevApiRoute } from '~~/server/utils/devApi'

function parseSqlValues(row: string): (string | null)[] {
  // Expect: INSERT INTO "table" VALUES(...);
  const start = row.indexOf('VALUES(')
  const end = row.lastIndexOf(')')
  if (start === -1 || end === -1 || end <= start + 7) return []
  const payload = row.slice(start + 7, end)

  const out: (string | null)[] = []
  let i = 0
  const n = payload.length
  while (i < n) {
    // skip spaces and commas
    while (i < n && (payload[i] === ' ' || payload[i] === ',')) i++
    if (i >= n) break
    if (payload[i] === '\'') {
      // quoted string with doubled single-quotes as escapes
      i++
      let buf = ''
      while (i < n) {
        const ch = payload[i]
        if (ch === '\'' && payload[i + 1] === '\'') {
          buf += '\''
          i += 2
          continue
        }
        if (ch === '\'') { i++; break }
        buf += ch
        i++
      }
      out.push(buf)
    } else {
      // NULL or bare token
      let j = i
      while (j < n && payload[j] !== ',') j++
      const token = payload.slice(i, j).trim()
      out.push(token.toUpperCase() === 'NULL' ? null : token)
      i = j + 1
    }
  }
  return out
}

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event)

  const db = getDb()
  const body = await readBody<{ userId?: string, file?: string }>(event)
  const userId = body?.userId
  if (!userId) {
    throw createError({ statusCode: 400, statusMessage: 'userId is required' })
  }
  // Allow a custom path if provided, else use repo root database.sql
  const filePath = body?.file && body.file.trim().length > 0
    ? body.file
    : join(process.cwd(), 'database.sql')

  let sql: string
  try {
    sql = await readFile(filePath, 'utf8')
  } catch {
    throw createError({ statusCode: 400, statusMessage: `Unable to read ${filePath}` })
  }

  const lines = sql.split(/\r?\n/)
  let daysUpserted = 0
  let prefsWritten = false

  for (const line of lines) {
    if (line.startsWith('INSERT INTO "days" VALUES(')) {
      const vals = parseSqlValues(line)
      // Expect [date, text, diary_entry, color, created_at, updated_at, user_id]
      if (vals.length >= 7) {
        const [date, text, diary, color, createdAt, updatedAt, uid] = vals
        if (uid === userId) {
          await db.insert(days)
            .values({
              date: String(date),
              text: String(text ?? ''),
              journalEntry: diary === null ? null : String(diary),
              color: String(color ?? 'neutral'),
              createdAt: String(createdAt ?? new Date().toISOString()),
              updatedAt: String(updatedAt ?? new Date().toISOString()),
              userId: String(uid)
            })
            .onConflictDoUpdate({
              target: [days.userId, days.date],
              set: {
                text: String(text ?? ''),
                journalEntry: diary === null ? null : String(diary),
                color: String(color ?? 'neutral'),
                updatedAt: String(updatedAt ?? new Date().toISOString())
              }
            })
            .run()
          daysUpserted++
        }
      }
    }

    if (line.startsWith('INSERT INTO "user_preferences" VALUES(')) {
      const vals = parseSqlValues(line)
      // Expect [user_id, prefs(json), updated_at]
      if (vals.length >= 3) {
        const [uid, prefs, updatedAt] = vals
        if (uid === userId) {
          // Coerce legacy font key if present
          let payload = String(prefs ?? '{}')
          try {
            const parsed = JSON.parse(payload)
            if (parsed?.bodyFont === 'source-sans-pro') parsed.bodyFont = 'source-sans-3'
            if (parsed?.titleFont === 'source-sans-pro') parsed.titleFont = 'source-sans-3'
            payload = JSON.stringify(parsed)
          } catch { /* ignore */ }

          await db.insert(userPreferencesTable)
            .values({ userId: String(uid), prefs: payload, updatedAt: String(updatedAt ?? new Date().toISOString()) })
            .onConflictDoUpdate({
              target: userPreferencesTable.userId,
              set: { prefs: payload, updatedAt: String(updatedAt ?? new Date().toISOString()) }
            })
            .run()
          prefsWritten = true
        }
      }
    }
  }

  return {
    ok: true,
    userId,
    daysUpserted,
    prefsWritten,
    source: filePath
  }
})
