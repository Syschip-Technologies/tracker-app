import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';

export const evidenceFile = 'release/qualification.json';
export const reviewNames = ['security', 'preview', 'operations', 'performance'];

export function git(args, cwd = process.cwd()) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function requireClean(revision) {
  if (git(['status', '--porcelain', '--untracked-files=normal'])) throw new Error('Use a clean, committed release checkout. Preserve unrelated work in its current checkout.');
  if (revision && git(['rev-parse', 'HEAD']) !== revision) throw new Error('The checkout changed during the source offer build. Build again from the intended commit.');
}

export function sourceFingerprint(ref = 'HEAD', cwd = process.cwd()) {
  // Exclude only the attestation itself, avoiding a self-referential commit hash.
  const tree = git(['ls-tree', '-rz', '--full-tree', ref], cwd).split('\0')
    .filter(entry => entry && entry.slice(entry.indexOf('\t') + 1) !== evidenceFile).join('\0');
  return createHash('sha256').update(tree).digest('hex');
}

export function checkMigrationHistory(baseCommit, cwd = process.cwd()) {
  const changed = git(['diff', '--name-only', '--diff-filter=DMRT', '--no-renames', baseCommit, 'HEAD', '--', 'server/db/migrations/'], cwd);
  if (changed) throw new Error(`Previously committed migrations were changed or removed; add a new migration instead:\n${changed}`);
}

export function readConfig(file) {
  const result = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'));
  if (result.error) throw new Error(`Invalid JSONC: ${file}`);
  return result.config;
}

