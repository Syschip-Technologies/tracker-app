import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { test, after } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'agent-launch-test-'));
const repo = join(root, 'repo with spaces');
const bin = join(root, 'bin');
const ops = join(root, 'ops');
const globalConfig = join(root, 'global-codex');
const externalProject = join(root, 'external project with spaces');
for (const path of [repo, bin, ops, globalConfig, externalProject, join(repo, '_slots/w1'), join(repo, 'tickets')]) {
  mkdirSync(path, { recursive: true });
}
cpSync(resolve('scripts'), join(repo, 'scripts'), { recursive: true });
writeFileSync(join(repo, 'AGENTS.override.md'), 'Repository rules sentinel.');
writeFileSync(join(repo, '_slots/w1/AGENTS.override.md'), 'Slot rules sentinel.');
writeFileSync(join(globalConfig, 'config.toml'), 'model_reasoning_effort = "high"\n');
writeFileSync(join(globalConfig, 'AGENTS.override.md'), 'Global slot rules must not reach external projects.');
mkdirSync(join(ops, 'codex-home/w1'), { recursive: true });
writeFileSync(join(ops, 'codex-home/w1/config.toml'), `model_reasoning_effort = "high"
[mcp_servers.serena]
command = "serena"
args = ["--context=codex"]
[mcp_servers.disabled]
enabled = false
command = "never"
`);
writeFileSync(join(ops, 'codex-home/w1/AGENTS.override.md'), 'Worker rules sentinel.');
const sessionId = '019f6603-2163-7911-a5f7-2cd4c3dceac2';
for (const slot of ['w1', 'planner', 'project']) {
  const home = slot === 'project' ? globalConfig : join(ops, 'codex-home', slot);
  mkdirSync(home, { recursive: true });
  const cwd = slot === 'project' ? externalProject : slot === 'planner' ? repo : join(repo, '_slots/w1');
  execFileSync('python3', ['-c', `
import sqlite3, sys
from pathlib import Path
home, cwd, session_id = sys.argv[1:]
rollout = Path(home) / 'session.jsonl'
rollout.write_text('{}\\n')
db = sqlite3.connect(str(Path(home) / 'state_5.sqlite'))
db.execute('CREATE TABLE threads (id TEXT, cwd TEXT, rollout_path TEXT, archived INTEGER, source TEXT, has_user_event INTEGER, updated_at INTEGER, created_at INTEGER, model_provider TEXT)')
base = [session_id, cwd, str(rollout), 0, 'cli', 0, 1, 1, 'openai']
db.execute('INSERT INTO threads VALUES (?,?,?,?,?,?,?,?,?)', base)
for index, change in enumerate([{3:1}, {4:'exec'}, {4:'subagent'}, {1:cwd+'/other'}, {2:str(rollout)+'.missing'}]):
    row = base.copy()
    row[0] = '00000000-0000-4000-8000-' + str(index).zfill(12)
    row[6] = 100 + index
    row[8] = 'teamclaude'
    for key, value in change.items(): row[key] = value
    db.execute('INSERT INTO threads VALUES (?,?,?,?,?,?,?,?,?)', row)
db.commit()
`, home, cwd, sessionId]);
}
const captureScript = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const mcp = args.indexOf('--mcp-config');
const payload = {cli: require('node:path').basename(process.argv[1]), args, cwd:process.cwd(),
  codexHome:process.env.CODEX_HOME, claudeHome:process.env.CLAUDE_CONFIG_DIR, cache:process.env.XDG_CACHE_HOME,
  gateway: process.env.ANTHROPIC_BASE_URL, hasGatewayToken: !!process.env.ANTHROPIC_AUTH_TOKEN,
  mcp: mcp < 0 ? undefined : JSON.parse(fs.readFileSync(args[mcp+1],'utf8'))};
