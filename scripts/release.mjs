#!/usr/bin/env node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { configuredSourceArchiveUrl } from '../lib/domain/sourceArchive.ts';
import { buildEnvironment, checkConfigs, checkLiveIdentity, checkMigrationHistory, evidenceFile, git, readConfig, requireClean, reviewNames, servedPublicConfig, servedRevision, sourceFingerprint, supabaseProjectRef, validateEvidence } from './lib/release.mjs';
import { checkPublicSourceArchive, smokePublicSourceOffer } from './lib/source-offer.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
process.chdir(root);
const [command, ...args] = process.argv.slice(2);
const workersBuild = process.env.WORKERS_CI === '1' || Boolean(process.env.WORKERS_CI_COMMIT_SHA);
function run(executable, argv, env = process.env) {
  const result = spawnSync(executable, argv, { stdio: 'inherit', env });
  if (result.error || result.status !== 0) throw new Error(`${executable} failed (${result.error?.code || result.status || result.signal}); release stopped.`);
}
function configs() {
  const prod = readConfig('wrangler.jsonc'), preview = readConfig('wrangler.staging.jsonc');
  checkConfigs(prod, preview);
  return { production: prod, preview };
}
function baseSha(ref = process.env.RELEASE_BASE_SHA || 'origin/main') {
  const sha = git(['rev-parse', '--verify', `${ref}^{commit}`]);
  git(['merge-base', '--is-ancestor', sha, 'HEAD']);
  return sha;
}
function verify(merged = false) {
  requireClean();
  configs();
  if (!existsSync(evidenceFile)) throw new Error('Missing release/qualification.json. Follow docs/releasing.md; release:prepare creates a pending record.');
  const record = JSON.parse(readFileSync(evidenceFile, 'utf8'));
  const baseCommit = baseSha(merged ? record.baseCommit : undefined);
  checkMigrationHistory(baseCommit);
  git(['merge-base', '--is-ancestor', record.sourceCommit, 'HEAD']);
  const previewFingerprint = /^[0-9a-f]{40}$/.test(record.previewSourceCommit || '') ? sourceFingerprint(record.previewSourceCommit) : null;
  validateEvidence(record, { fingerprint: sourceFingerprint(), baseCommit, previewFingerprint });
  if (sourceFingerprint(record.sourceCommit) !== record.sourceTree) throw new Error('Recorded source commit does not match the reviewed source tree.');
  console.log('Release evidence matches the committed candidate. CI checks and the referenced evidence must also pass.');
}
function activePreviewVersion() {
  const result = spawnSync('pnpm', ['exec', 'wrangler', 'deployments', 'status', '--config', 'wrangler.staging.jsonc', '--json'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Could not read the preview deployment (wrangler deployments status).');
  const versions = JSON.parse(result.stdout).versions ?? [];
  if (versions.length !== 1 || versions[0].percentage !== 100) throw new Error('Preview must serve one Worker version at 100%.');
  return versions[0].version_id;
}
/** Binds the record to the preview that is qualified: the active version (read before and after) and
 * the commit that version reports serving must be this candidate's source tree. Run it before and
 * after preview qualification; a changed version means requalifying. */
async function attestPreview() {
  if (!existsSync(evidenceFile)) throw new Error('Run release:prepare first.');
  const record = JSON.parse(readFileSync(evidenceFile, 'utf8'));
  const before = activePreviewVersion();
  const origin = configs().preview.vars.NUXT_PUBLIC_WEB_ORIGIN;
  const response = await fetch(`${origin}/login?release-attest=${Date.now()}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });
  const revision = response.ok ? servedRevision(await response.text()) : null;
  if (!revision) throw new Error('Preview did not report its build revision.');
  if (activePreviewVersion() !== before) throw new Error('Preview changed during attestation; hold dev pushes and retry.');
  if (record.previewVersion && record.previewVersion !== before) throw new Error('Preview changed since the last attestation; requalify, then run release:prepare again.');
  if (sourceFingerprint(revision) !== record.sourceTree) throw new Error(`Preview serves ${revision.slice(0, 12)}, not this candidate's source tree.`);
  Object.assign(record, { previewVersion: before, previewSourceCommit: revision, previewAttestedAt: new Date().toISOString() });
  writeFileSync(evidenceFile, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Preview version ${before} serves ${revision.slice(0, 12)}, matching this candidate.`);
}
/** Live configuration of one environment: Worker secret names for what it enables, and the identity its
 * deployed page serves. Prints names and the public project ref only. */
async function liveConfig(environment) {
  const config = configs()[environment];
  const configFile = environment === 'production' ? 'wrangler.jsonc' : 'wrangler.staging.jsonc';
  const listed = spawnSync('pnpm', ['exec', 'wrangler', 'secret', 'list', '--config', configFile, '--format', 'json'], { encoding: 'utf8' });
  if (listed.status !== 0) throw new Error(`Could not list ${environment} Worker secrets (wrangler secret list).`);
  const secretNames = JSON.parse(listed.stdout.slice(listed.stdout.indexOf('['))).map(secret => secret.name);
  const origin = config.vars.NUXT_PUBLIC_WEB_ORIGIN;
  const response = await fetch(`${origin}/login?release-config=${Date.now()}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });
  const served = servedPublicConfig(response.ok ? await response.text() : '');
  const problems = checkLiveIdentity(environment, config.vars, served, secretNames);
  console.log(`${environment}: ${secretNames.length} Worker secrets; serves app env ${served.appEnv ?? 'unknown'}, Supabase project ${supabaseProjectRef(served.supabaseUrl) ?? 'unknown'}.`);
  if (problems.length) throw new Error(`${environment} live configuration:\n- ${problems.join('\n- ')}`);
  console.log(`${environment} live configuration passed. Dashboard-only settings still follow docs/releasing.md One-Time Setup.`);
}
async function build(environment, checkArchive) {
  if (!['production', 'preview'].includes(environment)) throw new Error('Choose production or preview.');
  const config = configs()[environment];
  const temporary = mkdtempSync(join(tmpdir(), 'amd-release-build-'));
  const emptyEnv = join(temporary, 'empty.env');
  writeFileSync(emptyEnv, '');
  try {
    const revision = git(['rev-parse', 'HEAD']);
    const env = buildEnvironment(process.env, config, revision, environment);
    const repository = env.NUXT_PUBLIC_SOURCE_OFFER_REPOSITORY || '';
    const offer = configuredSourceArchiveUrl(repository, revision, environment === 'production');
    if (offer) requireClean(revision);
    if (checkArchive) {
      if (workersBuild && env.WORKERS_CI_COMMIT_SHA !== revision) {
        throw new Error('The checkout differs from the Workers build commit.');
      }
      await checkPublicSourceArchive({ repository, revision });
      requireClean(revision);
    }
    run(process.execPath, ['--max-old-space-size=3072', 'node_modules/nuxt/bin/nuxt.mjs', 'build', '--dotenv', emptyEnv], env);
    if (offer) requireClean(revision);
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}

try {
  if (command === 'prepare') {
    if (args.length > 1 || (args[0] && !['android', 'ios', 'android,ios'].includes(args[0]))) throw new Error('Usage: pnpm release:prepare [android|ios|android,ios]');
    requireClean();
    const baseCommit = baseSha();
    const targets = ['web', ...(args[0]?.split(',') || [])];
    const record = { schemaVersion: 1, sourceCommit: git(['rev-parse', 'HEAD']), sourceTree: sourceFingerprint(), baseCommit,
      preparedAt: new Date().toISOString(), targets, previewVersion: '', previewSourceCommit: '', rollbackVersion: '',
      blockers: ['Complete the pending qualification reviews.'], reviews: Object.fromEntries(
        [...reviewNames, ...targets.filter(target => target !== 'web')].map(name => [name, { status: 'pending', reviewer: '', evidence: '', summary: '' }])) };
    mkdirSync('release', { recursive: true });
    writeFileSync(evidenceFile, `${JSON.stringify(record, null, 2)}\n`);
    console.log(`Created pending ${evidenceFile}. Complete actual checks, retain private evidence, then commit this record. It does not certify readiness.`);
  } else if (command === 'attest-preview') {
    if (args.length) throw new Error('attest-preview takes no arguments.');
    await attestPreview();
  } else if (command === 'verify') {
    if (args.length) throw new Error('verify takes no arguments.');
    verify();
  } else if (command === 'config' && args[0] === '--live') {
    if (args.length !== 2 || !['production', 'preview'].includes(args[1])) throw new Error('Usage: pnpm release:config --live <production|preview>');
    await liveConfig(args[1]);
  } else if (command === 'config') {
    if (args.length) throw new Error('config takes no arguments (or --live <production|preview>).');
    configs();
    console.log('Deployment configuration boundaries passed. Live secrets, bindings, plans and provider controls still need operational qualification.');
  } else if (command === 'check') {
    if (args.length) throw new Error('Release checks do not accept bypass flags.');
    requireClean();
    configs();
    checkMigrationHistory(baseSha());
    run('pnpm', ['-s', 'gate', '--release']);
    // Security/privacy already includes account-data, billing, Life Setup and notifications.
    for (const script of ['test:security-privacy', 'test:media-upload', 'test:cloudflare-resources', 'test:source-offer']) run('pnpm', ['-s', script]);
    run('pnpm', ['audit', '--prod', '--audit-level', 'high']);
    console.log('Automated release checks passed. Complete release:verify and the CI secret scan before merging.');
  } else if (command === 'source-check' || command === 'smoke-source') {
    if (args.length) throw new Error('Run from the exact production release checkout without arguments.');
    const revision = git(['rev-parse', 'HEAD']);
    requireClean(revision);
    const config = configs().production;
    const env = buildEnvironment(process.env, config, revision, 'production');
    const source = { repository: env.NUXT_PUBLIC_SOURCE_OFFER_REPOSITORY || '', revision };
    if (command === 'source-check') await checkPublicSourceArchive(source);
    else await smokePublicSourceOffer({ ...source, origin: config.vars.NUXT_PUBLIC_WEB_ORIGIN });
    requireClean(revision);
    console.log('Signed-out source offer matches the production release commit.');
  } else if (command === 'build' || command === 'deploy') {
    if (args.length !== 1) throw new Error('Choose production or preview.');
    const environment = args[0];
    if (!['production', 'preview'].includes(environment)) throw new Error('Choose production or preview.');
    if (command === 'deploy' && environment === 'production') {
      const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
      if (branch !== 'main' && !(branch === 'HEAD' && process.env.WORKERS_CI_BRANCH === 'main')) throw new Error('Production deploys must run from main.');
      verify(true);
    }
    await build(environment, environment === 'production' && (command === 'deploy' || workersBuild));
    if (command === 'deploy') run('pnpm', ['exec', 'wrangler', 'deploy', '--config', environment === 'production' ? 'wrangler.jsonc' : 'wrangler.staging.jsonc']);
  } else {
    console.log('Usage: node scripts/release.mjs prepare [android|ios|android,ios] | attest-preview | config [--live <production|preview>] | check | verify | source-check | smoke-source | build <production|preview> | deploy <production|preview>');
    if (command && !['-h', '--help'].includes(command)) process.exitCode = 2;
  }
} catch (error) { console.error(`Release blocked: ${error.message}`); process.exitCode = 1; }
