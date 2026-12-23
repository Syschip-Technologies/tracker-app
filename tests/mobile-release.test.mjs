import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import ts from 'typescript';
import { computed, effectScope, nextTick, ref, watch } from 'vue';
import { parse as parseSfc } from 'vue/compiler-sfc';
import { createClient } from '@supabase/supabase-js';
import { createChunks, parseCookieHeader, serializeCookieHeader, stringToBase64URL } from '@supabase/ssr';
import { mobileBuildEnvironment, mobileInputs, mobileVersion, validateMobileAssets } from '../scripts/lib/mobile.mjs';
import { readConfig } from '../scripts/lib/release.mjs';
import * as softwareLicenses from '../lib/domain/softwareLicenses.ts';

const anon = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url')}.signature`;
const auth = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_KEY: anon };
const require = createRequire(import.meta.url);
const exports = {};
new Function('require', 'exports', ts.transpileModule(readFileSync('app/utils/nativeAuthStorage.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText)(require, exports);
const { createNativeAuthStorage } = exports;

function runSetup(path, bindings, exposed) {
  const { scriptSetup } = parseSfc(readFileSync(path, 'utf8')).descriptor;
  const { outputText } = ts.transpileModule(scriptSetup.content.replaceAll('import.meta.dev', 'false'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  return new Function('exports', ...Object.keys(bindings), `${outputText}\nreturn { ${exposed} };`)({}, ...Object.values(bindings));
}

test('the legal reader opens AGPL even when the third-party index is unavailable', async t => {
  const scope = effectScope();
  t.after(() => scope.stop());
  const { applicationLicensePath, thirdPartyNoticePath } = softwareLicenses;
  const requests = [];
  const individual = '/third-party-licenses/Fixture.txt';
  let index = new Response('Unavailable', { status: 404 });
  let pending;
  const { open, selected, documents, content, error } = scope.run(() => runSetup(
    'app/components/legal/SoftwareLicenses.vue',
    {
      require: () => softwareLicenses, computed, ref, watch, useId: () => 'fixture',
      useAsyncData: (_key, load) => {
        const data = ref(), error = ref(), status = ref('idle');
        return { data, error, status, refresh: () => pending = load().then(value => {
          error.value = undefined;
          data.value = value;
        }, reason => { error.value = reason; }) };
      },
      $fetch: { raw: async path => {
        requests.push(path);
        const response = path === thirdPartyNoticePath ? index
          : new Response(path === applicationLicensePath ? 'AGPL text' : 'Individual license text');
        if (!response.ok) throw new Error('Unavailable');
        return { _data: await response.text(), headers: response.headers };
      } }
    }, 'open, selected, documents, content, error'
  ));
  const select = async path => { selected.value = path; await nextTick(); await pending; };
  open.value = true;
  await nextTick();
  await pending;
  assert.match(error.value.message, /Unavailable/);
  await select(applicationLicensePath);
  assert.equal(error.value, undefined);
  assert.equal(content.value, 'AGPL text');
  assert.deepEqual(requests, [thirdPartyNoticePath, applicationLicensePath]);
  index = new Response(`License text: ${individual}`);
  await select(thirdPartyNoticePath);
  assert.ok(documents.value.some(({ value }) => value === individual));
  await select(individual);
  assert.equal(content.value, 'Individual license text');
});

test('mobile settings supplies a regular external link and retains the native copy fallback', async () => {
  const settings = readFileSync('app/pages/app/settings/[section].vue', 'utf8');
  assert.match(settings, /<SourceCodeLink v-slot="\{ href, open \}">\s*<MobileListRow[^>]*:to="href" external target="_blank" rel="noopener noreferrer"[^>]*@click="open"/);
  const path = 'app/components/SourceCodeLink.vue';
  const { template } = parseSfc(readFileSync(path, 'utf8')).descriptor;
  assert.match(template.content, /<slot :href="href" :open="open">/);
  assert.match(template.content, /<UTextarea :model-value="href" readonly[^>]*@focus="selectAddress"/);
  const url = 'https://example.invalid/source.tar.gz';
  let native = false;
  let prevented = 0;
  let selected = false;
  let fail = false;
  const opens = [];
  class FixtureTextarea { select() { selected = true; } }
  const { open, fallbackOpen, selectAddress } = runSetup(path, {
    require: name => name === '@capacitor/browser'
      ? { Browser: { open: async options => {
        opens.push(options.url);
        if (fail) throw new Error('Unavailable');
      } } }
      : { isCapacitorNativeRuntime: () => native },
    defineOptions: () => {}, ref, useSourceArchiveUrl: () => url,
    HTMLTextAreaElement: FixtureTextarea,
  }, 'open, fallbackOpen, selectAddress');
  const event = { preventDefault: () => { prevented++; } };
  await open(event);
  assert.equal(prevented, 0);
  assert.deepEqual(opens, []);
  native = true;
  await open(event);
  assert.equal(fallbackOpen.value, false);
  fail = true;
  await open(event);
  assert.equal(prevented, 2);
  assert.deepEqual(opens, [url, url]);
  assert.equal(fallbackOpen.value, true);
  selectAddress({ target: { select() { throw new Error('Unexpected target'); } } });
  assert.equal(selected, false);
  selectAddress({ target: new FixtureTextarea() });
  assert.equal(selected, true);
});

test('mobile build identity is explicit and only approved public inputs reach Nuxt', () => {
  for (const [file, expected] of [['wrangler.jsonc', 'production'], ['wrangler.staging.jsonc', 'preview']]) {
    const env = mobileBuildEnvironment({ ...auth, PATH: '/bin', CAPACITOR_DEV_SERVER_URL: 'http://localhost:3105',
      NUXT_PUBLIC_APP_ENV: 'development', NUXT_PUBLIC_MOBILE_API_ORIGIN: 'http://localhost:3105',
      NUXT_PUBLIC_UNREVIEWED_SECRET: 'secret', SUPABASE_SERVICE_ROLE_KEY: 'secret', FCM_PRIVATE_KEY: 'secret',
      REVENUECAT_SECRET_KEY: 'secret', NUXT_HUB_CLOUDFLARE_API_TOKEN: 'secret',
      NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY: 'appl_public' }, readConfig(file), 'revision');
    assert.equal(env.NUXT_PUBLIC_APP_ENV, expected);
    assert.equal(env.NUXT_PUBLIC_APP_TARGET, 'capacitor');
    assert.equal(env.NUXT_PUBLIC_MOBILE_API_ORIGIN, expected === 'preview' ? 'https://preview.allmydays.co' : 'https://allmydays.co');
    assert.equal(env.NUXT_PUBLIC_WEB_ORIGIN, env.NUXT_PUBLIC_MOBILE_API_ORIGIN);
    assert.equal(env.NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL, env.NUXT_PUBLIC_MOBILE_API_ORIGIN);
    assert.equal(env.NUXT_BILLING_WEB_ENABLED, 'false');
    assert.equal(env.NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY, 'appl_public');
    assert.ok(!Object.values(env).includes('secret'));
    assert.ok(!('CAPACITOR_DEV_SERVER_URL' in env));
  }
  const serviceKey = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from('{"role":"service_role"}').toString('base64url')}.signature`;
  assert.throws(() => mobileBuildEnvironment({ ...auth, SUPABASE_KEY: serviceKey }, readConfig('wrangler.jsonc'), 'rev'), /publishable\/anon/);
  // A configured identity wins over the shell and is validated too.
  const staging = readConfig('wrangler.staging.jsonc');
  assert.equal(mobileBuildEnvironment({ ...auth, SUPABASE_URL: 'https://other.supabase.co' }, staging, 'rev').SUPABASE_URL, staging.vars.SUPABASE_URL);
  assert.throws(() => mobileBuildEnvironment({ ...auth, SUPABASE_KEY: serviceKey }, staging, 'rev'), /publishable\/anon/);
});

test('the beta feedback form link reaches mobile builds from the shell or Wrangler vars, and stays absent otherwise', () => {
  const link = 'https://docs.google.com/forms/d/e/abc/viewform?entry.1=VERSION';
  for (const file of ['wrangler.jsonc', 'wrangler.staging.jsonc']) {
    const config = readConfig(file);
    assert.equal(mobileBuildEnvironment({ ...auth, NUXT_PUBLIC_FEEDBACK_FORM_URL: link }, config, 'r').NUXT_PUBLIC_FEEDBACK_FORM_URL, link);
    const fromVars = { ...config, vars: { ...config.vars, NUXT_PUBLIC_FEEDBACK_FORM_URL: link } };
    assert.equal(mobileBuildEnvironment({ ...auth }, fromVars, 'r').NUXT_PUBLIC_FEEDBACK_FORM_URL, link);
    assert.ok(!('NUXT_PUBLIC_FEEDBACK_FORM_URL' in mobileBuildEnvironment({ ...auth }, config, 'r')));
  }
});

test('environment-specific mobile inputs and valid store versions override local defaults', () => {
  const directory = mkdtempSync(join(tmpdir(), 'amd-mobile-inputs-'));
  try {
    writeFileSync(join(directory, '.env'), 'SUPABASE_KEY=local\n');
    writeFileSync(join(directory, '.env.mobile.production'), 'SUPABASE_KEY=production\n');
    assert.equal(mobileInputs(directory, 'production', {}).SUPABASE_KEY, 'production');
    assert.equal(mobileInputs(directory, 'production', { SUPABASE_KEY: 'ci' }).SUPABASE_KEY, 'ci');
    assert.deepEqual(mobileVersion({ version: '1.2.3', buildNumber: 1 }, { MOBILE_BUILD_NUMBER: '42', APPLE_TEAM_ID: 'AB12345678' }),
      { version: '1.2.3', buildNumber: 42, team: 'AB12345678' });
    for (const number of ['0', '1.5', 'NaN', '2100000001']) {
      assert.throws(() => mobileVersion({ version: '1.2.3', buildNumber: 1 }, { MOBILE_BUILD_NUMBER: number }));
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('mobile packaging rejects private credentials in nested client assets', () => {
  const directory = mkdtempSync(join(tmpdir(), 'amd-mobile-assets-'));
  try {
    writeFileSync(join(directory, 'index.html'), '<html></html>');
    mkdirSync(join(directory, '_nuxt'));
    validateMobileAssets(directory);
    writeFileSync(join(directory, '_nuxt/app.js'), '-----BEGIN PRIVATE KEY-----');
    assert.throws(() => validateMobileAssets(directory), /backend credential/);
    rmSync(join(directory, '_nuxt/app.js'));
    writeFileSync(join(directory, '_nuxt/app.js.gz'), '');
    assert.throws(() => validateMobileAssets(directory), /Precompressed/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('Firebase validation is independent per platform and checks the actual iOS bundle ID', () => {
  const directory = mkdtempSync(join(tmpdir(), 'amd-mobile-firebase-'));
  const script = resolve('scripts/validate-mobile-firebase-config.mjs');
  const run = platform => spawnSync(process.execPath, [script, platform], { cwd: directory, encoding: 'utf8' });
  try {
    mkdirSync(join(directory, 'android/app'), { recursive: true });
    writeFileSync(join(directory, 'android/app/google-services.json'), JSON.stringify({ project_info: { project_number: '123' },
      client: [{ client_info: { android_client_info: { package_name: 'co.allmydays.app' } } }] }));
    assert.equal(run('android').status, 0);
    assert.equal(run('ios').status, 1);
    mkdirSync(join(directory, 'ios/App/App'), { recursive: true });
    const plist = id => `<plist><dict><key>BUNDLE_ID</key><string>${id}</string><key>GOOGLE_APP_ID</key><string>123</string><key>GCM_SENDER_ID</key><string>123</string></dict></plist>`;
    writeFileSync(join(directory, 'ios/App/App/GoogleService-Info.plist'), plist('co.allmydays.app'));
    assert.equal(run('ios').status, 0);
    writeFileSync(join(directory, 'ios/App/App/GoogleService-Info.plist'), plist('other.app'));
    assert.equal(run('ios').status, 1);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

function storageHarness(key, value) {
  const secureValues = new Map(), localValues = new Map();
  const jar = new Map(createChunks(key, `base64-${stringToBase64URL(value)}`, 32).map(c => [c.name, c.value]));
  let failWrite = false;
  const storage = createNativeAuthStorage({
    getItem: async key => secureValues.get(key) ?? null,
    setItem: async (key, value) => { if (failWrite) throw new Error('device locked'); secureValues.set(key, value); },
    removeItem: async key => { secureValues.delete(key); }
  }, {
    local: { getItem: key => localValues.get(key) ?? null, removeItem: key => { localValues.delete(key); } },
    cookies: () => [...jar].map(([key, value]) => serializeCookieHeader(key, value)).join('; '),
    expireCookie: header => { jar.delete(parseCookieHeader(header)[0].name); }
  });
  return { storage, secureValues, localValues, jar, failWrites: value => { failWrite = value; } };
}

test('native session migration preserves login/PKCE and sign-out removes secure and legacy copies', async () => {
  const key = 'sb-project-auth-token';
  const session = { access_token: anon, refresh_token: 'refresh', expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600, token_type: 'bearer', user: { id: 'account', app_metadata: {}, user_metadata: {} } };
  const harness = storageHarness(key, JSON.stringify(session));
  harness.jar.set('unrelated', 'keep');
  const client = createClient(auth.SUPABASE_URL, auth.SUPABASE_KEY, {
    auth: { storage: harness.storage, storageKey: key, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async () => new Response('{}', { status: 200 }) }
  });
  assert.equal((await client.auth.getSession()).data.session?.user.id, 'account');
  assert.equal(harness.secureValues.get(key), JSON.stringify(session));
  assert.equal(harness.jar.size, 1);
  harness.localValues.set(`${key}-code-verifier`, 'verifier/recovery');
  assert.equal(await harness.storage.getItem(`${key}-code-verifier`), 'verifier/recovery');
  await client.auth.signOut({ scope: 'local' });
  assert.equal(harness.secureValues.size, 0);
  assert.equal(await harness.storage.getItem(key), null);
  assert.equal(harness.jar.get('unrelated'), 'keep');
});

test('failed native-store migration preserves legacy credentials and never falls back on a secure read error', async () => {
  const harness = storageHarness('session', 'existing login');
  harness.failWrites(true);
  await assert.rejects(harness.storage.getItem('session'), /device locked/);
  assert.ok(harness.jar.size > 0);
  const storage = createNativeAuthStorage({ getItem: async () => { throw new Error('unavailable'); } }, {
    cookies: () => { throw new Error('legacy fallback must not run'); }
  });
  await assert.rejects(storage.getItem('session'), /unavailable/);
});

test('Xcode Cloud resolves the same Capacitor version Package.swift requires', () => {
  // Xcode Cloud disables automatic package resolution, so a stale Package.resolved fails the archive.
  const manifest = readFileSync('ios/App/CapApp-SPM/Package.swift', 'utf8');
  const required = /capacitor-swift-pm\.git", exact: "([^"]+)"/.exec(manifest)?.[1];
  const resolved = JSON.parse(readFileSync('ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved', 'utf8'))
    .pins.find(pin => pin.identity === 'capacitor-swift-pm')?.state.version;
  assert.ok(required);
  assert.equal(resolved, required, 'regenerate Package.resolved (xcodebuild -resolvePackageDependencies on the Mac host)');
});