fs.appendFileSync(process.env.TEST_CAPTURE, JSON.stringify(payload)+'\\n');
process.exit(Number(process.env.TEST_CLI_EXIT || 0));
`;
for (const cli of ['codex', 'claude', 'powershell.exe']) writeFileSync(join(bin, cli), captureScript, { mode: 0o755 });
writeFileSync(join(bin, 'teamclaude'), `#!/usr/bin/env node
const {spawnSync} = require('node:child_process');
const args=process.argv.slice(2);
if(args[0] === 'server') {
  const fs = require('node:fs');
  const config = JSON.parse(fs.readFileSync(process.env.TEAMROUTER_CONFIG, 'utf8'));
  fs.appendFileSync(process.env.TEST_SERVER_PIDS, process.pid+'\\n');
  fs.writeFileSync(process.env.TEST_SERVER_PIDS+'.terminal', JSON.stringify({stdin:!!process.stdin.isTTY,stdout:!!process.stdout.isTTY,args}));
  require('node:http').createServer((req,res) => {
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({server:{version:'test',pid:process.pid},accounts:[]}));
  }).listen(config.proxy.port, '127.0.0.1');
} else if(['attach','dashboard'].includes(args[0])) {
  require('node:fs').appendFileSync(process.env.TEST_CAPTURE, JSON.stringify({cli:'teamclaude',args,config:process.env.TEAMROUTER_CONFIG})+'\\n');
} else {
  if(args[0] !== 'run') process.exit(2);
  const r=spawnSync('claude',args.slice(args.indexOf('--')+1),{stdio:'inherit',env:process.env});
  process.exit(r.status ?? 1);
}
`, { mode: 0o755 });

const server = createServer((req, res) => {
  if (req.url !== '/teamclaude/status') { res.writeHead(404); res.end(); return; }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ server: { version: 'test' }, accounts: [] }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const configFile = join(root, 'teamclaude.json');
writeFileSync(configFile, JSON.stringify({ proxy: { port, apiKey: 'test-gateway-key' }, holdSeconds: 3600,
  accounts: [{provider:'codex'}, {provider:'anthropic'}] }));
const startedServerPids = join(root, 'server-pids');
after(() => {
  server.close();
  try {
    for (const pid of readFileSync(startedServerPids, 'utf8').trim().split('\n')) process.kill(Number(pid));
  } catch { /* best-effort cleanup */ }
  rmSync(root, { recursive: true, force: true });
});

let runNumber = 0;
async function run(argv, env = {}, entry = join(repo, 'scripts/agent')) {
  const capture = join(root, `capture-${++runNumber}.jsonl`);
  const child = spawn(entry, argv, { cwd: repo, env: { ...process.env,
    PATH: `${bin}:${process.env.PATH}`, OPS_DIR: ops, GLOBAL_CODEX_HOME: globalConfig,
    TEAMROUTER_CONFIG: configFile, TEST_CAPTURE: capture, AGENT_CLI: 'codex', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
  const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
  let launches = [];
  try { launches = readFileSync(capture, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch { /* skip non-JSON lines */ }
  return { code, stdout, stderr, launches };
}

test('resume keeps slot home, cwd, per-slot effort and routes config after subcommand', async () => {
  const r = await run(['r', 'w1']);
  assert.equal(r.code, 0, r.stderr);
  const [launch] = r.launches;
  assert.equal(launch.codexHome, join(ops, 'codex-home/w1'));
  assert.equal(launch.cwd, join(repo, '_slots/w1'));
  assert.deepEqual(launch.args.slice(0, 2), ['resume', sessionId]);
  assert.ok(launch.args.includes('model_reasoning_effort="high"'));
  assert.ok(launch.args.indexOf('model_provider="teamclaude"') > launch.args.indexOf('resume'));
  assert.ok(launch.args.includes('model_providers.teamclaude.stream_idle_timeout_ms=3720000'));
});

test('planner new/resume select the same CLI without a branch change', async () => {
  for (const command of ['new', 'resume']) {
    const r = await run([command, 'planner']);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.launches[0].cwd, repo);
    assert.equal(r.launches[0].codexHome, join(ops, 'codex-home/planner'));
    assert.ok(r.launches[0].args.includes('model_reasoning_effort="high"'));
    assert.equal(r.launches[0].args.includes(sessionId), command === 'resume');
  }
});

test('external project resume uses global history restricted to its directory', async () => {
  const r = await run(['project', externalProject, '--codex']);
  assert.equal(r.code, 0, r.stderr);
  const [launch] = r.launches;
  assert.equal(launch.cwd, externalProject);
  assert.equal(launch.codexHome, globalConfig);
  assert.deepEqual(launch.args.slice(0, 2), ['resume', sessionId]);
  assert.ok(launch.args.includes('model_reasoning_effort="high"'));
  const relative = await run(['project', '../external project with spaces']);
  assert.equal(relative.code, 0, relative.stderr);
  assert.equal(relative.launches[0].cwd, externalProject);
  const unknown = join(root, 'project without history');
  mkdirSync(unknown);
  const missing = await run(['project', unknown]);
  assert.notEqual(missing.code, 0);
  assert.equal(missing.launches.length, 0);
  assert.match(missing.stderr, /Cannot resume/);
});

test('external project supports new and Claude resume without slot instructions', async () => {
  for (const extra of [[], ['--new']]) {
    const r = await run(['project', externalProject, ...extra, '--claude']);
    assert.equal(r.code, 0, r.stderr);
    const [launch] = r.launches;
    assert.equal(launch.cwd, externalProject);
    assert.equal(launch.args.includes('--continue'), extra.length === 0);
    assert.doesNotMatch(launch.args.join(' '), /Repository rules sentinel|Worker rules sentinel|Global slot rules/);
  }
  const fresh = await run(['project', externalProject, '--new', '--codex']);
  assert.equal(fresh.code, 0, fresh.stderr);
  assert.ok(!fresh.launches[0].args.includes('resume'));
});

test('router keeps monitoring separate from opt-in full management', async () => {
  const monitor = await run(['router']);
  assert.equal(monitor.code, 0, monitor.stderr);
  assert.deepEqual(monitor.launches[0].args, ['attach']);
  assert.equal(monitor.launches[0].config, configFile);
  assert.match(monitor.stderr, /router --manage/);
  const manage = await run(['router', '--manage'], { WSL_DISTRO_NAME: '' });
  assert.equal(manage.code, 0, manage.stderr);
  assert.deepEqual(manage.launches[0].args, ['dashboard']);
  assert.equal(manage.launches[0].config, configFile);
  const windows = await run(['router', '--manage'], { WSL_DISTRO_NAME: 'test-wsl' });
  assert.equal(windows.code, 0, windows.stderr);
  assert.equal(windows.launches[0].cli, 'powershell.exe');
  assert.deepEqual(windows.launches[0].args, ['-NoProfile', '-Command', `Start-Process 'http://127.0.0.1:${port}/teamclaude/dashboard'`]);
  const bad = await run(['router', '--unknown']);
  assert.notEqual(bad.code, 0);
  assert.equal(bad.launches.length, 0);
  const full = await run(['router', '--full']);
  assert.equal(full.code, 1);
  assert.match(full.stderr, /requires an interactive terminal and tmux/);
  assert.equal(full.launches.length, 0);
});

test('Claude resume supplies both instruction layers and enabled MCP definitions', async () => {
  const r = await run(['r', 'w1'], { AGENT_CLI: 'claude' });
  assert.equal(r.code, 0, r.stderr);
  const [launch] = r.launches;
  assert.equal(launch.cli, 'claude');
  assert.equal(launch.cwd, join(repo, '_slots/w1'));
  assert.ok(launch.args.includes('--continue'));
  assert.equal(launch.gateway, `http://127.0.0.1:${port}`);
  assert.equal(launch.hasGatewayToken, true);
  const instructions = launch.args[launch.args.indexOf('--append-system-prompt') + 1];
  assert.match(instructions, /Slot rules sentinel/);
  assert.match(instructions, /Worker rules sentinel/);
  assert.deepEqual(Object.keys(launch.mcp.mcpServers), ['serena']);
  assert.deepEqual(launch.mcp.mcpServers.serena.args, ['--context=claude-code']);
  assert.ok(!launch.args.some(arg => arg.includes('gpt-') || arg.includes('model_reasoning_effort')));
});

