import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { parseOptions, resolveTarget, scanConfig, scanEnvironment } from '../scripts/security-deep.mjs';

test('deep scan defaults are bounded and unsafe/ambiguous overrides are rejected', () => {
  const options = parseOptions([], 'worker-model');
  assert.equal(options.model, 'worker-model');
  assert.equal(options.workers, 2);
  assert.equal(options.runs, 6);
  assert.equal(options.hours, 1);
  assert.equal(options.effort, 'high');
  assert.deepEqual(parseOptions(['--path', 'server', '--path', 'lib']).paths, ['server', 'lib']);
  for (const args of [['--workers', '0'], ['--workers', '5'], ['--workers', '1.5'],
    ['--max-time-hours', 'NaN'], ['--max-time-hours', '0'], ['--max-time-hours', '5'],
    ['--max-discovery-runs', '21'], ['--effort', 'low'], ['--patch'], ['--codex', 'plugins=true'],
    ['--model'], ['--workers', '1', '--workers', '2']]) {
    assert.throws(() => parseOptions(args));
  }
});

test('root and slots resolve independently; scopes cannot escape, including symlinks', () => {
  const directory = mkdtempSync(join(tmpdir(), 'security-deep-test-'));
  try {
    const repo = join(directory, 'repo with spaces');
    const slots = join(repo, '_slots');
    const slot = join(slots, 'w1');
    mkdirSync(join(repo, 'server'), { recursive: true });
    mkdirSync(join(slot, 'server'), { recursive: true });
    execFileSync('git', ['init', '--quiet', repo]);
    execFileSync('git', ['init', '--quiet', slot]);
    assert.deepEqual(resolveTarget(repo, slots, 'root', ['server']), { checkout: repo, scope: ['server'] });
    assert.deepEqual(resolveTarget(repo, slots, 'w1', ['server']), { checkout: slot, scope: ['server'] });
    assert.throws(() => resolveTarget(repo, slots, 'w7', []));
    assert.throws(() => resolveTarget(repo, slots, 'root', ['..']));
    assert.throws(() => resolveTarget(repo, slots, 'root', [repo]));
    symlinkSync(directory, join(repo, 'escape'));
    assert.throws(() => resolveTarget(repo, slots, 'root', ['escape']));
    writeFileSync(join(repo, 'file.txt'), 'not a directory');
    assert.throws(() => resolveTarget(repo, slots, 'root', ['file.txt']));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('scanner confines worker settings and routes only loopback credentials into a fresh home', () => {
  const config = scanConfig(parseOptions([]), { baseUrl: 'http://127.0.0.1:3456', holdSeconds: 3600 });
  assert.equal(config.auth, 'api-key');
  assert.equal(config.codex.model_provider, 'teamclaude');
  assert.equal(config.codex.model_providers.teamclaude.requires_openai_auth, false);
  assert.equal(config.codex.model_providers.teamclaude.env_key, 'OPENAI_API_KEY');
  assert.equal(config.codex.model_providers.teamclaude.stream_idle_timeout_ms, 3_720_000);
  assert.equal(config.scan.deep.subagents_per_worker, 0);
  assert.equal(config.scan.deep.stop_after_consecutive_errors, 2);
  assert.equal(config.codex.cli_auth_credentials_store, 'file');
  assert.equal(config.codex.approval_policy, 'never');
  assert.equal(config.codex.analytics.enabled, false);
  assert.equal(config.codex.features.apps, false);
  assert.equal(config.codex.features.multi_agent_v2.max_concurrent_threads_per_session, 3);
  assert.equal(config.codex.features.plugins, undefined); // Official isolated runtime owns this.
  assert.ok(!JSON.stringify(config).includes('gateway-secret'));
  const env = scanEnvironment({ PATH: '/bin', HOME: '/home/test', LANG: 'en_US.UTF-8',
    CODEX_HOME: '/home/test/.codex', CODEX_API_KEY: 'real-secret', OPENAI_API_KEY: 'real-secret',
    OPENAI_BASE_URL: 'https://unwanted.example', OTEL_EXPORTER_OTLP_ENDPOINT: 'https://unwanted.example',
    CODEX_SECURITY_PROJECT_CONFIG: '/untrusted/config.json', CODEX_SECURITY_LINEAR_TEAM: 'publish',
    GH_TOKEN: 'real-secret', CLOUDFLARE_API_TOKEN: 'real-secret' }, '/outside/fresh-run', 'gateway-secret');
  assert.equal(env.OPENAI_API_KEY, 'gateway-secret');
  assert.equal(env.CODEX_HOME, '/outside/fresh-run/ambient-home');
  assert.equal(env.CODEX_SECURITY_STATE_DIR, '/outside/fresh-run/runtime');
  assert.equal(env.PATH, '/bin');
  for (const name of ['CODEX_API_KEY', 'GH_TOKEN', 'CLOUDFLARE_API_TOKEN', 'OPENAI_BASE_URL',
    'OTEL_EXPORTER_OTLP_ENDPOINT', 'CODEX_SECURITY_PROJECT_CONFIG', 'CODEX_SECURITY_LINEAR_TEAM']) {
    assert.equal(env[name], undefined);
  }
});
