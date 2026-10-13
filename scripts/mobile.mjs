#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { git, readConfig } from './lib/release.mjs';
import { mobileInputs, mobileBuildEnvironment, mobileVersion, validateMobileAssets } from './lib/mobile.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
process.chdir(root);
const [command, environment, platform, ...extra] = process.argv.slice(2);
function run(executable, args, env) {
  const result = spawnSync(executable, args, { env, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error(`${executable} failed (${result.error?.code || result.status || result.signal}).`);
}

try {
  if (!['build', 'sync'].includes(command) || !['preview', 'production'].includes(environment)
      || !['android', 'ios'].includes(platform) || extra.length) {
    throw new Error('Usage: node scripts/mobile.mjs <build|sync> <preview|production> <android|ios>');
  }
  const input = mobileInputs(root, environment);
  const config = readConfig(environment === 'production' ? 'wrangler.jsonc' : 'wrangler.staging.jsonc');
  const env = mobileBuildEnvironment(input, config, git(['rev-parse', 'HEAD']));
  const version = mobileVersion(JSON.parse(readFileSync('release/mobile.json', 'utf8')), input);
  if (command === 'sync') run(process.execPath, ['scripts/validate-mobile-firebase-config.mjs', platform], env);
  const temporary = mkdtempSync(join(tmpdir(), 'amd-mobile-build-'));
  try {
    const emptyEnv = join(temporary, 'empty.env');
    writeFileSync(emptyEnv, '');
    // Isolate Nuxt's generated state from a running slot development server.
    env.NUXT_WORKSPACE_DIR = join(temporary, 'workspace');
    run(process.execPath, ['--max-old-space-size=3072', 'node_modules/nuxt/bin/nuxt.mjs', 'generate', '--dotenv', emptyEnv], env);
    validateMobileAssets(join(root, '.output/public'));
    writeFileSync('.output/public/mobile-build.json', `${JSON.stringify({
      version: version.version, buildNumber: version.buildNumber,
      environment, apiOrigin: env.NUXT_PUBLIC_MOBILE_API_ORIGIN, revision: env.NUXT_PUBLIC_RELEASE
    })}\n`);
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
  } finally { rmSync(temporary, { recursive: true, force: true }); }
} catch (error) {
  console.error(`[mobile] ${error.message}`);
  process.exitCode = 1;
}
