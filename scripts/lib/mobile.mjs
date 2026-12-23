import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const publicKeys = [
  'SUPABASE_URL', 'SUPABASE_KEY',
  'NUXT_PUBLIC_ANALYTICS_ENABLED', 'NUXT_PUBLIC_POSTHOG_KEY', 'NUXT_PUBLIC_POSTHOG_HOST',
  'NUXT_PUBLIC_ANALYTICS_SOURCES', 'NUXT_PUBLIC_ANALYTICS_MEDIA', 'NUXT_PUBLIC_ANALYTICS_CAMPAIGNS',
  'NUXT_PUBLIC_ANALYTICS_REFERRER_MAP', 'NUXT_PUBLIC_ANALYTICS_PRODUCT_IDS', 'NUXT_PUBLIC_ANALYTICS_OFFERING_IDS',
  'NUXT_PUBLIC_SENTRY_DSN', 'NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED', 'NUXT_PUBLIC_FEEDBACK_FORM_URL', 'NUXT_PUBLIC_AUTH_APPLE_ENABLED',
  'NUXT_PUBLIC_SOURCE_OFFER_REPOSITORY',
  'NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY', 'NUXT_PUBLIC_BILLING_REVENUECAT_ANDROID_KEY',
  'NUXT_BILLING_ENABLED', 'NUXT_BILLING_APPLE_ENABLED', 'NUXT_BILLING_GOOGLE_ENABLED'
];
const processKeys = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'TZ', 'TMPDIR', 'TMP', 'TEMP',
  'CI', 'XDG_CACHE_HOME', 'NUXT_WORKSPACE_DIR', 'JITI_FS_CACHE', 'JITI_CACHE'];

export function mobileInputs(root, environment, source = process.env) {
  // Environment-specific input wins over local development files, then CI/shell wins.
  const env = {};
  for (const file of ['.env', '.env.local', `.env.mobile.${environment}`]) {
    const path = join(root, file);
    if (existsSync(path)) Object.assign(env, parseEnv(readFileSync(path, 'utf8')));
  }
  return { ...env, ...source };
}

function validatePublicAuth(source) {
  let url;
  try { url = new URL(source.SUPABASE_URL || ''); }
  catch { throw new Error('Mobile builds require an HTTPS SUPABASE_URL and a public SUPABASE_KEY.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Mobile builds require an HTTPS SUPABASE_URL.');
  const key = source.SUPABASE_KEY || '';
  if (key.startsWith('sb_publishable_')) return;
  let role;
  try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role; } catch { /* invalid key */ }
  if (role !== 'anon') throw new Error('SUPABASE_KEY must be a publishable/anon key, never a service-role or secret key.');
}

export function mobileBuildEnvironment(source, config, revision) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) =>
    processKeys.includes(key) || publicKeys.includes(key) || key.startsWith('LC_')));
  const configured = Object.fromEntries(Object.entries(config.vars || {}).filter(([key]) => publicKeys.includes(key)));
  validatePublicAuth({ ...env, ...configured });
  const origin = config.vars?.NUXT_PUBLIC_WEB_ORIGIN;
  const appEnv = config.vars?.NUXT_PUBLIC_APP_ENV;
  if (!['preview', 'production'].includes(appEnv) || new URL(origin).protocol !== 'https:') {
    throw new Error('Mobile builds require a configured preview/production HTTPS backend.');
  }
  return { ...env, ...configured, NODE_ENV: 'production',
    NUXT_PUBLIC_APP_TARGET: 'capacitor', NUXT_PUBLIC_APP_ENV: appEnv,
    NUXT_PUBLIC_WEB_ORIGIN: origin, NUXT_PUBLIC_MOBILE_API_ORIGIN: origin,
    NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL: origin,
    NUXT_BILLING_ENVIRONMENT: appEnv === 'production' ? 'production' : 'staging',
    NUXT_BILLING_ENABLED: configured.NUXT_BILLING_ENABLED ?? env.NUXT_BILLING_ENABLED ?? 'false',
    NUXT_BILLING_APPLE_ENABLED: configured.NUXT_BILLING_APPLE_ENABLED ?? env.NUXT_BILLING_APPLE_ENABLED ?? 'false',
    NUXT_BILLING_GOOGLE_ENABLED: configured.NUXT_BILLING_GOOGLE_ENABLED ?? env.NUXT_BILLING_GOOGLE_ENABLED ?? 'false',
    NUXT_BILLING_WEB_ENABLED: 'false', SENTRY_RELEASE: revision, NUXT_PUBLIC_RELEASE: revision };
}

