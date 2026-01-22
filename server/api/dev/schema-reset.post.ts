import { dropStatements, expectedSchema, expectedTables } from '~~/lib/database/schemaDefinition';
import { getRawDb } from '~~/server/database/client';

export default defineEventHandler(async () => {
  const db = getRawDb();

  await db.prepare('PRAGMA foreign_keys = OFF').run();

  try {
    for (const statement of dropStatements) {
      await db.prepare(statement).run();
    }

    for (const tableName of expectedTables) {
      await db.prepare(expectedSchema[tableName].createSql).run();
    }
  }
  finally {
    await db.prepare('PRAGMA foreign_keys = ON').run();
  }

  return { ok: true };
});
