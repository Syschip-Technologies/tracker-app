export const JOURNAL_SEARCH_MIN_CHARS = 3;
// Trim the default page size to reduce request load during rapid typing
// Return a generous slice so users can scan without overwhelming the UI.
// 50 is a good compromise for speed + coverage; you can still raise via ?limit.
export const JOURNAL_SEARCH_DEFAULT_LIMIT = 50;
export const JOURNAL_SEARCH_MAX_LIMIT = 100;
export const JOURNAL_SEARCH_SNIPPET_START = '[[__H__]]';
export const JOURNAL_SEARCH_SNIPPET_END = '[[/__H__]]';
export const JOURNAL_SEARCH_SNIPPET_ELLIPSIS = '…';
