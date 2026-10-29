export type SingleByteRange =
  | { start: number; end: number; partial: boolean }
  | { unsatisfiable: true };

/** Parse one RFC 9110 byte range. Multiple ranges are intentionally unsupported. */
export function parseSingleByteRange(value: string, totalSize: number): SingleByteRange | null {
  if (!Number.isSafeInteger(totalSize) || totalSize <= 0) return null;
  if (!value) return { start: 0, end: totalSize - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start = match[1] ? Number(match[1]) : Number.NaN;
  let end = match[2] ? Number(match[2]) : Number.NaN;
  if (!match[1]) {
    if (!Number.isSafeInteger(end) || end <= 0) return null;
    start = Math.max(0, totalSize - end);
    end = totalSize - 1;
  } else {
    if (!Number.isSafeInteger(start) || start < 0) return null;
    if (start >= totalSize) return { unsatisfiable: true };
    if (!match[2]) end = totalSize - 1;
    if (!Number.isSafeInteger(end) || end < start) return null;
  }
  return { start, end: Math.min(end, totalSize - 1), partial: true };
}
