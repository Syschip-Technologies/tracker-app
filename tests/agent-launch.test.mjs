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
for (const path of [repo, bin, ops, globalConfig, join(repo, '_slots/w1'), join(repo, 'tickets')]) {
  mkdirSync(path, { recursive: true });
}
cpSync(resolve('scripts'), join(repo, 'scripts'), { recursive: true });
writeFileSync(join(repo, 'AGENTS.override.md'), 'Repository rules sentinel.');
writeFileSync(join(repo, '_slots/w1/AGENTS.override.md'), 'Slot rules sentinel.');
writeFileSync(join(globalConfig, 'config.toml'), 'model_reasoning_effort = "high"\n');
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
const captureScript = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const mcp = args.indexOf('--mcp-config');
const payload = {cli: require('node:path').basename(process.argv[1]), args, cwd:process.cwd(),
  codexHome:process.env.CODEX_HOME, cache:process.env.XDG_CACHE_HOME,
  gateway: process.env.ANTHROPIC_BASE_URL, hasGatewayToken: !!process.env.ANTHROPIC_AUTH_TOKEN,
  mcp: mcp < 0 ? undefined : JSON.parse(fs.readFileSync(args[mcp+1],'utf8'))};
fs.appendFileSync(process.env.TEST_CAPTURE, JSON.stringify(payload)+'\\n');
process.exit(Number(process.env.TEST_CLI_EXIT || 0));
`;
for (const cli of ['codex', 'claude']) writeFileSync(join(bin, cli), captureScript, { mode: 0o755 });
writeFileSync(join(bin, 'teamclaude'), `#!/usr/bin/env node
const {spawnSync} = require('node:child_process');
const args=process.argv.slice(2);
if(args[0] === 'server') {
  const fs = require('node:fs');
  const config = JSON.parse(fs.readFileSync(process.env.TEAMROUTER_CONFIG, 'utf8'));
  fs.appendFileSync(process.env.TEST_SERVER_PIDS, process.pid+'\\n');
  require('node:http').createServer((req,res) => {
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({server:{version:'test'},accounts:[]}));
  }).listen(config.proxy.port, '127.0.0.1');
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
  } catch {}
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
  try { launches = readFileSync(capture, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch {}
  return { code, stdout, stderr, launches };
}

test('resume keeps slot home, cwd, per-slot effort and routes config after subcommand', async () => {
  const r = await run(['r', 'w1']);
  assert.equal(r.code, 0, r.stderr);
  const [launch] = r.launches;
  assert.equal(launch.codexHome, join(ops, 'codex-home/w1'));
  assert.equal(launch.cwd, join(repo, '_slots/w1'));
  assert.deepEqual(launch.args.slice(0, 2), ['resume', '--last']);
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
  }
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
});

test('shell launchers parse', () => {
  execFileSync('bash', ['-n', join(repo, 'scripts/agent')]);
  execFileSync('bash', ['-n', join(repo, 'scripts/lib/agent-cli.sh')]);
});
