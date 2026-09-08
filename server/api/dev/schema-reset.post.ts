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

    await db.run(sql.raw(`
      INSERT OR IGNORE INTO billing_plan_limits (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, max_account_schedules, max_habit_schedules, created_at, updated_at)
      VALUES
        ('free', 1, 3, 8, 250000000, 1, 0, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z'),
        ('pro', 1, 200, 5000, 10000000000, 5, 20, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z')
    `));
    await db.run(sql.raw(`
      INSERT OR IGNORE INTO billing_runtime_state (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
      VALUES (1, 'development', 1, 0, 0, '2026-09-07T00:00:00.000Z')
    `));
  }
  finally {
    await db.run(sql`PRAGMA foreign_keys = ON`);
  }

  return { ok: true };
});
