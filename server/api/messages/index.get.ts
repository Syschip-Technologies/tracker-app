export default eventHandler(async () => {
  const { getRawDb } = await import('~~/server/database/client')
  const db = getRawDb()

  // TODO: move it a a Server Task
  await db.exec('CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, text TEXT, created_at INTEGER)')

  const { results } = await db.prepare('SELECT * FROM messages ORDER BY created_at DESC').all()

  return results
})
