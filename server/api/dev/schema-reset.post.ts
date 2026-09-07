import { dropStatements, expectedSchema, expectedTables, expectedTriggersAndIndexes } from '~~/lib/database/schemaDefinition';
import { sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { assertDevApiRoute } from '~~/server/utils/devApi';

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);

  const db = getDb();

  await db.run(sql`PRAGMA foreign_keys = OFF`);

  try {
    for (const statement of dropStatements) {
      await db.run(sql.raw(statement));
    }

    for (const tableName of expectedTables) {
      await db.run(sql.raw(expectedSchema[tableName].createSql));
    }

    for (const statement of expectedTriggersAndIndexes) {
      await db.run(sql.raw(statement));
    }
  }
  finally {
    await db.run(sql`PRAGMA foreign_keys = ON`);
  }

  return { ok: true };
});