test('worker goal launches retain Codex goal/xhigh and use plain acceptance prompt for Claude', async () => {
  // Exercise the shared launch boundary without touching real ticket branches.
  const prompt = '/goal Complete ticket; preserve "quotes" and $literal values.';
  for (const cli of ['codex', 'claude']) {
    const r = await run(['__launch', 'w1', 'goal', prompt], { AGENT_CLI: cli });
    assert.equal(r.code, 0, r.stderr);
    const args = r.launches[0].args;
    if (cli === 'codex') {
      assert.ok(args.includes('--enable') && args.includes('goals'));
      assert.ok(args.includes('model_reasoning_effort="xhigh"'));
      assert.ok(args.includes(prompt));
    } else {
      assert.ok(!args.includes('--enable'));
      assert.ok(args.includes(prompt.slice(6)));
      assert.match(r.stderr, /persistent \/goal engine is not available/);
    }
  }
});

test('invalid selector fails before launching a CLI', async () => {
  const r = await run(['new', 'planner'], { AGENT_CLI: 'typo' });
  assert.notEqual(r.code, 0);
  assert.equal(r.launches.length, 0);
  assert.match(r.stderr, /AGENT_CLI must be/);
});

test('unavailable router config falls back to direct Codex once, visibly', async () => {
  const r = await run(['r', 'w1'], { TEAMROUTER_CONFIG: join(root, 'missing.json') });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.launches.length, 1);
  assert.ok(r.launches[0].args.includes('model_provider="openai"'));
  assert.deepEqual(r.launches[0].args.slice(0, 2), ['resume', sessionId]);
  assert.match(r.stderr, /account rotation is unavailable/);
});

