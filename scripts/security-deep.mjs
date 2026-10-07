#!/usr/bin/env node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const cliVersion = '0.1.31';
const usage = `Usage: ./scripts/agent security-deep <root|w1..w6> [options]
  --path PATH                 Repeat for checkout-relative directories
  --dry-run                   Local validation only; no router, Codex, or inference
  --workers N                 1-4 (default 2); nested subagents always disabled
  --max-discovery-runs N       1-20 (default 6)
  --max-time-hours N           >0 to 4 discovery hours (default 1)
  --model MODEL               Default: scripts/agent worker model
  --effort high|xhigh          Default: high
Discovery stops after 2 runs without new findings or 2 consecutive errors.
Finalization has an additional 20 minutes before interruption (30s kill grace).
Reports stay in ~/.local/state/all-my-days/security-deep (or XDG_STATE_HOME).
This command always uses the Codex scanner through TeamClaude, not Claude Code.`;

export function parseOptions(args, defaultModel = 'gpt-6.1-sol') {
  const options = { paths: [], workers: 2, runs: 6, hours: 1, effort: 'high', model: defaultModel, dryRun: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--help' || flag === '-h') return { help: true };
    if (flag === '--dry-run') { options.dryRun = true; continue; }
    if (!['--path', '--workers', '--max-discovery-runs', '--max-time-hours', '--model', '--effort'].includes(flag)) {
      throw new Error(`Unknown option: ${flag}. Use --help.`);
    }
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}.`);
    if (flag !== '--path' && seen.has(flag)) throw new Error(`Repeated option: ${flag}.`);
    seen.add(flag);
    if (flag === '--path') options.paths.push(value);
    if (flag === '--workers') options.workers = Number(value);
    if (flag === '--max-discovery-runs') options.runs = Number(value);
    if (flag === '--max-time-hours') options.hours = Number(value);
    if (flag === '--model') options.model = value;
    if (flag === '--effort') options.effort = value;
  }
  if (!Number.isInteger(options.workers) || options.workers < 1 || options.workers > 4) throw new Error('--workers must be 1-4.');
  if (!Number.isInteger(options.runs) || options.runs < 1 || options.runs > 20) throw new Error('--max-discovery-runs must be 1-20.');
  if (!Number.isFinite(options.hours) || options.hours <= 0 || options.hours > 4) throw new Error('--max-time-hours must be greater than 0 and at most 4.');
  if (!['high', 'xhigh'].includes(options.effort)) throw new Error('--effort must be high or xhigh.');
  if (!options.model.trim() || /[\r\n]/.test(options.model)) throw new Error('Invalid model.');
  return options;
}

export function resolveTarget(repo, slots, target, paths) {
  if (target !== 'root' && !/^w[1-6]$/.test(target || '')) throw new Error('Choose root or w1..w6.');
  const checkout = realpathSync(target === 'root' ? repo : join(slots, target));
  const git = spawnSync('git', ['-C', checkout, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (git.status !== 0 || realpathSync(git.stdout.trim()) !== checkout) throw new Error(`Not a checkout root: ${checkout}`);
  const scope = paths.map(path => {
    if (isAbsolute(path)) throw new Error('--path must be checkout-relative.');
    const canonical = realpathSync(resolve(checkout, path));
    const scoped = relative(checkout, canonical);
    if (scoped === '..' || scoped.startsWith('../') || isAbsolute(scoped)) throw new Error('--path escapes the selected checkout.');
    if (!statSync(canonical).isDirectory()) throw new Error('--path must be a directory for deep scans.');
    return scoped || '.';
  });
  return { checkout, scope: [...new Set(scope)] };
}

export function scanConfig(options, router) {
  return {
    auth: 'api-key',
    scan: {
      mode: 'deep',
      ...(options.paths.length ? { scope: { paths: options.paths } } : {}),
      deep: { workers: options.workers, subagents_per_worker: 0, stop_after_no_new: 2,
        stop_after_consecutive_errors: 2, max_discovery_runs: options.runs, max_time_hours: options.hours },
    },
    codex: {
      model: options.model, model_reasoning_effort: options.effort,
      model_provider: 'teamclaude', cli_auth_credentials_store: 'file',
      approval_policy: 'never', analytics: { enabled: false },
      features: { remote_plugin: false, apps: false, plugin_sharing: false,
        multi_agent_v2: { max_concurrent_threads_per_session: options.workers + 1 } },
      model_providers: { teamclaude: { name: 'TeamClaude Security',
        base_url: `${router.baseUrl}/backend-api/codex`, wire_api: 'responses',
        requires_openai_auth: false, env_key: 'OPENAI_API_KEY',
        stream_idle_timeout_ms: Math.max(300_000, (router.holdSeconds + 120) * 1000) } },
    },
  };
}

export function scanEnvironment(source, runDirectory, gatewayKey) {
  // Do not inherit slot credentials, provider overrides, publication hooks,
  // telemetry exporters, cloud secrets, or arbitrary project configuration.
  const env = Object.fromEntries(Object.entries(source).filter(([key]) =>
    ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'TZ', 'TMPDIR', 'TMP', 'TEMP', 'PYTHON',
      'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME'].includes(key) || key.startsWith('LC_')));
  return { ...env, CODEX_HOME: join(runDirectory, 'ambient-home'),
    CODEX_SECURITY_STATE_DIR: join(runDirectory, 'runtime'),
    // This is a loopback gateway token, never an OpenAI account credential.
    OPENAI_API_KEY: gatewayKey, CODEX_SECURITY_NO_UPDATE_NOTICE: '1', NO_UPDATE_NOTIFIER: '1' };
}

function run(command, args, settings = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...settings });
  if (result.error || result.status !== 0) throw new Error(`Command failed: ${command} (${result.error?.code || result.status})`);
  return result.stdout?.trim();
}

function routerConfiguration(dryRun) {
  const configDir = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const renamed = join(configDir, 'teamrouter.json');
  const path = process.env.TEAMROUTER_CONFIG || process.env.TEAMCLAUDE_CONFIG
    || (existsSync(renamed) ? renamed : join(configDir, 'teamclaude.json'));
  if (dryRun && !existsSync(path)) return { baseUrl: 'http://127.0.0.1:3456', holdSeconds: 0 };
  let config;
  try { config = JSON.parse(readFileSync(path, 'utf8')); }
  catch { throw new Error(`Cannot read TeamClaude configuration: ${path}`); }
  const port = config.proxy?.port ?? 3456;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid TeamClaude port.');
  if (!dryRun && !config.accounts?.some(account => !account.disabled && account.provider === 'codex')) {
    throw new Error('TeamClaude has no enabled Codex account. No direct-account fallback is used for deep scans.');
  }
  const holdSeconds = Number(config.holdSeconds) || 0;
  if (!Number.isFinite(holdSeconds) || holdSeconds < 0) throw new Error('Invalid TeamClaude holdSeconds.');
  return { baseUrl: `http://127.0.0.1:${port}`, holdSeconds,
    key: dryRun ? 'dry-run-loopback-only' : config.proxy?.apiKey || 'teamclaude-loopback' };
}

