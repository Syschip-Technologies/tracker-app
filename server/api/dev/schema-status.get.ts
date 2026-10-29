import { expectedSchema, expectedTables } from '~~/lib/database/schemaDefinition';
import { sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { unwrapRows } from '~~/server/db/utils';
import { assertDevApiRoute } from '~~/server/utils/devApi';

type TableStatus = {
  name: string;
  exists: boolean;
  columns: string[];
  missingColumns: string[];
  extraColumns: string[];
};

type SchemaStatus = {
  hasTables: boolean;
  matches: boolean;
  tables: TableStatus[];
};

export default defineEventHandler(async (event): Promise<SchemaStatus> => {
  assertDevApiRoute(event);

  const db = getDb();

  const tableRows = await db.run(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
  );

  const existingNames = new Set<string>(
    unwrapRows<{ name: string }>(tableRows).map((row) => row.name)
  );

  const tables: TableStatus[] = [];

  for (const tableName of expectedTables) {
    const tableKey = tableName as string;
    const expectedColumns: string[] = [...expectedSchema[tableName].columns];
    const pragma = await db.run(sql.raw(`PRAGMA table_info(${tableKey})`));
    const columns = unwrapRows<{ name: string }>(pragma).map((row) => row.name);

    const missingColumns = expectedColumns.filter((col) => !columns.includes(col));
    const extraColumns = columns.filter((col) => !expectedColumns.includes(col));

    tables.push({
      name: tableKey,
      exists: existingNames.has(tableKey),
      columns,
      missingColumns,
      extraColumns
    });
  }

  const hasTables = tables.every((table) => table.exists);
  const matches = hasTables && tables.every((table) => table.missingColumns.length === 0 && table.extraColumns.length === 0);

  return {
    hasTables,
    matches,
    tables
  };
});
