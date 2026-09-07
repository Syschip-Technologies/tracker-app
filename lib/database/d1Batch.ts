export type D1BindingLike = {
  prepare: (...args: unknown[]) => unknown;
  batch?: (statements: unknown[]) => Promise<unknown[]>;
};

export type D1BatchStatement = { sql: string; params?: unknown[] };

export const buildRemoteD1BatchBody = (statements: D1BatchStatement[]) => (
  { batch: statements.map((statement) => ({ sql: statement.sql, params: statement.params ?? [] })) }
);

export async function runNativeD1Batch(binding: D1BindingLike, statements: D1BatchStatement[]) {
  if (typeof binding.batch !== 'function') throw new Error('[db] D1 batch is unavailable');
  const prepared = statements.map((statement) => {
    const query = binding.prepare(statement.sql) as { bind?: (...params: unknown[]) => unknown };
    return statement.params?.length && typeof query.bind === 'function'
      ? query.bind(...statement.params)
      : query;
  });
  const results = await binding.batch(prepared) as Array<{ success?: boolean }>;
  if (!Array.isArray(results) || results.length !== statements.length || results.some((result) => result?.success !== true)) {
    throw new Error('[db] Native D1 batch failed');
  }
  return results;
}

export async function validateRemoteD1BatchResponse(response: any, expectedCount: number) {
  const { errors, success, result } = response ?? {};
  if (errors?.length > 0 || !success || !Array.isArray(result) || result.length !== expectedCount) {
    throw new Error('[db] D1 HTTP batch failed');
  }
  for (const item of result) {
    if (!item?.success) throw new Error('[db] D1 HTTP batch statement failed');
  }
  return result;
}
