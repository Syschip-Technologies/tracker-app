import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { buildEnvironment, checkConfigs, checkLiveIdentity, readConfig, requiredWorkerSecrets, reviewNames, servedPublicConfig, servedRevision, sourceFingerprint, validateEvidence } from '../scripts/lib/release.mjs';

test('production build identity overrides a dev shell without inheriting server credentials', () => {
  const env = buildEnvironment({ PATH: '/bin', HOME: '/home/example', SUPABASE_URL: 'https://example.supabase.co',
    NUXT_PUBLIC_APP_ENV: 'development', NUXT_PUBLIC_WEB_ORIGIN: 'http://localhost:3000',
    NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL: 'http://localhost:3101', NUXT_PUBLIC_APP_TARGET: 'capacitor',
    SUPABASE_SERVICE_ROLE_KEY: 'secret', CLOUDFLARE_API_TOKEN: 'secret', ACCOUNT_DELETION_HMAC_SECRET: 'secret',
    NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY: 'secret', FCM_PRIVATE_KEY: 'secret', GH_TOKEN: 'secret',
    RELEASE_BUILD_ENVIRONMENT: 'production' },
  { vars: { NUXT_PUBLIC_APP_ENV: 'production', NUXT_PUBLIC_WEB_ORIGIN: 'https://allmydays.co', NUXT_STORY_LIFE_SETUP_ENABLED: 'false' } }, 'abc123', 'production');
  assert.equal(env.NUXT_PUBLIC_APP_ENV, 'production');
  assert.equal(env.NUXT_PUBLIC_APP_TARGET, 'web');
  assert.equal(env.NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL, 'https://allmydays.co');
  assert.equal(env.SENTRY_RELEASE, 'abc123');
  assert.equal(env.SUPABASE_URL, 'https://example.supabase.co');
  assert.ok(!Object.values(env).includes('secret'));
});

test('release builds refuse unconfirmed or unrecognized public build inputs', () => {
  const config = { vars: { NUXT_PUBLIC_APP_ENV: 'production', NUXT_PUBLIC_WEB_ORIGIN: 'https://allmydays.co' } };
  assert.throws(() => buildEnvironment({ NUXT_PUBLIC_POSTHOG_KEY: 'phc_preview' }, config, 'abc', 'production'), /RELEASE_BUILD_ENVIRONMENT/);
  assert.throws(() => buildEnvironment({ NUXT_PUBLIC_POSTHOG_KEY: 'k', RELEASE_BUILD_ENVIRONMENT: 'preview' }, config, 'abc', 'production'), /RELEASE_BUILD_ENVIRONMENT/);
  assert.throws(() => buildEnvironment({ NUXT_PUBLIC_STALE_FLAG: '1' }, config, 'abc', 'production'), /RELEASE_BUILD_ENVIRONMENT/);
  assert.equal(buildEnvironment({ NUXT_PUBLIC_NEW_FLAG: '1', RELEASE_BUILD_ENVIRONMENT: 'production' }, config, 'abc', 'production').NUXT_PUBLIC_NEW_FLAG, '1');
  const env = buildEnvironment({ NUXT_PUBLIC_POSTHOG_KEY: 'k', RELEASE_BUILD_ENVIRONMENT: 'production', NUXT_PUBLIC_APP_ENV: 'development' }, config, 'abc', 'production');
  assert.equal(env.NUXT_PUBLIC_POSTHOG_KEY, 'k');
  assert.equal(env.NUXT_PUBLIC_APP_ENV, 'production');
});

test('configuration permits intended rollout differences but rejects resource sharing and unsafe flags', () => {
  const prod = readConfig('wrangler.jsonc'), preview = readConfig('wrangler.staging.jsonc');
  checkConfigs(prod, preview);
  for (const mutate of [
    p => { p.kv_namespaces[0].id = preview.kv_namespaces[0].id; },
    p => { p.vars.NUXT_PUBLIC_WEB_ORIGIN = 'https://preview.allmydays.co'; },
    p => { p.vars.NUXT_BILLING_QUOTA_ENFORCEMENT = 'false'; },
    p => { p.vars.NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED = 'false'; },
    p => { p.vars.ACCOUNT_DELETION_HMAC_SECRET = 'secret'; },
    p => { p.observability.logs.invocation_logs = true; },
    p => { p.ratelimits.pop(); },
    p => { delete p.placement; },
    p => { p.vars.SUPABASE_URL = preview.vars.SUPABASE_URL; },
    p => { p.vars.SUPABASE_URL = 'https://example.com'; },
    p => { p.vars.SUPABASE_KEY = 'eyJ.public.key'; },
    p => { delete p.vars.FCM_PROJECT_ID; },
    p => { delete p.vars.NUXT_PUBLIC_AUTH_APPLE_ENABLED; },
  ]) {
    const changed = structuredClone(prod);
    mutate(changed);
    assert.throws(() => checkConfigs(changed, preview));
  }
});