export function checkConfigs(prod, preview) {
  const fail = message => { throw new Error(`Deployment configuration: ${message}`); };
  for (const [config, env, origin] of [[prod, 'production', 'https://allmydays.co'], [preview, 'preview', 'https://preview.allmydays.co']]) {
    if (config.vars?.NUXT_PUBLIC_APP_ENV !== env || config.vars?.NUXT_PUBLIC_WEB_ORIGIN !== origin) fail(`${env} identity/origin mismatch`);
    if (config.main !== '.output/server/index.mjs' || config.assets?.directory !== '.output/public') fail(`${env} build output mismatch`);
    if (config.limits?.cpu_ms !== 30000) fail(`${env} must retain the reviewed 30-second CPU budget`);
    if (config.placement?.mode !== 'smart') fail(`${env} must keep Smart Placement next to D1`);
    // Preview may persist request logs (no real users; webhook diagnosis). Production must not.
    if ((env === 'production' && config.observability?.logs?.invocation_logs !== false) || config.observability?.traces?.enabled !== false) fail(`${env} must disable automatic request logs/traces`);
    if (config.observability?.enabled !== true || config.observability?.logs?.enabled !== true) fail(`${env} error logs must be enabled`);
    if (JSON.stringify([...(config.triggers?.crons || [])].sort()) !== JSON.stringify(['* * * * *', '0 * * * *'])) fail(`${env} cron configuration mismatch`);
    for (const [key, value] of Object.entries(config.vars || {})) {
      if (/TOKEN|PASSWORD|PRIVATE_KEY|SECRET|SERVICE_ROLE|GEMINI_API_KEY/.test(key)) fail(`${key} belongs in secret storage, not vars`);
      if (/(?:ENABLED|ATTESTED|ENFORCEMENT)$/.test(key) && !['true', 'false'].includes(value)) fail(`${key} must be an explicit boolean string`);
    }
  }
  if (prod.name === preview.name || prod.compatibility_date !== preview.compatibility_date
      || JSON.stringify(prod.compatibility_flags) !== JSON.stringify(preview.compatibility_flags)) fail('Worker identities or compatibility settings are inconsistent');
  for (const [section, expected, identity] of [
    ['d1_databases', ['DB'], 'database_id'], ['kv_namespaces', ['CACHE', 'KV'], 'id'], ['r2_buckets', ['BLOB'], 'bucket_name'],
    ['ratelimits', ['RATE_LIMIT_ACCOUNT', 'RATE_LIMIT_AI', 'RATE_LIMIT_PUBLIC', 'RATE_LIMIT_QR_INVALID', 'RATE_LIMIT_SEARCH', 'RATE_LIMIT_SENTRY', 'RATE_LIMIT_UPLOAD'], 'namespace_id'],
  ]) {
    const key = section === 'ratelimits' ? 'name' : 'binding';
    const a = prod[section] || [], b = preview[section] || [];
    for (const list of [a, b]) {
      if (JSON.stringify(list.map(item => item[key]).sort()) !== JSON.stringify(expected)) fail(`${section} bindings missing or duplicated`);
      if (list.some(item => typeof item[identity] !== 'string' || !item[identity])) fail(`${section} missing resource identity`);
      if (new Set(list.map(item => item[identity])).size !== list.length) fail(`${section} reuses resource identities`);
    }
    if (a.some(item => b.some(other => other[identity] === item[identity]))) fail(`${section} shares preview/production resources`);
    if (section === 'ratelimits' && a.some(item => JSON.stringify(item.simple) !== JSON.stringify(b.find(other => other.name === item.name).simple))) fail('rate limits differ between environments');
  }
  for (const [env, config] of [['production', prod], ['preview', preview]]) {
    const emailBinding = (config.send_email || []).find(item => item.name === 'EMAIL');
    if (!emailBinding) fail(`${env} is missing the EMAIL send binding`);
    // The binding may only send from our own sender addresses; every configured sender must be allowed.
    const allowedSenders = emailBinding.allowed_sender_addresses || [];
    if (!allowedSenders.length) fail(`${env} EMAIL binding must restrict allowed_sender_addresses`);
    for (const name of ['EMAIL_FROM_AUTH', 'EMAIL_FROM_BILLING']) {
      const address = String(config.vars?.[name] || '').match(/<([^>]+)>/)?.[1] || String(config.vars?.[name] || '');
      if (address && !allowedSenders.includes(address)) fail(`${env} ${name} is not an allowed sender of the EMAIL binding`);
    }
    if (config.vars?.NUXT_EMAIL_ENABLED === 'true' && !['EMAIL_FROM_AUTH', 'EMAIL_FROM_BILLING'].every(name => config.vars[name])) fail(`${env} email is enabled without sender addresses`);
  }
  if (prod.vars.NUXT_BILLING_ENVIRONMENT !== 'production' || prod.vars.NUXT_BILLING_QUOTA_ENFORCEMENT !== 'true') fail('production billing identity/quota enforcement must be explicit');
  for (const name of ['NUXT_BILLING_ENABLED', 'NUXT_BILLING_WEB_ENABLED', 'NUXT_BILLING_APPLE_ENABLED',
    'NUXT_BILLING_GOOGLE_ENABLED', 'NUXT_REMINDERS_ENABLED', 'NUXT_STORY_LIFE_SETUP_ENABLED',
    'NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED', 'NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED',
    'NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED', 'NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED', 'NUXT_PUBLIC_ANALYTICS_ENABLED', 'NUXT_EMAIL_ENABLED',
    'NUXT_PUBLIC_AUTH_APPLE_ENABLED', 'NUXT_REMINDERS_RICH_MEDIA_ENABLED']) {
    if (!['true', 'false'].includes(prod.vars[name])) fail(`production ${name} must be explicit`);
  }
  if (prod.vars.NUXT_STORY_LIFE_SETUP_ENABLED === 'true' && prod.vars.NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED !== 'true') fail('Life Setup needs provider attestation');
  if (prod.vars.NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED === 'true' && prod.vars.NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED !== 'true') fail('export UI requires export admission');
  if (['NUXT_BILLING_WEB_ENABLED', 'NUXT_BILLING_APPLE_ENABLED', 'NUXT_BILLING_GOOGLE_ENABLED']
    .some(key => prod.vars[key] === 'true') && prod.vars.NUXT_BILLING_ENABLED !== 'true') fail('payment providers require billing enabled');
  for (const [env, config] of [['production', prod], ['preview', preview]]) {
    // The project is repository-owned; its publishable key stays a build input (a committed JWT trips the secret scan).
    if ('SUPABASE_URL' in config.vars && !supabaseProjectRef(config.vars.SUPABASE_URL)) fail(`${env} SUPABASE_URL must be https://<ref>.supabase.co`);
    if ('SUPABASE_KEY' in config.vars) fail(`${env} SUPABASE_KEY belongs in the build settings, not Wrangler vars`);
    for (const [flag, names] of featureVars) {
      const missing = config.vars[flag] === 'true' ? names.filter(name => !config.vars[name]) : [];
      if (missing.length) fail(`${env} ${flag} needs vars ${missing.join(', ')}`);
    }
  }
  if (prod.vars.SUPABASE_URL && prod.vars.SUPABASE_URL === preview.vars.SUPABASE_URL) fail('production and preview share a Supabase project');
}

