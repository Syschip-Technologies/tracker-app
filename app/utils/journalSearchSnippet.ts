import {
  JOURNAL_SEARCH_SNIPPET_END,
  JOURNAL_SEARCH_SNIPPET_START
} from '~~/lib/constants/search';

export type JournalSnippetSource = {
  snippet?: string | null;
  fallback?: string | null;
};

export type JournalSnippetSegment = {
  text: string;
  match: boolean;
};

export const parseJournalSnippetSegments = (source: JournalSnippetSource): JournalSnippetSegment[] => {
  const text = source.snippet || source.fallback || '';
  const segments: JournalSnippetSegment[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const startIdx = text.indexOf(JOURNAL_SEARCH_SNIPPET_START, cursor);
    if (startIdx === -1) {
      const remainder = text.slice(cursor);
      if (remainder) {
        segments.push({ text: remainder, match: false });
      }
      break;
    }

    if (startIdx > cursor) {
      segments.push({ text: text.slice(cursor, startIdx), match: false });
    }

    const highlightStart = startIdx + JOURNAL_SEARCH_SNIPPET_START.length;
    const endIdx = text.indexOf(JOURNAL_SEARCH_SNIPPET_END, highlightStart);
    if (endIdx === -1) {
      segments.push({ text: text.slice(highlightStart), match: true });
      break;
    }

    segments.push({ text: text.slice(highlightStart, endIdx), match: true });
    cursor = endIdx + JOURNAL_SEARCH_SNIPPET_END.length;
  }

  return segments;
};

export const countJournalSnippetMatches = (segments: JournalSnippetSegment[]) =>
  segments.filter((segment) => segment.match && segment.text.trim().length > 0).length;
