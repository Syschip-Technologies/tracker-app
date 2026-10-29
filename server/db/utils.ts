export function unwrapRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }

  if (result && typeof result === 'object') {
    const obj: any = result;
    if (Array.isArray(obj.results)) {
      return obj.results as T[];
    }
    if (Array.isArray(obj.rows)) {
      return obj.rows as T[];
    }
  }

  return [];
}

export function unwrapFirstRow<T>(result: unknown): T | null {
  if (!result) return null;

  if (Array.isArray(result)) {
    return (result[0] as T | undefined) ?? null;
  }

  if (typeof result === 'object') {
    const obj: any = result;
    if (Array.isArray(obj.results)) {
      return (obj.results[0] as T | undefined) ?? null;
    }
    if (Array.isArray(obj.rows)) {
      return (obj.rows[0] as T | undefined) ?? null;
    }
    return result as T;
  }

  return null;
}

/** D1 rejects statements with more than 100 bound parameters; leave room for the
 * query's own predicates. */
export const D1_IN_LIST_CHUNK = 80;

/** Runs an `IN (...)` read per chunk of a list that grows with user data and
 * concatenates the rows. Callers that need a global order or limit re-apply it. */
export async function selectInChunks<V, T>(values: readonly V[], run: (chunk: V[]) => Promise<T[]>): Promise<T[]> {
  if (!values.length) return [];
  if (values.length <= D1_IN_LIST_CHUNK) return run([...values]);
  const chunks: V[][] = [];
  for (let index = 0; index < values.length; index += D1_IN_LIST_CHUNK) chunks.push(values.slice(index, index + D1_IN_LIST_CHUNK));
  return (await Promise.all(chunks.map(run))).flat();
}
