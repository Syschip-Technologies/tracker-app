#!/usr/bin/env node
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { configuredSourceArchiveUrl } from '../lib/domain/sourceArchive.ts';
import { git, readConfig, requireClean } from './lib/release.mjs';
import { checkPublicSourceArchive } from './lib/source-offer.mjs';
import { mobileInputs, mobileBuildEnvironment, mobileVersion, validateMobileAssets, validateNativeBundle } from './lib/mobile.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
process.chdir(root);
const [command, environment, platform, ...extra] = process.argv.slice(2);
function run(executable, args, env, cwd = root) {
  const result = spawnSync(executable, args, { cwd, env, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error(`${executable} failed (${result.error?.code || result.status || result.signal}).`);
}

function stageSource(directory) {
  mkdirSync(directory);
  const files = new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0'));
  for (const path of files) {
    if (!path || path.split('/').some(part => part.startsWith('.env')) || !existsSync(path)) continue;
    const target = join(directory, path);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(path, target, { verbatimSymlinks: true });
  }
  symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'), 'dir');
}

// iOS dev build: the packaged shell from `sync preview ios`, re-pointed at a slot dev server reached over
// Tailscale (`./agent mobile <slot> ios-live`). Internal testing only; the next `sync` removes the URL again.
function devShell(platformArg, url) {
  let parsed;
  try { parsed = new URL(url || ''); } catch { /* reported below */ }
  if (platformArg !== 'ios' || parsed?.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || extra.length) {
    throw new Error('Usage: node scripts/mobile.mjs dev-shell ios https://<device>.<tailnet>.ts.net');
  }
  if (!existsSync('.output/public/mobile-build.json')) throw new Error('Run `pnpm mobile:sync:preview ios` first; the dev build reuses its native project.');
  run('pnpm', ['exec', 'cap', 'sync', 'ios'], { ...process.env, CAPACITOR_DEV_SERVER_URL: parsed.origin });
  const nativeConfig = JSON.parse(readFileSync('ios/App/App/capacitor.config.json', 'utf8'));
  if (nativeConfig.server?.url !== parsed.origin) throw new Error('The dev server URL did not reach the iOS config.');
  console.log(`[mobile] iOS dev build loads ${parsed.origin}. Not for external testers; \`pnpm mobile:sync:preview ios\` restores the packaged app.`);
}

try {
  if (command === 'dev-shell') {
    devShell(environment, platform);
    process.exit();
  }
  if (!['build', 'sync'].includes(command) || !['preview', 'production'].includes(environment)
      || !['android', 'ios'].includes(platform) || extra.length) {
    throw new Error('Usage: node scripts/mobile.mjs <build|sync> <preview|production> <android|ios>');
  }
  const input = mobileInputs(root, environment);
  const config = readConfig(environment === 'production' ? 'wrangler.jsonc' : 'wrangler.staging.jsonc');
  const revision = git(['rev-parse', 'HEAD']);
  const env = mobileBuildEnvironment(input, config, revision);
  const repository = env.NUXT_PUBLIC_SOURCE_OFFER_REPOSITORY || '';
  const offer = configuredSourceArchiveUrl(repository, revision, environment === 'production');
  if (offer) requireClean(revision);
  if (environment === 'production') {
    await checkPublicSourceArchive({ repository, revision });
    requireClean(revision);
    env.AMD_MOBILE_ARCHIVE_REVISION = revision;
  }
  const version = mobileVersion(JSON.parse(readFileSync('release/mobile.json', 'utf8')), input);
  if (command === 'sync') run(process.execPath, ['scripts/validate-mobile-firebase-config.mjs', platform], env);
  const cache = join(root, '.cache');
  mkdirSync(cache, { recursive: true });
  const temporary = mkdtempSync(join(cache, 'amd-mobile-'));
  let keepTemporary = false;
  try {
    const emptyEnv = join(temporary, 'empty.env');
    writeFileSync(emptyEnv, '');
    // Keep the standard .nuxt layout relative to the source without replacing a dev server's state.
    const source = join(temporary, 'source');
    stageSource(source);
    env.NUXT_WORKSPACE_DIR = source;
    const output = join(source, '.output');
    const publicDir = join(output, 'public');
    run(process.execPath, ['--max-old-space-size=3072', 'node_modules/nuxt/bin/nuxt.mjs', 'generate', '--dotenv', emptyEnv], env, source);
    if (offer) requireClean(revision);
    // iOS refuses to start unless capacitor.config.ts's server.appStartPath exists as a file; it then serves the
    // SPA shell for any extensionless path, so a copy of index.html is enough.
    mkdirSync(join(publicDir, 'native-launch'), { recursive: true });
    copyFileSync(join(publicDir, 'index.html'), join(publicDir, 'native-launch/index.html'));
    if (!readFileSync(join(publicDir, 'LICENSE')).equals(readFileSync(join(source, 'LICENSE')))
      || !existsSync(join(publicDir, 'third-party-notices.txt')) || !existsSync(join(publicDir, 'third-party-licenses'))) {
      throw new Error('Mobile build is missing its license or third-party notices.');
    }
    validateMobileAssets(publicDir);
    validateNativeBundle(source, publicDir, env.NUXT_PUBLIC_MOBILE_API_ORIGIN);
    writeFileSync(join(publicDir, 'mobile-build.json'), `${JSON.stringify({
      version: version.version, buildNumber: version.buildNumber,
      environment, apiOrigin: env.NUXT_PUBLIC_MOBILE_API_ORIGIN, revision: env.NUXT_PUBLIC_RELEASE
    })}\n`);
    const previousOutput = join(temporary, 'previous-output');
    if (existsSync('.output')) renameSync('.output', previousOutput);
    try {
      renameSync(output, '.output');
    } catch (error) {
      if (existsSync(previousOutput)) {
        keepTemporary = true;
        renameSync(previousOutput, '.output');
        keepTemporary = false;
      }
      throw error;
    }
    if (platform === 'android') {
      writeFileSync('android/mobile-build.properties', `versionName=${version.version}\nversionCode=${version.buildNumber}\n`);
    } else {
      writeFileSync('ios/App/mobile.xcconfig', `AMD_MARKETING_VERSION = ${version.version}\nAMD_BUILD_NUMBER = ${version.buildNumber}\nAMD_DEVELOPMENT_TEAM = ${version.team}\nAMD_PREVIEW_ORIGIN = ${env.NUXT_PUBLIC_MOBILE_API_ORIGIN.replace('://', ':/$()/')}\n`);
    }
    if (command === 'sync') {
      run('pnpm', ['exec', 'cap', 'sync', platform], env);
      const nativeConfig = JSON.parse(readFileSync(platform === 'ios'
        ? 'ios/App/App/capacitor.config.json' : 'android/app/src/main/assets/capacitor.config.json', 'utf8'));
      if (nativeConfig.server?.url || nativeConfig.server?.cleartext) throw new Error('Packaged mobile config must not contain a live server URL or cleartext override.');
      if (platform === 'android') run(process.execPath, ['scripts/normalize-capacitor-android.mjs'], env);
    }
    console.log(`[mobile] ${environment} ${platform}: ${version.version} (${version.buildNumber}), ${env.NUXT_PUBLIC_MOBILE_API_ORIGIN}; bundled assets verified.`);
  } finally {
    if (!keepTemporary) rmSync(temporary, { recursive: true, force: true });
  }
} catch (error) {
  console.error(`[mobile] ${error.message}`);
  process.exitCode = 1;
}
