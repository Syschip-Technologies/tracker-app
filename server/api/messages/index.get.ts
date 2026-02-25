import { sql } from 'drizzle-orm'
import { getDb } from '~~/server/db/client'

export default eventHandler(async () => {
  const db = getDb()

  // TODO: move it a a Server Task
  await db.run(sql`CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, text TEXT, created_at INTEGER)`)

  const res = (await db.run(sql`SELECT * FROM messages ORDER BY created_at DESC`)) as { rows?: unknown[] }

  return res.rows ?? []
})
