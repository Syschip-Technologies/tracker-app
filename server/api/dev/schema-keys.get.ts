import { expectedTables } from '~~/lib/database/schemaDefinition';
import { sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { unwrapRows } from '~~/server/db/utils';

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
    unwrapRows<{ name: string }>(tableRows).map((row) => row.name)
  );

  // Only inspect application tables we care about
  const tableNames = expectedTables.filter((name) => existingNames.has(name as string));

  const payload: TableKeys[] = [];

  for (const name of tableNames) {
    // Primary key info
    const pragmaPk = await db.run(sql.raw(`PRAGMA table_info(${name})`));
    const pkRows = unwrapRows<{ name: string; pk: number }>(pragmaPk);
    const primaryKey = pkRows
      .filter((row) => row.pk && row.pk > 0)
      .sort((a, b) => a.pk - b.pk)
      .map((row) => row.name);

    // Foreign key info
    const pragmaFk = await db.run(sql.raw(`PRAGMA foreign_key_list(${name})`));
    const fkRows = unwrapRows<ForeignKey>(pragmaFk);

    const grouped: Record<number, ForeignKey[]> = {};
    for (const fk of fkRows) {
      const bucket = grouped[fk.id] ?? (grouped[fk.id] = []);
      bucket.push(fk);
    }

    const foreignKeys = Object.values(grouped)
      .map((group) => {
        const first = group[0];
        if (!first) return null;
      const fromColumns = group.map((g) => g.from);
      const toColumns = group.map((g) => g.to);
      return {
        toTable: first.table,
        fromColumns,
        toColumns,
        onUpdate: first.onUpdate,
        onDelete: first.onDelete
      };
      })
      .filter((fk): fk is NonNullable<typeof fk> => fk !== null);

    payload.push({ name, primaryKey, foreignKeys });
  }

  return {
    ok: true,
    tables: payload
  };
});
