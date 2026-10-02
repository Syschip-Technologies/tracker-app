import { dropStatements, expectedSchema, expectedTables, expectedTriggersAndIndexes } from '~~/lib/database/schemaDefinition';
import { sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { assertDevApiRoute } from '~~/server/utils/devApi';
import { BILLING_POLICY_VERSION, PLAN_LIMITS } from '~~/lib/domain/billing';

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

    const now = new Date().toISOString();
    for (const plan of ['free', 'pro'] as const) {
      const limits = PLAN_LIMITS[plan];
      await db.run(sql`
        INSERT OR IGNORE INTO billing_plan_limits (plan, policy_version, max_active_habits, max_story_items, max_storage_bytes, max_account_schedules, max_habit_schedules, created_at, updated_at)
        VALUES (${plan}, ${BILLING_POLICY_VERSION}, ${limits.maxActiveHabits}, ${limits.maxStoryItems},
          ${limits.maxStorageBytes}, ${limits.maxAccountSchedules}, ${limits.maxHabitSchedules}, ${now}, ${now})
      `);
    }
    await db.run(sql`
      INSERT OR IGNORE INTO billing_runtime_state (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
      VALUES (1, 'development', ${BILLING_POLICY_VERSION}, 0, 0, ${now})
    `);
  }
  finally {
    await db.run(sql`PRAGMA foreign_keys = ON`);
  }

  return { ok: true };
});
