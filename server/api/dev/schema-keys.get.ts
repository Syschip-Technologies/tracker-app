import { expectedTables } from '~~/lib/database/schemaDefinition';
import { sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';

type ForeignKey = {
  id: number;
  seq: number;
  table: string;
  from: string;
  to: string;
  onUpdate: string;
  onDelete: string;
  match: string;
};

type TableKeys = {
  name: string;
  primaryKey: string[];
  foreignKeys: Array<{
    toTable: string;
    fromColumns: string[];
    toColumns: string[];
    onUpdate: string;
    onDelete: string;
  }>;
};

export default defineEventHandler(async () => {
  // Soft guard like other dev endpoints
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_MIGRATIONS !== 'true') {
    return { error: 'Not found' };
  }

  const db = getDb();

  // Fetch all non-internal tables, but skip CF/Hub internals
  const tableRows = await db.run(
    sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
  );

  const existingNames = new Set<string>(
    (tableRows.results as Array<{ name: string }> | null | undefined)?.map((row) => row.name) ?? []
  );

  // Only inspect application tables we care about
  const tableNames = expectedTables.filter((name) => existingNames.has(name as string));

  const payload: TableKeys[] = [];

  for (const name of tableNames) {
    // Primary key info
    const pragmaPk = await db.run(sql.raw(`PRAGMA table_info(${name})`));
    const pkRows =
      (pragmaPk.results as Array<{ name: string; pk: number }> | null | undefined) ?? [];
    const primaryKey = pkRows
      .filter((row) => row.pk && row.pk > 0)
      .sort((a, b) => a.pk - b.pk)
      .map((row) => row.name);

    // Foreign key info
    const pragmaFk = await db.run(sql.raw(`PRAGMA foreign_key_list(${name})`));
    const fkRows = (pragmaFk.results as ForeignKey[] | null | undefined) ?? [];

    const grouped: Record<number, ForeignKey[]> = {};
    for (const fk of fkRows) {
      if (!grouped[fk.id]) grouped[fk.id] = [];
      grouped[fk.id].push(fk);
    }

    const foreignKeys = Object.values(grouped).map((group) => {
      const first = group[0];
      const fromColumns = group.map((g) => g.from);
      const toColumns = group.map((g) => g.to);
      return {
        toTable: first.table,
        fromColumns,
        toColumns,
        onUpdate: first.onUpdate,
        onDelete: first.onDelete
      };
    });

    payload.push({ name, primaryKey, foreignKeys });
  }

  return {
    ok: true,
    tables: payload
  };
});