test('runtime failure is returned without replaying the task', async () => {
  const r = await run(['r', 'w1'], { TEST_CLI_EXIT: '7' });
  assert.equal(r.code, 7);
  assert.equal(r.launches.length, 1);
  assert.doesNotMatch(r.stderr, /Launching codex directly/);
});

test('standalone tcodex keeps literal prompt and places route before -- separator', async () => {
  const r = await run(['--', 'a literal $value; "quote"'], {}, join(repo, 'scripts/tcodex'));
  assert.equal(r.code, 0, r.stderr);
  const args = r.launches[0].args;
  assert.equal(args.at(-1), 'a literal $value; "quote"');
  assert.ok(args.indexOf('model_provider="teamclaude"') < args.indexOf('--'));
});

test('standalone resume resolves current-project history across provider changes', async () => {
  const r = await run(['resume', '--last', '--cd', join(repo, '_slots/w1')],
    { CODEX_HOME: join(ops, 'codex-home/w1') }, join(repo, 'scripts/tcodex'));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.launches[0].args.slice(0, 2), ['resume', sessionId]);
  assert.ok(r.launches[0].args.includes('model_provider="teamclaude"'));
});

test('simultaneous tabs wait for a single automatically started proxy', async () => {
  const reservation = createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const newPort = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const config = join(root, 'startup-config.json');
  writeFileSync(config, JSON.stringify({ proxy: {port: newPort}, accounts:[{provider:'codex'}] }));
  const env = { TEAMROUTER_CONFIG:config, TEST_SERVER_PIDS:startedServerPids, XDG_STATE_HOME:join(root,'state') };
  const results = await Promise.all([
    run(['r','w1'], env),
    run(['r','w1'], env),
  ]);
  for (const r of results) {
    assert.equal(r.code, 0, r.stderr);
    assert.ok(r.launches[0].args.includes(`model_providers.teamclaude.base_url="http://127.0.0.1:${newPort}/backend-api/codex"`));
    assert.doesNotMatch(r.stderr, /Launching codex directly/);
  }
  assert.equal(readFileSync(startedServerPids,'utf8').trim().split('\n').length, 1);
  if (process.platform === 'linux') {
    let tmuxAvailable = false;
    try { execFileSync('tmux', ['-V'], {stdio:'ignore'}); tmuxAvailable = true; } catch { /* headless fallback */ }
    if (tmuxAvailable) {
      const terminal = JSON.parse(readFileSync(startedServerPids+'.terminal','utf8'));
      assert.equal(terminal.stdin, true);
      assert.equal(terminal.stdout, true);
      assert.deepEqual(terminal.args, ['server']);
      const panePid = execFileSync('tmux', ['-S', join(root,'state/agent-router/teamclaude-tui.sock'),
        'display-message','-p','-t',`proxy-${newPort}:0.0`,'#{pane_pid}'], {encoding:'utf8'}).trim();
      assert.equal(panePid, readFileSync(startedServerPids,'utf8').trim());
    }
  }
});

test('shell launchers parse', () => {
  execFileSync('bash', ['-n', join(repo, 'scripts/agent')]);
  execFileSync('bash', ['-n', join(repo, 'scripts/lib/agent-cli.sh')]);
});

test('resume without history stops instead of creating a conversation', async () => {
  const r = await run(['r', 'w1'], { CODEX_HOME_ROOT: join(root, 'empty-homes') });
  assert.notEqual(r.code, 0);
  assert.equal(r.launches.length, 0);
  assert.match(r.stderr, /Cannot resume/);
});

