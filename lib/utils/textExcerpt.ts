const ELLIPSIS = '…';

export function truncateTextAtWordBoundary(value: string, maxLength: number): string {
  const text = value.replace(/\s+/g, ' ').trim();
  const limit = Math.max(1, Math.floor(maxLength));
  if (text.length <= limit) return text;
  if (limit === 1) return ELLIPSIS;

  const words = text.split(' ');
  let excerpt = '';

  for (const word of words) {
    const candidate = excerpt ? `${excerpt} ${word}` : word;
    if (candidate.length + ELLIPSIS.length > limit) break;
    excerpt = candidate;
  }

  return excerpt ? `${excerpt}${ELLIPSIS}` : ELLIPSIS;
}