async function launchScan(command, args, env, hours) {
  const child = spawn(command, args, { env, stdio: 'inherit', detached: true });
  let killTimer;
  let interrupted = false;
  const interrupt = signal => {
    if (interrupted) return;
    interrupted = true;
    try { process.kill(-child.pid, signal); } catch { return; }
    killTimer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Already exited. */ } }, 30_000);
  };
  const onInterrupt = () => interrupt('SIGINT');
  const onTerminate = () => interrupt('SIGTERM');
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);
  const deadline = setTimeout(() => {
    console.error('Deep scan hard deadline reached; interrupting. Retained artifacts may have incomplete coverage.');
    interrupt('SIGINT');
  }, (hours * 3600 + 1200) * 1000);
  try {
    return await new Promise((resolveResult, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => resolveResult(interrupted ? 130 : code ?? (signal === 'SIGINT' ? 130 : 1)));
    });
  } finally {
    clearTimeout(deadline);
    clearTimeout(killTimer);
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
  }
}

async function main() {
  const [repo, slots, target, ...args] = process.argv.slice(2);
  const options = parseOptions(args, process.env.AGENT_SECURITY_MODEL_DEFAULT);
  if (options.help || ['--help', '-h'].includes(target)) { console.log(usage); return; }
  const { checkout, scope } = resolveTarget(repo, slots, target, options.paths);
  options.paths = scope;
  const packageRoot = join(homedir(), '.local/share/codex-security', `cli-${cliVersion}`, 'node_modules/@openai/codex-security');
  const cli = join(packageRoot, 'bin/codex-security.mjs');
  if (!existsSync(cli)) throw new Error(`Install the pinned CLI outside the repo:\nnpm install --prefix "${join(homedir(), '.local/share/codex-security', `cli-${cliVersion}`)}" --no-audit --no-fund --ignore-scripts @openai/codex-security@${cliVersion}`);
  const plugin = join(homedir(), '.local/share/codex-security/0.1.95');
  if (!existsSync(join(plugin, '.codex-plugin/plugin.json'))) throw new Error(`Missing official local Security plugin: ${plugin}`);
  const router = routerConfiguration(options.dryRun);
  const scripts = dirname(fileURLToPath(import.meta.url));
  if (!options.dryRun) run(process.execPath, [join(scripts, 'teamclaude-client.mjs'), 'check'], { stdio: 'inherit' });

  process.umask(0o077);
  const stateRoot = join(process.env.XDG_STATE_HOME || join(homedir(), '.local/state'), 'all-my-days/security-deep');
  mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
  const state = realpathSync(stateRoot);
  if (spawnSync('git', ['-C', state, 'rev-parse', '--show-toplevel'], { stdio: 'ignore' }).status === 0) {
    throw new Error('Security state/output must be outside all Git checkouts. Set XDG_STATE_HOME outside the repo.');
  }
  const directory = mkdtempSync(join(state, `${target}-${new Date().toISOString().replace(/[:.]/g, '-')}-`));
  const configPath = join(directory, 'scan-config.json');
  const output = join(directory, 'results');
  mkdirSync(join(directory, 'ambient-home'), { mode: 0o700 });
  writeFileSync(configPath, `${JSON.stringify(scanConfig(options, router), null, 2)}\n`, { mode: 0o600 });
  const metadata = { target, checkout, branch: run('git', ['-C', checkout, 'rev-parse', '--abbrev-ref', 'HEAD']),
    revision: run('git', ['-C', checkout, 'rev-parse', 'HEAD']),
    dirty: Boolean(run('git', ['-C', checkout, 'diff-index', '--name-only', 'HEAD', '--'])
      || run('git', ['-C', checkout, 'ls-files', '--others', '--exclude-standard'])),
    scope: scope.length ? scope : ['.'], options, cliVersion, pluginVersion: '0.1.95', startedAt: new Date().toISOString() };
  const metadataPath = join(directory, 'invocation.json');
  writeFileSync(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`, { mode: 0o600 });
  const env = scanEnvironment(process.env, directory, router.key || 'dry-run-loopback-only');
  const scanArgs = [cli, 'scan', checkout, '--config', configPath, '--plugin-path', plugin, '--output-dir', output, '--headless'];
  console.log(`${options.dryRun ? 'Validate' : 'Deep scan'}: ${target} / ${metadata.branch} / ${metadata.revision.slice(0, 12)}${metadata.dirty ? ' (includes working-tree changes)' : ''}`);
  console.log(`Artifacts: ${directory}`);
  console.log(`Model: ${options.model} ${options.effort}; ${options.workers} workers, no nested subagents; discovery ${options.hours}h / ${options.runs} runs.`);
  let code;
  if (options.dryRun) {
    const result = spawnSync(process.execPath, [...scanArgs, '--dry-run'], { env, stdio: 'inherit' });
    if (result.error) throw result.error;
    code = result.status ?? 1;
  } else {
    // Use the official pinned native runtime, not tcodex's direct-account fallback.
    // A fresh API-key-only home cannot import the user's ChatGPT cloud installs.
    const { resolveCodexCommand } = await import(join(packageRoot, 'dist/runtime.js'));
    env.CODEX_CLI_PATH = resolveCodexCommand({}).command;
    code = await launchScan('flock', ['--nonblock', '--conflict-exit-code', '75', join(state, 'active.lock'),
      process.execPath, ...scanArgs], env, options.hours);
    if (code === 75) console.error('Another deep scan is running. Wait for it to finish; no second scan was launched.');
  }
  writeFileSync(metadataPath, `${JSON.stringify({ ...metadata, finishedAt: new Date().toISOString(), exitCode: code }, null, 2)}\n`, { mode: 0o600 });
  console.log(options.dryRun ? 'Local validation finished; no scan/authentication/model access was tested.' : `Scan exited ${code}. Review reports and coverage in ${output}; no automatic patches or publication.`);
  process.exitCode = code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`ERROR: ${error.message}`); process.exitCode = 1; });
}