// Public, non-secret settings an enabled feature cannot run without.
const featureVars = [
  ['NUXT_REMINDERS_ENABLED', ['FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL']],
  ['NUXT_BILLING_ENABLED', ['REVENUECAT_PROJECT_ID']],
  ['NUXT_BILLING_WEB_ENABLED', ['REVENUECAT_EXTERNAL_APP_ID']],
  ['NUXT_PUBLIC_AUTH_APPLE_ENABLED', ['APPLE_TEAM_ID']],
];

export const supabaseProjectRef = url => /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(url || '')?.[1] ?? null;

/** Worker secret names each environment needs for what its vars enable. Owners: the readers named per line. */
export function requiredWorkerSecrets(environment, vars) {
  const on = name => vars[name] === 'true';
  const names = [
    'MEDIA_UPLOAD_SESSION_SECRET', // phone/QR upload capabilities (mediaUploadSession)
    'MEDIA_ACCESS_SIGNING_SECRET', // native photo/video URLs (mediaAccess.ts)
    ...(on('NUXT_EMAIL_ENABLED') ? ['SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET'] : []),
    ...(on('NUXT_PUBLIC_AUTH_APPLE_ENABLED') ? ['APPLE_SIGN_IN_KEY_ID', 'APPLE_SIGN_IN_PRIVATE_KEY', 'APPLE_CREDENTIAL_ENCRYPTION_KEY'] : []),
    ...(on('NUXT_REMINDERS_ENABLED') ? ['FCM_PRIVATE_KEY'] : []),
    ...(on('NUXT_REMINDERS_ENABLED') && on('NUXT_REMINDERS_RICH_MEDIA_ENABLED') ? ['REMINDER_MEDIA_SIGNING_SECRET'] : []),
    ...(on('NUXT_STORY_LIFE_SETUP_ENABLED') ? ['NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY'] : []),
    ...(on('NUXT_BILLING_ENABLED') ? ['BILLING_OPERATIONS_SECRET', 'REVENUECAT_SECRET_KEY'] : []),
    // Store purchases arrive through revenuecat.post.ts: bearer always, signature too on production.
    ...(on('NUXT_BILLING_APPLE_ENABLED') || on('NUXT_BILLING_GOOGLE_ENABLED') ? ['REVENUECAT_WEBHOOK_AUTH_SECRET',
      ...(environment === 'production' ? ['REVENUECAT_WEBHOOK_SECRET'] : [])] : []),
    // Web checkout (billingConfig.ts, Razorpay). Plan ids are stored as secrets too, so test and
    // live modes switch with the keys.
    ...(on('NUXT_BILLING_WEB_ENABLED') ? ['REVENUECAT_EXTERNAL_SECRET_API_KEY', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET',
      // One plan per web currency (lib/domain/webBilling.ts WEB_PRICES) and cadence.
      ...['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD'].flatMap(currency => [`RAZORPAY_PLAN_${currency}_MONTHLY`, `RAZORPAY_PLAN_${currency}_ANNUAL`])] : []),
    // Operator diagnostics/retry for both; deletion also needs the admin key and proof binding (accountDeletionSecurity.ts).
    ...(on('NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED') || on('NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED') ? ['ACCOUNT_DATA_OPERATIONS_SECRET'] : []),
    ...(on('NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED') ? ['SUPABASE_SERVICE_ROLE_KEY', 'ACCOUNT_DELETION_HMAC_SECRET'] : []),
  ];
  return [...new Set(names)].sort();
}

