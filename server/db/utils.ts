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