test('evidence must be complete, current, and bound to the candidate and production base', () => {
  const now = Date.now();
  const record = { schemaVersion: 1, sourceCommit: 'a'.repeat(40), sourceTree: 'fingerprint', baseCommit: 'b'.repeat(40),
    preparedAt: new Date(now).toISOString(), targets: ['web'], blockers: [], previewVersion: '77cb1786-e28c-457f-b3e9-0cd8fe335ef4',
    previewSourceCommit: 'c'.repeat(40), rollbackVersion: 'old-id',
    reviews: Object.fromEntries(reviewNames.map(name => [name, { status: 'passed', reviewer: 'agent', evidence: 'restricted/report', summary: 'Reviewed; no blocking findings.' }])) };
  const expected = { fingerprint: 'fingerprint', baseCommit: record.baseCommit, previewFingerprint: 'fingerprint', now };
  validateEvidence(record, expected);
  assert.throws(() => validateEvidence(record, { ...expected, fingerprint: 'different' }));
  assert.throws(() => validateEvidence(record, { ...expected, baseCommit: 'c'.repeat(40) }));
  assert.throws(() => validateEvidence(record, { ...expected, now: now + 8 * 86400000 }));
  assert.throws(() => validateEvidence({ ...record, blockers: ['IDOR'] }, expected));
  assert.throws(() => validateEvidence({ ...record, targets: ['web', 'android'] }, expected));
  const incomplete = structuredClone(record);
  incomplete.reviews.security.status = 'pending';
  assert.throws(() => validateEvidence(incomplete, expected));
  // Preview evidence must be attested to this tree, not just a non-empty ID.
  assert.throws(() => validateEvidence(record, { ...expected, previewFingerprint: 'other-tree' }), /attest/);
  assert.throws(() => validateEvidence({ ...record, previewVersion: 'preview-id' }, expected), /attest/);
  assert.throws(() => validateEvidence({ ...record, previewSourceCommit: '' }, { ...expected, previewFingerprint: null }), /attest/);
});

test('the served revision is read from the page payload', () => {
  const sha = 'a'.repeat(40);
  assert.equal(servedRevision(`<script>window.__NUXT__={config:{public:{sentry:{dsn:"",release:"${sha}",dist:""}}}}</script>`), sha);
  assert.equal(servedRevision(`{"release":"${sha}"}`), sha);
  assert.equal(servedRevision('<html>release:""</html>'), null);
});

