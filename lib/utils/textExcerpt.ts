const ELLIPSIS = '…';

export function truncateTextAtWordBoundary(
  value: string,
  maxLength: number,
  suffix = ELLIPSIS
): string {
  const text = value.replace(/\s+/g, ' ').trim();
  const limit = Math.max(1, Math.floor(maxLength));
  if (text.length <= limit) {
    return suffix.startsWith(' ')
      ? text.replace(/\s*(?:…|\.{3})$/u, suffix)
      : text;
  }
  if (limit <= suffix.length) return suffix.trimStart().slice(0, limit);

  const words = text.split(' ');
  let excerpt = '';

  for (const word of words) {
    const candidate = excerpt ? `${excerpt} ${word}` : word;
    if (candidate.length + suffix.length > limit) break;
    excerpt = candidate;
  }

  return excerpt ? `${excerpt}${suffix}` : suffix.trimStart();
}