export function mobileVersion(config, source) {
  const buildNumber = Number(source.MOBILE_BUILD_NUMBER || config.buildNumber);
  if (!/^\d+\.\d+\.\d+$/.test(config.version)
      || !Number.isInteger(buildNumber) || buildNumber < 1 || buildNumber > 2100000000) {
    throw new Error('release/mobile.json needs an x.y.z version and a positive build number <= 2100000000.');
  }
  const team = source.APPLE_TEAM_ID || '';
  if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('APPLE_TEAM_ID must be the 10-character Apple Developer Team ID.');
  return { version: config.version, buildNumber, team };
}

// Bundled native builds have no server: what SSR and live-reload provide for free (a start route, same-origin
// API and media, icons fetched on demand) must be inside the bundle or explicitly allowed. Fail the build, not a
// device test.
export function validateNativeBundle(root, directory, apiOrigin) {
  if (!existsSync(join(directory, 'native-launch/index.html'))) {
    throw new Error('Mobile build is missing native-launch/index.html (capacitor.config.ts server.appStartPath).');
  }
  const html = readFileSync(join(directory, 'index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1] || '';
  for (const directive of ['connect-src', 'img-src', 'media-src']) {
    const sources = csp.split(';').map(part => part.trim()).find(part => part.startsWith(`${directive} `)) || '';
    if (!sources.split(/\s+/).includes(apiOrigin)) throw new Error(`Mobile CSP ${directive} must allow the API origin ${apiOrigin}.`);
  }
  const missing = missingBundledIcons(root, directory);
  if (missing.length) throw new Error(`Icons used in source are missing from the client bundle: ${missing.slice(0, 10).join(', ')}`);
}

function missingBundledIcons(root, directory) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const collections = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    .filter(name => name.startsWith('@iconify-json/')).map(name => name.slice('@iconify-json/'.length))
    .sort((a, b) => b.length - a.length);
  const used = new Set();
  const pattern = new RegExp(`['"\`\\s]i-(${collections.join('|')})-([a-z0-9]+(?:-[a-z0-9]+)*)`, 'g');
  const scan = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (!path.endsWith(join('pages', 'dev'))) scan(path); }
      else if (/\.(vue|ts)$/.test(entry.name)) for (const match of readFileSync(path, 'utf8').matchAll(pattern)) used.add(`${match[1]}:${match[2]}`);
    }
  };
  for (const dir of ['app', 'lib']) scan(join(root, dir));
  const bundle = readdirSync(join(directory, '_nuxt')).filter(name => name.endsWith('.js'))
    .map(name => readFileSync(join(directory, '_nuxt', name), 'utf8')).join('\n');
  const segments = new Map(bundle.split('"prefix":"').slice(1).map(part => [part.slice(0, part.indexOf('"')), part]));
  return [...used].filter((icon) => {
    const [prefix, name] = icon.split(':');
    return !segments.get(prefix)?.includes(`"${name}":{`);
  }).sort();
}

export function validateMobileAssets(directory) {
  if (!existsSync(join(directory, 'index.html'))) throw new Error('Mobile build did not produce index.html.');
  validateMobileAssetDirectory(directory);
}

function validateMobileAssetDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) validateMobileAssetDirectory(path);
    else validateMobileAssetFile(path);
  }
}

function validateMobileAssetFile(path) {
  if (/\.(?:gz|br)$/.test(path)) throw new Error('Precompressed assets were generated for the mobile bundle; Android rejects them as duplicates.');
  if (!/\.(?:js|mjs|json|html|map)$/.test(path)) return;
  const text = readFileSync(path, 'utf8');
  const hasServiceRole = [...text.matchAll(/eyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)].some(match => {
    try { return JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')).role === 'service_role'; }
    catch { return false; }
  });
  if (/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|sb_secret_[A-Za-z0-9_-]+/.test(text) || hasServiceRole) {
    throw new Error('A backend credential was found in mobile assets; packaging stopped.');
  }
}