test('fingerprint excludes only qualification; source edits invalidate the result', () => {
  const directory = mkdtempSync(join(tmpdir(), 'amd-release-tree-'));
  const git = args => {
    const result = spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    git(['init', '--quiet']);
    // Build an isolated Git tree with plumbing; do not alter the real repo/index.
    const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: directory, input: 'source', encoding: 'utf8' }).stdout.trim();
    const tree = entries => spawnSync('git', ['mktree'], { cwd: directory, input: entries, encoding: 'utf8' }).stdout.trim();
    const plain = tree(`100644 blob ${blob}\tapp.txt\n`);
    const receiptTree = tree(`100644 blob ${blob}\tqualification.json\n`);
    const withReceipt = tree(`100644 blob ${blob}\tapp.txt\n040000 tree ${receiptTree}\trelease\n`);
    const renamed = tree(`100644 blob ${blob}\tdifferent.txt\n`);
    assert.equal(sourceFingerprint(plain, directory), sourceFingerprint(withReceipt, directory));
    assert.notEqual(sourceFingerprint(plain, directory), sourceFingerprint(renamed, directory));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('dev gate skips the build; release gate cannot accept bypasses', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'amd-release-gate-'));
  try {
    const calls = join(temporary, 'calls');
    mkdirSync(join(temporary, 'bin'));
    writeFileSync(join(temporary, 'bin/pnpm'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_GATE_CALLS"\n', { mode: 0o755 });
    const env = { ...process.env, PATH: `${join(temporary, 'bin')}:${process.env.PATH}`, TEST_GATE_CALLS: calls,
      GATE_CACHE_ROOT: join(temporary, 'cache'), NUXT_WORKSPACE_DIR: join(temporary, 'nuxt') };
    const gate = resolve('scripts/gate');
    const dev = spawnSync('bash', [gate, '--dev'], { env, encoding: 'utf8' });
    assert.equal(dev.status, 0, dev.stderr);
    const commands = readFileSync(calls, 'utf8');
    const tasks = commands.trimEnd().split('\n').map(call => call.split(' ')[1]);
    assert.deepEqual(tasks.sort(), ['lint', 'typecheck']);
    for (const flags of [['--release', '--skip-lint'], ['--release', '--skip-typecheck'], ['--release', '--dev'], ['--dev', '--mobile-android']]) {
      assert.equal(spawnSync('bash', [gate, ...flags], { env, encoding: 'utf8' }).status, 2);
    }
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});

test('live configuration requires the secrets each enabled feature reads and the configured served identity', () => {
  const off = Object.fromEntries(Object.entries(readConfig('wrangler.jsonc').vars)
    .map(([key, value]) => [key, /^NUXT_(PUBLIC_)?[A-Z_]+_ENABLED$/.test(key) ? 'false' : value]));
  assert.deepEqual(requiredWorkerSecrets('production', off), ['MEDIA_ACCESS_SIGNING_SECRET', 'MEDIA_UPLOAD_SESSION_SECRET']);
  const all = { ...off, NUXT_BILLING_ENABLED: 'true', NUXT_BILLING_APPLE_ENABLED: 'true', NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED: 'true' };
  for (const name of ['REVENUECAT_WEBHOOK_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'ACCOUNT_DELETION_HMAC_SECRET', 'ACCOUNT_DATA_OPERATIONS_SECRET']) {
    assert.ok(requiredWorkerSecrets('production', all).includes(name), name);
  }
  assert.ok(!requiredWorkerSecrets('preview', all).includes('REVENUECAT_WEBHOOK_SECRET'));

  const ref = 'abcdefghijklmnopqrst';
  const anon = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ ref, role: 'anon' })).toString('base64url')}.sig`;
  const vars = { ...off, SUPABASE_URL: `https://${ref}.supabase.co` };
  const page = key => `<script>window.__NUXT__={};window.__NUXT__.config={public:{appEnv:"production",webOrigin:"https://allmydays.co",`
    + `sentry:{dsn:"https://k@o1.ingest.sentry.io/2",release:"x"},supabase:{url:"https://${ref}.supabase.co",key:"${key}",redirect:false}}}</script>`;
  const secrets = requiredWorkerSecrets('production', vars);
  assert.deepEqual(checkLiveIdentity('production', vars, servedPublicConfig(page(anon)), secrets), []);
  assert.deepEqual(checkLiveIdentity('production', vars, servedPublicConfig(page('sb_publishable_key')), secrets), []);
  const problems = checkLiveIdentity('production', { ...vars, SUPABASE_URL: 'https://zzzzzzzzzzzzzzzzzzzz.supabase.co' }, servedPublicConfig(page(anon)), secrets.slice(1));
  assert.equal(problems.length, 2);
  assert.ok(problems.every(problem => !problem.includes(anon)), 'output names problems, never values');
  const foreign = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ ref: 'zzzzzzzzzzzzzzzzzzzz', role: 'anon' })).toString('base64url')}.sig`;
  assert.ok(checkLiveIdentity('production', vars, servedPublicConfig(page(foreign)), secrets).some(p => p.includes('another project')));
  assert.equal(checkLiveIdentity('production', vars, servedPublicConfig(''), secrets).length, 5);
  // T0053 gateway test is preview-only: any GATEWAY_TEST_* var or secret blocks a production release.
  const gateway = checkLiveIdentity('production', vars, servedPublicConfig(page(anon)), [...secrets, 'GATEWAY_TEST_RAZORPAY_KEY_SECRET']);
  assert.deepEqual(gateway, ['production must not set the gateway test: GATEWAY_TEST_RAZORPAY_KEY_SECRET']);
  assert.equal(checkLiveIdentity('production', { ...vars, GATEWAY_TEST_PLAN_USD: 'plan_x' }, servedPublicConfig(page(anon)), secrets).length, 1);
  assert.deepEqual(checkLiveIdentity('preview', vars, { ...servedPublicConfig(page(anon)), appEnv: 'preview' }, [...secrets, 'GATEWAY_TEST_LINK_SECRET']).filter(p => p.includes('gateway')), []);
});
