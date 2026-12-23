import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { Parser } from 'tar';
import { configuredSourceArchiveUrl, sourceArchiveLinkHeader } from '../../lib/domain/sourceArchive.ts';
import { applicationLicensePath, thirdPartyLicensePaths, thirdPartyNoticePath } from '../../lib/domain/softwareLicenses.ts';
import { git } from './release.mjs';

const maxArchiveBytes = 64 * 1024 * 1024;
const maxTarBytes = 128 * 1024 * 1024;
const requiredPaths = ['LICENSE', 'package.json', 'pnpm-lock.yaml', 'public/third-party-notices.txt'];
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

async function readBounded(response, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Source offer response exceeded its size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function expectedSourceFiles(revision) {
  const entries = git(['ls-tree', '-rz', '--full-tree', revision]).split('\0').filter(Boolean);
  const files = new Map();
  for (const entry of entries) {
    const match = /^(100(?:644|755)) blob ([a-f0-9]{40})\t([^\0]+)$/.exec(entry);
    if (!match) throw new Error('Source checkout has a file type the archive verifier does not support.');
    files.set(match[3], { mode: match[1], id: match[2] });
  }
  if (!requiredPaths.every(path => files.has(path))) throw new Error('Release commit is missing required source and notice files.');
  return files;
}

function verifyTarFiles(tar, root, expected) {
  return new Promise((resolve, reject) => {
    const parser = new Parser({ strict: true });
    let mismatch = false;
    parser.on('entry', entry => {
      const path = entry.path.replace(/\/$/, '');
      const insideRoot = path.toLowerCase().startsWith(`${root.toLowerCase()}/`);
      const relative = path.slice(root.length + 1);
      const safe = insideRoot && relative.split('/').every(part => part && part !== '.' && part !== '..');
      if (entry.type === 'Directory' && (safe || path.toLowerCase() === root.toLowerCase())) {
        entry.resume();
        return;
      }
      const file = safe && expected.get(relative);
      if (entry.type !== 'File' || !file) {
        mismatch = true;
        entry.resume();
        return;
      }
      expected.delete(relative);
      const hash = createHash('sha1').update(`blob ${entry.size}\0`);
      entry.on('data', chunk => hash.update(chunk));
      entry.on('end', () => {
        const mode = entry.mode & 0o111 ? '100755' : '100644';
        if (mode !== file.mode || hash.digest('hex') !== file.id) mismatch = true;
      });
    });
    parser.on('error', reject);
    parser.on('end', () => {
      if (mismatch || expected.size) reject(new Error('Signed-out archive files differ from the release commit.'));
      else resolve();
    });
    parser.end(tar);
  });
}

function signedOutRequest(url, request, signal) {
  return request(url, { credentials: 'omit', redirect: 'manual', cache: 'no-store', signal });
}

export async function checkPublicSourceArchive({ repository, revision, request = fetch }) {
  const url = configuredSourceArchiveUrl(repository, revision, true);
  const expected = expectedSourceFiles(revision);
  const signal = AbortSignal.timeout(30_000);
  let response = await signedOutRequest(url, request, signal);
  if (redirectStatuses.has(response.status)) {
    const destination = response.headers.get('location');
    const allowed = `https://codeload.github.com/${repository}/tar.gz/${revision}`;
    await response.body?.cancel();
    if (destination?.toLowerCase() !== allowed.toLowerCase()) {
      throw new Error('Signed-out source archive redirected outside the expected GitHub download.');
    }
    response = await signedOutRequest(destination, request, signal);
  }
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Error(`Signed-out source archive returned HTTP ${response.status}.`);
  }
  if (!/^(application\/(?:x-gzip|gzip|octet-stream))(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body.cancel();
    throw new Error('Signed-out source response was not a compressed archive.');
  }
  const tar = gunzipSync(await readBounded(response, maxArchiveBytes), { maxOutputLength: maxTarBytes });
  let archivedRevision;
  try {
    archivedRevision = execFileSync('git', ['get-tar-commit-id'], { input: tar.subarray(0, 1024), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch {
    throw new Error('Signed-out archive did not contain a Git commit ID.');
  }
  if (archivedRevision !== revision) throw new Error('Signed-out archive reported a different commit ID.');
  await verifyTarFiles(tar, `${repository.split('/')[1]}-${revision}`, expected);
}

export async function smokePublicSourceOffer({ origin, repository, revision, request = fetch }) {
  const url = configuredSourceArchiveUrl(repository, revision, true);
  const requestRoute = path => signedOutRequest(new URL(path, origin), request, AbortSignal.timeout(30_000));
  for (const [path, marker] of [['/', 'Software licenses'], ['/login', 'auth-login-tabs'], ['/privacy', '<title>Privacy Policy']]) {
    const page = await requestRoute(path);
    if (page.status !== 200 || !/^text\/html\b/i.test(page.headers.get('content-type') || '')) {
      await page.body?.cancel();
      throw new Error(`The signed-out page ${path} was unavailable.`);
    }
    const html = (await readBounded(page, 2 * 1024 * 1024)).toString('utf8');
    if (!html.includes(`href="${url}"`) || !html.includes(marker)) {
      throw new Error(`The signed-out page ${path} did not serve the expected source offer and page content.`);
    }
  }
  const response = await requestRoute('/api/billing/web/currency');
  const expected = sourceArchiveLinkHeader(url);
  if (response.status !== 200 || response.headers.get('link') !== expected
    || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel();
    throw new Error('The signed-out production API did not advertise the expected source offer.');
  }
  const data = JSON.parse((await readBounded(response, 16 * 1024)).toString('utf8'));
  if (typeof data?.currency !== 'string') throw new Error('The source offer smoke URL did not return the public API response.');

  const files = expectedSourceFiles(revision);
  async function checkText(path, trackedPath = `public${path}`) {
    const document = await requestRoute(path);
    if (document.status !== 200 || /^text\/html\b/i.test(document.headers.get('content-type') || '')) {
      await document.body?.cancel();
      throw new Error(`The signed-out license document ${path} was unavailable.`);
    }
    const bytes = await readBounded(document, 1024 * 1024);
    const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (blob !== files.get(trackedPath)?.id) throw new Error(`The signed-out license document ${path} differed from the release commit.`);
    return bytes.toString('utf8');
  }
  await checkText(applicationLicensePath, 'LICENSE');
  const paths = thirdPartyLicensePaths(await checkText(thirdPartyNoticePath));
  const trackedNotices = [...files.keys()].filter(path => path.startsWith('public/third-party-licenses/'));
  if (!paths.length || paths.length !== trackedNotices.length) {
    throw new Error('The signed-out notice index did not list all license texts.');
  }
  for (const path of paths) await checkText(path);
  await checkPublicSourceArchive({ repository, revision, request });
}
