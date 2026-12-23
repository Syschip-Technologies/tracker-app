import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { after, before, test } from 'node:test';
import { configuredSourceArchiveUrl, sourceArchiveLinkHeader } from '../lib/domain/sourceArchive.ts';
import { checkPublicSourceArchive, smokePublicSourceOffer } from '../scripts/lib/source-offer.mjs';

const originalCwd = process.cwd();
const repository = 'example/all-my-days';
const origin = 'https://release.example.invalid';
let fixture;
let revision;
let archiveUrl;
let cdnUrl;
let archive;
let oldRevision;

const git = (...args) => execFileSync('git', args, { cwd: fixture });
const gitArchive = (commit, ...paths) => gzipSync(git('archive', '--format=tar', `--prefix=all-my-days-${commit}/`, commit, ...paths));
const blobResponse = (bytes = archive) => new Response(bytes, { headers: { 'Content-Type': 'application/x-gzip' } });

function signedOut(input, options, expected) {
  assert.equal(String(input), expected);
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'manual');
  assert.equal(options.cache, 'no-store');
  assert.deepEqual(options.headers ?? {}, {});
  assert.ok(options.signal instanceof AbortSignal);
}

before(() => {
  fixture = mkdtempSync(join(tmpdir(), 'amd-source-offer-'));
  git('init', '-q');
  git('config', 'user.name', 'Offline source fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  mkdirSync(join(fixture, 'public/third-party-licenses'), { recursive: true });
  for (const path of ['LICENSE', 'package.json', 'pnpm-lock.yaml', 'public/third-party-notices.txt', 'README.md']) {
    writeFileSync(join(fixture, path), `original content of ${path}\n`);
  }
  writeFileSync(join(fixture, 'public/third-party-notices.txt'), 'Third-party notices\nLocal legal code: /third-party-licenses/Fixture.txt\n');
  writeFileSync(join(fixture, 'public/third-party-licenses/Fixture.txt'), 'Fixture license text\n');
  git('add', '.');
  git('commit', '-qm', 'Initial fixture');
  oldRevision = git('rev-parse', 'HEAD').toString().trim();
  git('commit', '--allow-empty', '-qm', 'Exact release fixture');
  revision = git('rev-parse', 'HEAD').toString().trim();
  archiveUrl = configuredSourceArchiveUrl(repository, revision, true);
  cdnUrl = `https://codeload.github.com/${repository}/tar.gz/${revision}`;
  archive = gitArchive(revision);
  process.chdir(fixture);
});

after(() => {
  process.chdir(originalCwd);
  rmSync(fixture, { recursive: true, force: true });
});

test('development can omit the offer but production requires a repository and full commit', () => {
  assert.equal(configuredSourceArchiveUrl('', ''), undefined);
  for (const input of [['', revision], [repository, 'dev'], [repository, '0'.repeat(40)], ['https://other.example/repo', revision]]) {
    assert.throws(() => configuredSourceArchiveUrl(...input, true), /full release commit ID/);
  }
});

test('signed-out archive follows only the configured commit download and checks the whole tree', async () => {
  let calls = 0;
  await checkPublicSourceArchive({ repository, revision, request: async (input, options) => {
    calls++;
    if (calls === 1) {
      signedOut(input, options, archiveUrl);
      return Response.redirect(cdnUrl);
    }
    signedOut(input, options, cdnUrl);
    return blobResponse();
  } });
  assert.equal(calls, 2);
});

test('signed-out archive rejects login redirects and HTML even when the response is 200', async () => {
  for (const result of [
    () => Response.redirect('https://github.com/login'),
    () => Response.redirect(`https://codeload.github.com/other/project/tar.gz/${revision}`),
    () => new Response('<html>Sign in</html>', { headers: { 'Content-Type': 'text/html' } }),
    () => new Response(null, { status: 404 }),
  ]) {
    let calls = 0;
    await assert.rejects(checkPublicSourceArchive({ repository, revision, request: () => { calls++; return result(); } }));
    assert.equal(calls, 1);
  }
});

test('archive with the same file tree at the wrong commit is rejected', async () => {
  await assert.rejects(checkPublicSourceArchive({ repository, revision, request: () => blobResponse(gitArchive(oldRevision)) }),
    /different commit ID/);
});

test('partial and changed archives cannot pass by copying the commit ID', async () => {
  const partial = gitArchive(revision, 'README.md', 'package.json');
  const altered = gunzipSync(archive);
  const start = altered.indexOf('original content of README.md');
  assert.ok(start > 0);
  altered.write('modified', start, 'utf8');
  for (const bytes of [partial, gzipSync(altered)]) {
    await assert.rejects(checkPublicSourceArchive({ repository, revision, request: () => blobResponse(bytes) }),
      /files differ/);
  }
});

const smokeRoutes = ['/', '/login', '/privacy', '/api/billing/web/currency', '/LICENSE', '/third-party-notices.txt', '/third-party-licenses/Fixture.txt'];
function healthySmokeResponse(path) {
  const pages = { '/': 'Software licenses', '/login': '<div class="auth-login-tabs"></div>', '/privacy': '<title>Privacy Policy</title>' };
  if (Object.hasOwn(pages, path)) {
    return new Response(`<html>${pages[path]}<a href="${archiveUrl}">Source code</a></html>`, { headers: { 'Content-Type': 'text/html' } });
  }
  if (path === '/api/billing/web/currency') {
    return Response.json({ currency: 'USD' }, { headers: { link: sourceArchiveLinkHeader(archiveUrl) } });
  }
  return new Response(readFileSync(join(fixture, path === '/LICENSE' ? 'LICENSE' : `public${path}`)));
}

test('signed-out smoke checks exact content with a fresh deadline for each route and for the archive', async t => {
  const calls = [];
  const signals = new Set();
  const timeouts = t.mock.method(AbortSignal, 'timeout');
  await smokePublicSourceOffer({ origin, repository, revision, request: (input, options) => {
    signals.add(options.signal);
    const path = new URL(input).pathname;
    if (String(input) !== archiveUrl) {
      signedOut(input, options, `${origin}${path}`);
      calls.push(path);
      return healthySmokeResponse(path);
    }
    signedOut(input, options, archiveUrl);
    calls.push('archive');
    return blobResponse();
  } });
  assert.deepEqual(calls, [...smokeRoutes, 'archive']);
  assert.equal(signals.size, calls.length);
  assert.deepEqual(timeouts.mock.calls.map(call => call.arguments), calls.map(() => [30_000]));
});

test('smoke rejects login HTML, missing offers, and stale offers before requesting the archive', async () => {
  for (const result of [
    () => new Response('<html>Sign in</html>', { headers: { link: sourceArchiveLinkHeader(archiveUrl), 'Content-Type': 'text/html' } }),
    () => Response.json({ currency: 'USD' }),
    () => Response.json({ currency: 'USD' }, { headers: { link: sourceArchiveLinkHeader(configuredSourceArchiveUrl(repository, oldRevision)) } }),
  ]) {
    const calls = [];
    await assert.rejects(smokePublicSourceOffer({ origin, repository, revision, request: input => {
      const path = new URL(input).pathname;
      calls.push(path);
      return path === '/api/billing/web/currency' ? result() : healthySmokeResponse(path);
    } }),
      /did not advertise/);
    assert.deepEqual(calls, smokeRoutes.slice(0, 4));
  }
});

test('smoke rejects redirected or stale web offers and missing or altered license files', async () => {
  for (const [badPath, badResponse, message] of [
    ['/privacy', () => Response.redirect(`${origin}/login`), /page \/privacy was unavailable/],
    ['/login', () => new Response('<html><div class="auth-login-tabs"></div></html>', { headers: { 'Content-Type': 'text/html' } }), /expected source offer/],
    ['/LICENSE', () => new Response('Truncated application license'), /license document \/LICENSE differed/],
    ['/third-party-notices.txt', () => new Response('<html>Sign in</html>', { headers: { 'Content-Type': 'text/html' } }), /document .* was unavailable/],
    ['/third-party-licenses/Fixture.txt', () => new Response(null, { status: 404 }), /document .* was unavailable/],
  ]) {
    await assert.rejects(smokePublicSourceOffer({ origin, repository, revision, request: input => {
      const path = new URL(input).pathname;
      assert.ok(smokeRoutes.includes(path));
      return path === badPath ? badResponse() : healthySmokeResponse(path);
    } }), message);
  }
});
