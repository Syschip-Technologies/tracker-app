import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseSignupAttribution, PUBLIC_ENTRY_PAGES, PUBLIC_PAGE_VERSIONS, publicPageAt
} from '../lib/domain/publicFunnel';
import { CONTENT_PAGES, HUB, INDEXABLE_PAGES } from '../lib/marketing/pages';

const policy = { sources: new Set<string>(), media: new Set<string>(), campaigns: new Set<string>() };
const entries = PUBLIC_ENTRY_PAGES as Record<string, string>;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

test('every content page is a counted public page at the same path, and every counted page renders', () => {
  const ids = CONTENT_PAGES.map(page => page.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const page of CONTENT_PAGES) {
    assert.equal(entries[page.path], page.id, page.path);
    assert.ok(PUBLIC_PAGE_VERSIONS[page.id]?.length, page.id);
  }
  assert.equal(entries[HUB.path], HUB.id);
  const rendered = new Set(['/', '/pricing', HUB.path, ...CONTENT_PAGES.map(page => page.path)]);
  assert.deepEqual(Object.keys(PUBLIC_ENTRY_PAGES).filter(path => !rendered.has(path)), []);
});

test('the sitemap set is the public pages, each once', () => {
  const paths = INDEXABLE_PAGES.map(page => page.path);
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual(
    [...paths].sort(),
    ['/', '/pricing', '/privacy', '/terms', HUB.path, ...CONTENT_PAGES.map(page => page.path)].sort()
  );
});

test('pages are dated, sourced where they make claims, and place the All My Days panel by kind', () => {
  assert.match(HUB.reviewed, ISO_DAY);
  for (const page of CONTENT_PAGES) {
    assert.match(page.reviewed, ISO_DAY, page.id);
    if (page.kind !== 'guide') assert.ok(page.sources.length > 0, `${page.id} has sources`);
    if (page.kind === 'ours') assert.equal(page.panel, undefined, `${page.id}: the trial follows the verdict instead`);
    else assert.ok(page.panel, `${page.id} has a separate All My Days panel`);
    if (page.kind === 'others') {
      // Pages about other apps name All My Days only in the labelled panel (owner, 2026-11-29).
      const body = JSON.stringify([page.description, page.answer, page.verdict, page.table, page.sections, page.faqs]);
      assert.doesNotMatch(body, /All My Days/, `${page.id}: All My Days appears only in the panel`);
    }
    for (const source of page.sources) assert.match(source.url, /^https:\/\//, page.id);
    const sections = new Set(page.sections.map(section => section.id));
    assert.equal(sections.size, page.sections.length, `${page.id}: section ids are unique`);
    for (const after of [page.panel?.after, page.table?.after, page.figure?.after]) {
      if (after === undefined) continue;
      assert.ok(sections.has(after) || (after === 'verdict' && page.verdict), `${page.id}: "${after}" exists`);
    }
    for (const id of page.related) assert.ok(CONTENT_PAGES.some(other => other.id === id), `${page.id}: related ${id}`);
  }
});

test('internal links point at pages that exist, and no page names an AI provider', () => {
  const known = new Set(INDEXABLE_PAGES.map(page => page.path));
  const text = JSON.stringify([CONTENT_PAGES, HUB]);
  for (const [, href] of text.matchAll(/\]\((\/[^)\s#]*)/g)) assert.ok(known.has(href!), `link to ${href}`);
  for (const link of [...CONTENT_PAGES.flatMap(page => page.panel?.links ?? []), ...HUB.quickAnswers]) {
    assert.ok(known.has(link.to), `link to ${link.to}`);
  }
  assert.doesNotMatch(text, /gemini|openai|chatgpt|anthropic|claude/i);
});

test('a trailing slash is the same public page, and the new placements are attributed', () => {
  assert.equal(publicPageAt('/compare/day-one/'), 'compare-day-one');
  assert.equal(publicPageAt('/compare'), 'compare');
  assert.equal(publicPageAt('/'), 'landing');
  assert.equal(publicPageAt('/compare/unknown'), null);
  const af = ['compare-day-one', '2026-11-29', 'direct', 'unknown', 'unknown', 'compare-day-one-vs-journey', 'panel'].join('~');
  assert.deepEqual(parseSignupAttribution(af, policy), {
    entryPage: 'compare-day-one', entryVersion: '2026-11-29', source: 'direct', medium: 'unknown', campaign: 'unknown',
    ctaPage: 'compare-day-one-vs-journey', ctaPlacement: 'panel'
  });
});
