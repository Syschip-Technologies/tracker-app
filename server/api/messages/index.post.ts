import { sql } from 'drizzle-orm'
import { getDb } from '~~/server/db/client'

export default eventHandler(async (event) => {
  const { text } = await readBody(event)
  const db = getDb()

  await db.run(sql`INSERT INTO messages (text, created_at) VALUES (${text}, ${Date.now()})`)

  return {}
})
