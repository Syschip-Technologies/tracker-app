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

