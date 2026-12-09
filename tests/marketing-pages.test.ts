import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import {
  parseSignupAttribution, PUBLIC_ENTRY_PAGES, PUBLIC_PAGE_VERSIONS, publicPageAt
} from '../lib/domain/publicFunnel';
import { BRANDS } from '../lib/marketing/brands';
import { COMPARE_MENU } from '../lib/marketing/nav';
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

test('pages are dated, sourced where they make claims, and place the All My Days pitch by kind', () => {
  assert.match(HUB.reviewed, ISO_DAY);
  for (const page of CONTENT_PAGES) {
    assert.match(page.reviewed, ISO_DAY, page.id);
    if (page.kind !== 'guide') assert.ok(page.sources.length > 0, `${page.id} has sources`);
    if (page.kind === 'ours') {
      assert.equal(page.panel, undefined, `${page.id}: the trial sits in the opening and after the table instead`);
      assert.equal(page.table?.ours, 0, `${page.id}: All My Days is the table's first column`);
    } else {
      assert.ok(page.panel, `${page.id} has a separate All My Days panel`);
      // Alternatives pages may list All My Days in the table, labelled as ours (owner, 2026-12-03).
      if (page.table?.ours !== undefined) assert.equal(page.table.columns[page.table.ours], 'All My Days', `${page.id}: our column is ours`);
    }
    if (page.kind === 'others') {
      // Pages about other apps name All My Days only in the labelled panel, their one pitch (owner, 2026-11-29); the
      // panel is the pitch alone, with no trade-off lines (owner, 2026-12-03).
      assert.equal(page.closing, undefined, `${page.id}: no closing call to action`);
      // The panel is scanned, not read: three ticked lines of a few words (owner, 2026-12-03).
      const points = page.panel?.points ?? [];
      assert.equal(points.length, 3, `${page.id}: the panel has three ticked lines`);
      for (const line of points) assert.ok(line.replace(/\*\*/g, '').length <= 40, `${page.id}: "${line}" is short`);
      // In the table All My Days appears only as its own labelled column or row.
      const table = page.table && {
        ...page.table,
        columns: page.table.columns.filter((_, index) => index !== page.table!.ours),
        rows: page.table.rows.filter(row => !row.ours).map(row => row.cells.filter((_, index) => index !== page.table!.ours))
      };
      const body = JSON.stringify([page.description, page.answer, page.verdict, table, page.example, page.sections, page.faqs]);
      assert.doesNotMatch(body, /All My Days/, `${page.id}: All My Days appears only in the panel and its labelled table entry`);
    } else {
      assert.ok(page.closing, `${page.id} closes with the trial`);
    }
    for (const source of page.sources) assert.match(source.url, /^https:\/\//, page.id);
    const sections = new Set(page.sections.map(section => section.id));
    assert.equal(sections.size, page.sections.length, `${page.id}: section ids are unique`);
    const anchors = new Set([...sections, 'opening', ...(page.table && !page.table.after ? ['table'] : [])]);
    if (page.invite) assert.ok(sections.has(page.invite.after), `${page.id}: invite follows a section`);
    for (const after of [page.panel?.after, page.table?.after, page.figure?.after, page.example?.after]) {
      if (after === undefined) continue;
      assert.ok(anchors.has(after) && (after !== 'opening' || page.example?.after === after), `${page.id}: "${after}" exists`);
    }
    for (const id of page.related) assert.ok(CONTENT_PAGES.some(other => other.id === id), `${page.id}: related ${id}`);
  }
});

test('our own comparisons ask what readers look for and highlight what only one app has', () => {
  // Marketing pages, truthful (owner, 2026-11-29). Rows are a reader's questions, with no encryption, export or import
  // rows (owner, 2026-12-02 and 2026-12-03), so no end-to-end encryption is answered in the FAQ. The pages launch
  // with the apps, so All My Days runs on iPhone, Android and the web.
  for (const page of CONTENT_PAGES.filter(item => item.kind === 'ours')) {
    const row = (label: string) => page.table?.rows.find(item => item.label === label);
    assert.deepEqual(row('Devices')?.cells[0]?.pills, ['iPhone', 'Android', 'Web'], `${page.id}: devices row`);
    // The last row links to the other app's own site (owner, 2026-12-03).
    assert.ok(BRANDS[page.matchup![1]].site?.url.startsWith('https://'), `${page.id}: the other app's site`);
    assert.equal(row('Life story timeline')?.only, 0, `${page.id}: the life story is ours alone`);
    assert.ok(page.faqs.some(item => /isn't end-to-end encrypted/.test(item.a)), `${page.id}: FAQ answers encryption`);
    // Where the other app only partly has it, our answer names the difference (owner, 2026-12-03).
    for (const item of page.table?.rows ?? []) {
      if (item.cells[1]?.mark === 'partly') assert.ok(item.cells[0]?.title, `${page.id}: "${item.label}" says what All My Days adds`);
    }
    assert.ok(!page.table?.rows.some(item => /encryption|^Export|import/i.test(item.label)), `${page.id}: no encryption, export or import row`);
  }
  for (const page of CONTENT_PAGES) {
    for (const item of page.table?.rows ?? []) {
      if (item.only === undefined) continue;
      assert.ok(item.only >= 0 && item.only < page.table!.columns.length, `${page.id}: ${item.label}`);
      // "Only" means every other app has a plain no, not a partial answer (review, 2026-12-03).
      item.cells.forEach((cell, index) => index === item.only || assert.equal(cell.mark, 'no', `${page.id}: ${item.label} is only in one app`));
      assert.equal(item.cells[item.only]?.mark, 'yes', `${page.id}: ${item.label}: the one app that has it says yes`);
    }
  }
  assert.doesNotMatch(JSON.stringify(CONTENT_PAGES), /coming soon/i);
});

test('two-app pages face off; our own put All My Days first and say where it is stronger', () => {
  for (const page of CONTENT_PAGES) {
    if (page.matchup) {
      assert.equal(page.title, undefined, `${page.id}: the matchup is the title`);
      if (page.table && page.kind !== 'guide') assert.deepEqual(page.table.columns, page.matchup.map(id => BRANDS[id].name), `${page.id}: columns follow the matchup`);
    } else {
      assert.ok(page.title && page.accent, `${page.id}: a page without a matchup has a title`);
    }
    if (page.kind === 'ours') {
      assert.equal(page.matchup?.[0], 'all-my-days', `${page.id}: All My Days comes first`);
      // Ticked lines, not text blocks (owner, 2026-12-03).
      assert.ok(page.strengths && page.strengths.length >= 3 && page.strengths.length <= 5, `${page.id}: a few ticked lines`);
      for (const line of page.strengths) assert.ok(line.replace(/\*\*/g, '').length <= 56, `${page.id}: "${line}" is short`);
    } else {
      assert.equal(page.strengths, undefined, `${page.id}: only our own comparisons say where All My Days is stronger`);
      assert.notEqual(page.matchup?.[0], 'all-my-days', page.id);
    }
  }
});

test('app icons are our own copies, and Apple Journal shows only a generic symbol we drew', () => {
  // Apple's trademark guidelines allow its icons and the Apple logo only under a written licence (owner, 2026-12-02
  // and 2026-12-03).
  assert.equal(BRANDS['apple-journal'].logo, '/app-icons/journal-symbol.svg');
  for (const brand of Object.values(BRANDS)) {
    if (brand.logo) assert.ok(existsSync(`public${brand.logo}`), `${brand.name}: ${brand.logo} is served from public/`);
  }
});

test('tables are read at a glance: ticks and a few words per answer', () => {
  // Owner, 2026-11-30: every cell a short answer; 2026-12-02: no notes under the table, so qualifiers fit here;
  // 2026-12-03: ticks with a few words where they sell or decide; facts as a short title and one line.
  const plain = (text: string) => text.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  for (const page of CONTENT_PAGES) {
    for (const row of page.table?.rows ?? []) {
      assert.equal(row.cells.length, page.table!.columns.length, `${page.id}: ${row.label}`);
      for (const cell of row.cells) {
        assert.ok(plain(cell.title ?? '').length <= 30, `${page.id}: "${row.label}" words: ${cell.title}`);
        assert.ok(plain(cell.sub ?? '').length <= 34, `${page.id}: "${row.label}" line: ${cell.sub}`);
        for (const pill of cell.pills ?? []) assert.ok(pill.length <= 12, `${page.id}: "${row.label}" pill: ${pill}`);
      }
    }
  }
});

test('internal links point at pages that exist, and no page names an AI provider', () => {
  const known = new Set(INDEXABLE_PAGES.map(page => page.path));
  const text = JSON.stringify([CONTENT_PAGES, HUB]);
  for (const [, href] of text.matchAll(/\]\((\/[^)\s#]*)/g)) assert.ok(known.has(href!), `link to ${href}`);
  const menu = [...COMPARE_MENU.groups.flatMap(group => group.items), ...COMPARE_MENU.more];
  for (const page of CONTENT_PAGES) {
    for (const id of page.panel?.compare ?? []) assert.ok(CONTENT_PAGES.some(other => other.id === id && other.kind === 'ours'), `${page.id}: panel compares ${id}`);
  }
  for (const link of menu) {
    assert.ok(known.has(link.to), `link to ${link.to}`);
  }
  const listed = HUB.groups.flatMap(group => group.pages);
  assert.deepEqual([...listed].sort(), CONTENT_PAGES.map(page => page.id).sort(), 'the hub lists every page once');
  assert.ok(HUB.groups[0]!.pages.every(id => CONTENT_PAGES.some(page => page.id === id && page.kind === 'ours')));
  assert.doesNotMatch(text, /gemini|openai|chatgpt|anthropic|claude/i);
});

test('a trailing slash is the same public page, and the new placements are attributed', () => {
  assert.equal(publicPageAt('/compare/day-one/'), 'compare-day-one');
  assert.equal(publicPageAt('/compare'), 'compare');
  assert.equal(publicPageAt('/'), 'landing');
  assert.equal(publicPageAt('/compare/unknown'), null);
  const af = ['compare-day-one', '2026-11-29', 'direct', 'unknown', 'unknown', 'compare-day-one-vs-journey', 'panel'].join('~');
  for (const placement of ['hero', 'table', 'panel', 'closing']) {
    const parsed = parseSignupAttribution(af.replace(/panel$/, placement), policy);
    assert.equal(parsed?.ctaPlacement, placement);
  }
  assert.deepEqual(parseSignupAttribution(af, policy), {
    entryPage: 'compare-day-one', entryVersion: '2026-11-29', source: 'direct', medium: 'unknown', campaign: 'unknown',
    ctaPage: 'compare-day-one-vs-journey', ctaPlacement: 'panel'
  });
});