test('resume aliases and fresh launch modes retain their distinct semantics', async () => {
  for (const command of [['resume', 'w1'], ['resume-planner']]) {
    const r = await run(command);
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(r.launches[0].args.slice(0, 2), ['resume', sessionId]);
  }
  for (const mode of ['new', 'standard']) {
    const r = await run(['__launch', 'w1', mode, 'Work package']);
    assert.equal(r.code, 0, r.stderr);
    assert.ok(!r.launches[0].args.includes('resume'));
    assert.ok(r.launches[0].args.includes('Work package'));
  }
});

test('Claude public resume and fresh-session aliases preserve command semantics', async () => {
  for (const argv of [['r','w1'], ['resume','w1'], ['r','planner'], ['resume-planner'],
    ['new','planner'], ['new-session','planner'], ['new','w1'], ['new-session','w1']]) {
    const r = await run(argv, { AGENT_CLI:'claude' });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.launches.length, 1);
    const launch = r.launches[0];
    assert.equal(launch.cli, 'claude');
    assert.equal(launch.args.includes('--continue'), !argv[0].startsWith('new'));
    assert.equal(launch.cwd, argv.includes('w1') ? join(repo,'_slots/w1') : repo);
    assert.ok(!launch.args.includes('--fork-session'));
  }
});

test('Claude terminal handoff preserves selector, history home, model and literal prompt', async () => {
  const r = await run(['-c', `
    source "$1/scripts/lib/agent-cli.sh"
    REPO_ROOT="$1"
    AGENT_CLI=claude
    CLAUDE_MODEL=sonnet
    CLAUDE_REASONING_EFFORT=high
    CLAUDE_CONFIG_DIR="$1/claude home"
    command="$(agent_command_string __launch w1 standard 'literal $text; "quotes"')"
    unset AGENT_CLI CLAUDE_MODEL CLAUDE_REASONING_EFFORT CLAUDE_CONFIG_DIR
    eval "$command"
  `, 'handoff', repo], {}, 'bash');
  assert.equal(r.code, 0, r.stderr);
  const [launch] = r.launches;
  assert.equal(launch.cli, 'claude');
  assert.equal(launch.claudeHome, join(repo, 'claude home'));
  assert.equal(launch.args[launch.args.indexOf('--model')+1], 'sonnet');
  assert.ok(launch.args.includes('literal $text; "quotes"'));
  assert.ok(!launch.args.includes('--continue'));
});

test('Claude unavailable router falls back once and retains resume', async () => {
  const r = await run(['r','w1'], { AGENT_CLI:'claude', TEAMROUTER_CONFIG:join(root,'missing.json') });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.launches.length, 1);
  assert.equal(r.launches[0].cli, 'claude');
  assert.ok(r.launches[0].args.includes('--continue'));
  assert.match(r.stderr, /Launching claude directly/);
});

test('CLI flags override environment before and after public launch commands', async () => {
  for (const argv of [['--claude','r','w1'], ['r','--claude','w1'],
    ['resume','w1','--claude'], ['new','w1','--claude'],
    ['new-session','--claude','planner'], ['resume-planner','--claude']]) {
    const r = await run(argv);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.launches[0].cli, 'claude');
    assert.equal(r.launches[0].args.includes('--continue'), !argv.includes('new') && !argv.includes('new-session'));
  }
  const r = await run(['r','w1','--codex'], { AGENT_CLI:'claude' });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.launches[0].cli, 'codex');
  assert.deepEqual(r.launches[0].args.slice(0,2), ['resume',sessionId]);
});

test('conflicting CLI flags fail before launching or allocating work', async () => {
  for (const argv of [['--codex','r','w1','--claude'],
    ['start-worker','T0001','w1','--claude','--codex']]) {
    const r = await run(argv);
    assert.notEqual(r.code, 0);
    assert.equal(r.launches.length, 0);
    assert.match(r.stderr, /Choose only one/);
  }
});

test('CLI selector does not consume unrelated command arguments or literals after --', async () => {
  const r = await run(['--claude','new','--','w1']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.launches[0].cli, 'claude');
  const unsupported = await run(['--claude','status']);
  assert.notEqual(unsupported.code, 0);
  assert.match(unsupported.stderr, /CLI-selection flags apply/);
});