/** Public identity a deployed page reports in `window.__NUXT__.config`. Read with patterns, never evaluated. */
export function servedPublicConfig(html) {
  const config = /window\.__NUXT__\.config=(\{.*?)<\/script>/s.exec(html)?.[1] ?? '';
  const field = pattern => pattern.exec(config)?.[1] ?? null;
  return {
    appEnv: field(/\bappEnv:"([^"]*)"/), webOrigin: field(/\bwebOrigin:"([^"]*)"/),
    sentryDsn: field(/\bsentry:\{dsn:"([^"]*)"/), supabaseUrl: field(/\bsupabase:\{url:"([^"]*)"/), supabaseKey: field(/\bsupabase:\{url:"[^"]*",key:"([^"]*)"/),
  };
}

/** Problems with a deployed environment's identity (names only, never values). */
export function checkLiveIdentity(environment, vars, served, secretNames) {
  const problems = [];
  const missing = requiredWorkerSecrets(environment, vars).filter(name => !secretNames.includes(name));
  if (missing.length) problems.push(`missing Worker secrets: ${missing.join(', ')}`);
  if (!vars.SUPABASE_URL) problems.push('SUPABASE_URL is not declared in the Wrangler vars');
  if (served.appEnv !== environment) problems.push(`served appEnv is ${served.appEnv ?? 'missing'}`);
  if (served.webOrigin !== vars.NUXT_PUBLIC_WEB_ORIGIN) problems.push('served web origin differs from the config');
  if (served.supabaseUrl !== vars.SUPABASE_URL) problems.push('served Supabase project differs from the config (rebuild from the release wrapper)');
  if (!served.supabaseKey) problems.push('served page has no Supabase key');
  // A legacy anon JWT names its project; a publishable key does not.
  const keyRef = /^eyJ/.test(served.supabaseKey || '') ? (() => { try { return JSON.parse(Buffer.from(served.supabaseKey.split('.')[1], 'base64url')).ref; } catch { return null; } })() : undefined;
  if (keyRef !== undefined && keyRef !== supabaseProjectRef(served.supabaseUrl)) problems.push('served Supabase key belongs to another project');
  if (environment === 'production' && !served.sentryDsn) problems.push('production serves no Sentry DSN');
  // The T0053 payment gateway test (server/utils/billing/gatewayTest.ts) is preview-only: production
  // must hold none of its settings, as vars or secrets (names only).
  const gatewayTest = [...Object.keys(vars || {}), ...secretNames].filter(name => name.startsWith('GATEWAY_TEST_'));
  if (environment === 'production' && gatewayTest.length) problems.push(`production must not set the gateway test: ${[...new Set(gatewayTest)].join(', ')}`);
  return problems;
}

// Public values the release wrapper itself controls; shell copies are discarded.
const wrapperOwnedPublic = ['NUXT_PUBLIC_APP_TARGET', 'NUXT_PUBLIC_MOBILE_API_ORIGIN',
  'NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL', 'NUXT_PUBLIC_RELEASE'];
// Build inputs Wrangler vars do not own: the Supabase pair and any NUXT_PUBLIC_* set in the build settings
// (owner, 2026-10-14: build variables are set deliberately, so no per-name allowlist). They reach the build
// only when RELEASE_BUILD_ENVIRONMENT names the target, so a dev shell's values never ship by accident.
export const isBuildSuppliedInput = key => key === 'SUPABASE_URL' || key === 'SUPABASE_KEY'
  || (key.startsWith('NUXT_PUBLIC_') && !wrapperOwnedPublic.includes(key));

export function buildEnvironment(source, config, revision, environment) {
  const supplied = Object.keys(source).filter(key => isBuildSuppliedInput(key) && source[key] && !(key in (config.vars || {})));
  if (supplied.length && source.RELEASE_BUILD_ENVIRONMENT !== environment) {
    throw new Error(`Build inputs ${supplied.join(', ')} are set but RELEASE_BUILD_ENVIRONMENT is not '${environment}'. `
      + 'Set it in the target environment\'s build settings (or a fresh shell) to confirm these values belong to that environment.');
  }
  const env = Object.fromEntries(Object.entries(source).filter(([key]) =>
    ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'TZ', 'TMPDIR', 'TMP', 'TEMP', 'CI', 'XDG_CACHE_HOME',
      'SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT', 'SENTRY_DIST',
      'NUXT_ENABLE_SENTRY_CLIENT_SOURCEMAPS', 'NUXT_WORKSPACE_DIR', 'JITI_FS_CACHE', 'JITI_CACHE', 'WORKERS_CI', 'WORKERS_CI_COMMIT_SHA'].includes(key)
      || key.startsWith('LC_') || supplied.includes(key)));
  // Source-controlled environment identity wins over the caller's dev shell.
  return { ...env, ...config.vars, NODE_ENV: 'production', NUXT_PUBLIC_APP_TARGET: 'web',
    NUXT_PUBLIC_MOBILE_API_ORIGIN: '', NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL: config.vars.NUXT_PUBLIC_WEB_ORIGIN,
    SENTRY_RELEASE: revision, NUXT_PUBLIC_RELEASE: revision };
}

/** The commit a deployed app reports in its page payload (Sentry release, set from WORKERS_CI_COMMIT_SHA). */
export function servedRevision(html) {
  return /["']?release["']?\s*:\s*"([0-9a-f]{40})"/.exec(html)?.[1] ?? null;
}

/** `previewFingerprint` is the source fingerprint of `record.previewSourceCommit`, the commit preview attested it serves. */
export function validateEvidence(record, { fingerprint, baseCommit, previewFingerprint, now = Date.now() }) {
  if (!/^[0-9a-f]{40}$/.test(record.sourceCommit || '') || !/^[0-9a-f]{40}$/.test(record.baseCommit || '')) throw new Error('Release source/base must be full commit IDs.');
  if (record.schemaVersion !== 1 || record.sourceTree !== fingerprint || record.baseCommit !== baseCommit) throw new Error('Release evidence is missing or stale for this source tree/base. Run release:prepare again after changes.');
  const age = now - Date.parse(record.preparedAt);
  if (!Number.isFinite(age) || age < -300000 || age > 7 * 86400000) throw new Error('Release evidence must be prepared within the last seven days.');
  if (!Array.isArray(record.blockers) || record.blockers.length) throw new Error('Resolve every recorded release blocker.');
  if (!Array.isArray(record.targets) || !record.targets.includes('web')
      || record.targets.some(target => !['web', 'android', 'ios'].includes(target))) throw new Error('Release targets must include web and optionally android/ios.');
  for (const name of [...reviewNames, ...record.targets.filter(target => target !== 'web')]) {
    const review = record.reviews?.[name];
    if (review?.status !== 'passed' || !review.reviewer?.trim() || !review.evidence?.trim() || !review.summary?.trim()) {
      throw new Error(`Missing completed ${name} qualification with reviewer, evidence reference, and conclusion.`);
    }
  }
  if (!record.rollbackVersion?.trim()) throw new Error('Record the rollback Worker version ID (or a documented first-deploy recovery reference).');
  // A non-empty ID is not evidence: preview must have been attested as serving this source tree.
  if (!/^[0-9a-f-]{36}$/.test(record.previewVersion || '') || !/^[0-9a-f]{40}$/.test(record.previewSourceCommit || '')
      || previewFingerprint !== record.sourceTree) {
    throw new Error('Preview is not attested as serving this candidate. Run release:attest-preview against the qualified preview.');
  }
}
