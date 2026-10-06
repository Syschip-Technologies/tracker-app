#!/usr/bin/env node
import { existsSync, mkdirSync, openSync, closeSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const [client, ...args] = process.argv.slice(2);
if (!['codex', 'claude', 'dashboard', 'manage', 'check'].includes(client)) {
  console.error('Usage: teamclaude-client.mjs <codex|claude|dashboard|manage|check> [CLI arguments...]');
  process.exit(2);
}

function run(command, argv, env = process.env) {
  const result = spawnSync(command, argv, { stdio: 'inherit', env });
  if (result.error) {
    console.error(`Could not launch ${command}: ${result.error.code || 'startup error'}`);
    process.exit(127);
  }
  // Never replay a failed session: it may already have performed tool actions.
  process.exit(result.status ?? (result.signal === 'SIGINT' ? 130 : 1));
}

function withCodexConfig(argv, overrides) {
  // Codex subcommands have their own config parser. Root-level -c arguments
  // are lost by exec/resume in some versions, so apply overrides to the leaf.
  const separator = argv.indexOf('--');
  const position = separator < 0 ? argv.length : separator;
  return [...argv.slice(0, position), ...overrides, ...argv.slice(position)];
}

if (args.length === 1 && ['--help', '-h', '--version', '-V'].includes(args[0])) {
  run(client, args);
}

// An explicit ID avoids provider-filtered resume silently creating a session.
// Leave picker/search/explicit-ID invocations under the CLI's own control.
if (client === 'codex' && args[0] === 'resume'
    && (args.length === 1 || args[1] === '--last')) {
  let cwd = process.cwd();
  for (let i = 1; i < args.length; i++) {
    if (['--cd', '-C'].includes(args[i]) && args[i + 1]) cwd = resolve(args[++i]);
    else if (args[i].startsWith('--cd=')) cwd = resolve(args[i].slice(5));
  }
  const helper = join(dirname(fileURLToPath(import.meta.url)), 'codex-resume-session.py');
  const selected = spawnSync('python3', [helper, process.env.CODEX_HOME || join(homedir(), '.codex'), cwd],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (selected.error || selected.status !== 0) {
    console.error(selected.stderr?.trim() || 'Cannot read Codex session history.');
    process.exit(1);
  }
  const id = selected.stdout.trim();
  if (args[1] === '--last') args.splice(1, 1, id);
  else args.splice(1, 0, id);
  console.error(`Resuming Codex session ${id} in ${cwd}`);
}

const configDir = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
const renamedConfig = join(configDir, 'teamrouter.json');
const configPath = process.env.TEAMROUTER_CONFIG || process.env.TEAMCLAUDE_CONFIG
  || (existsSync(renamedConfig) ? renamedConfig : join(configDir, 'teamclaude.json'));
let config;
let ready = false;
let reason = '';
let baseUrl;

async function healthy() {
  try {
    const response = await fetch(`${baseUrl}/teamclaude/status`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const status = await response.json();
    return Boolean(status.server && Array.isArray(status.accounts));
  } catch { return false; }
}

try {
  config = JSON.parse(readFileSync(configPath, 'utf8'));
  const port = config.proxy?.port || 3456;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid port');
  baseUrl = `http://127.0.0.1:${port}`;
  ready = await healthy();
  if (!ready) {
    // One proxy for every slot. A lifetime lock prevents simultaneous tabs from
    // starting competing servers. The dashboard can attach to this same server.
    const stateDir = join(process.env.XDG_STATE_HOME || join(homedir(), '.local/state'), 'agent-router');
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const logPath = join(stateDir, `teamclaude-${port}.log`);
    console.error(`[TeamClaude] Waiting for proxy on port ${port}; starting it if needed. Log: ${logPath}`);
    const log = openSync(logPath, 'a', 0o600);
    const child = spawn('flock', ['--nonblock', join(stateDir, `teamclaude-${port}.lock`),
      'teamclaude', 'server', '--headless'], {
      detached: true, stdio: ['ignore', log, log],
      env: { ...process.env, TEAMROUTER_CONFIG: configPath },
    });
    let startupError = false;
    child.on('error', () => { startupError = true; });
    child.unref();
    closeSync(log);
    const deadline = Date.now() + 15_000;
    while (!startupError && Date.now() < deadline) {
      if (await healthy()) { ready = true; break; }
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    if (!ready) reason = `proxy unavailable after startup wait (see ${logPath})`;
  }
  if (ready && ['codex', 'claude'].includes(client)) {
    const provider = client === 'codex' ? 'codex' : 'anthropic';
    const hasAccount = config.accounts?.some(account =>
      !account.disabled && (account.provider || 'anthropic') === provider);
    if (!hasAccount) { ready = false; reason = `no enabled ${client} account configured`; }
  }
} catch {
  reason = `cannot read valid TeamClaude configuration at ${configPath}`;
}

if (!ready) {
  if (['check', 'dashboard', 'manage'].includes(client)) {
    console.error(`[TeamClaude] ${reason}`);
    process.exit(1);
  }
  console.error(`[TeamClaude] ${reason}. Launching ${client} directly; account rotation is unavailable.`);
  run(client, client === 'codex' ? withCodexConfig(args, ['-c', 'model_provider="openai"']) : args);
}

if (client === 'check') {
  console.log(`TeamClaude ready at ${baseUrl}`);
  process.exit(0);
}
if (client === 'dashboard') {
  console.error('[TeamClaude] Quota monitor: s switches accounts, R reloads config, q detaches. Full controls: ./scripts/agent router --manage');
  run('teamclaude', ['attach'], { ...process.env, TEAMROUTER_CONFIG: configPath });
}
if (client === 'manage') {
  const env = { ...process.env, TEAMROUTER_CONFIG: configPath };
  const url = `${baseUrl}/teamclaude/dashboard`;
  const opened = process.env.WSL_DISTRO_NAME
    ? spawnSync('powershell.exe', ['-NoProfile', '-Command', `Start-Process '${url}'`], { stdio: 'ignore' })
    : spawnSync('teamclaude', ['dashboard'], { stdio: 'inherit', env });
  console.error(`Full controls: ${url}${opened.error || opened.status !== 0 ? ' (open this URL in your browser)' : ''}`);
  process.exit(opened.error || opened.status !== 0 ? 1 : 0);
}
if (client === 'claude') {
  // Authenticate to the local gateway, not with a second CLI-owned OAuth
  // refresh token. TeamClaude alone owns and rotates the upstream accounts.
  const env = {
    ...process.env,
    ANTHROPIC_BASE_URL: baseUrl,
    ANTHROPIC_AUTH_TOKEN: config.proxy?.apiKey || 'teamclaude-loopback',
  };
  delete env.ANTHROPIC_API_KEY;
  delete env.CLAUDE_CODE_OAUTH_TOKEN;
  run('teamclaude', ['run', '--no-mitm', '--', ...args], env);
}

const holdSeconds = Number(config.holdSeconds) || 0;
const timeoutMs = Math.max(300_000, (holdSeconds + 120) * 1000);
run('codex', withCodexConfig(args, [
  '-c', 'model_provider="teamclaude"',
  '-c', 'model_providers.teamclaude.name="teamclaude"',
  '-c', `model_providers.teamclaude.base_url="${baseUrl}/backend-api/codex"`,
  '-c', 'model_providers.teamclaude.wire_api="responses"',
  '-c', `model_providers.teamclaude.stream_idle_timeout_ms=${timeoutMs}`,
]));
