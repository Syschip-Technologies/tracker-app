# Standalone Windows PowerShell 5.1+ launcher. No repository scripts are called.
$ErrorActionPreference = 'Stop'
$AgentCli = 'codex' # codex | claude
if ($AgentCli -notin @('codex', 'claude')) { throw 'AgentCli must be codex or claude' }

# Embedded runtime is installed outside the repository on every launch.
# Existing slot CODEX_HOME directories remain the source of config and history.
$runtime = @'
import json, os, re, sqlite3, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from uuid import UUID

def run(argv, env=None):
    try:
        result = subprocess.call(argv, env=env)
        return result if result >= 0 else 128 - result
    except OSError as error:
        print(f'Cannot launch {argv[0]}: {error}', file=sys.stderr)
        return 127

def router():
    config_dir = Path(os.environ.get('XDG_CONFIG_HOME', str(Path.home()/'.config')))
    default = config_dir/'teamrouter.json'
    if not default.exists(): default = config_dir/'teamclaude.json'
    config_path = Path(os.environ.get('TEAMROUTER_CONFIG') or os.environ.get('TEAMCLAUDE_CONFIG') or default)
    config = json.loads(config_path.read_text())
    port = config.get('proxy', {}).get('port', 3456)
    if type(port) is not int or not 1 <= port <= 65535: raise ValueError('Invalid TeamClaude port')
    url = f'http://127.0.0.1:{port}'
    def healthy():
        try:
            with urlopen(url+'/teamclaude/status', timeout=1.5) as response:
                status = json.load(response)
                return bool(status.get('server')) and isinstance(status.get('accounts'), list)
        except Exception: return False
    if not healthy():
        state = Path(os.environ.get('XDG_STATE_HOME', str(Path.home()/'.local/state')))/'agent-router'
        state.mkdir(parents=True, exist_ok=True, mode=0o700)
        log_path = state/f'teamclaude-{port}.log'
        print(f'Starting TeamClaude; log: {log_path}', file=sys.stderr)
        with log_path.open('a') as log:
            os.chmod(log_path, 0o600)
            subprocess.Popen(['flock', '--nonblock', str(state/f'teamclaude-{port}.lock'),
                'teamclaude', 'server', '--headless'], stdin=subprocess.DEVNULL,
                stdout=log, stderr=log, start_new_session=True,
                env={**os.environ, 'TEAMROUTER_CONFIG': str(config_path)})
        deadline = time.monotonic()+15
        while time.monotonic() < deadline:
            if healthy(): break
            time.sleep(0.3)
        else: raise RuntimeError(f'TeamClaude unavailable; see {log_path}')
    return config, url

def resume_session(config_home, cwd):
    databases = [p for p in config_home.glob('state_*.sqlite') if re.fullmatch(r'state_\d+\.sqlite', p.name)]
    if not databases: raise RuntimeError('No Codex session index exists for this slot')
    database = max(databases, key=lambda p: int(p.stem.split('_')[1]))
    with sqlite3.connect(database.resolve().as_uri()+'?mode=ro', uri=True) as db:
        for sid, directory, rollout in db.execute("SELECT id,cwd,rollout_path FROM threads WHERE archived=0 AND source='cli' ORDER BY updated_at DESC,created_at DESC,id DESC"):
            if Path(directory).resolve() == cwd and Path(rollout).is_file(): return str(UUID(sid))
    raise RuntimeError('No existing Codex conversation for this directory; start a new conversation explicitly')

def main():
    mode, cli = sys.argv[1:3]
    config, url = None, None
    try: config, url = router()
    except Exception as error:
        print(f'TeamClaude: {error}', file=sys.stderr)
        if mode in ('check', 'dashboard'): return 1
        print(f'Launching {cli} directly using its own credentials.', file=sys.stderr)
    if mode == 'check':
        print(f'TeamClaude ready at {url}')
        return 0
    if mode == 'dashboard': return run(['teamclaude', 'attach'])
    repo = Path.home()/'projects/tracker-app'
    cwd = Path.home()/'projects/pickmyphone' if mode == 'pmp' else repo if mode == 'planner' else repo/'_slots'/mode
    if not cwd.is_dir(): raise RuntimeError(f'Missing directory: {cwd}')
    os.chdir(cwd)
    config_home = Path.home()/'.codex' if mode == 'pmp' else repo/'_ops/codex-home'/mode
    if config:
        provider = 'codex' if cli == 'codex' else 'anthropic'
        if not any(not a.get('disabled') and a.get('provider', 'anthropic') == provider for a in config.get('accounts', [])):
            print(f'No enabled {cli} account in TeamClaude; using direct credentials.', file=sys.stderr)
            config = None
    if cli == 'codex':
        session_id = resume_session(config_home, cwd.resolve())
        print(f'Resuming {mode}: {session_id}', flush=True)
        args = ['codex', 'resume', session_id, '--cd', str(cwd), '-c', 'model_reasoning_effort="high"']
        if config:
            timeout = max(300000, (int(config.get('holdSeconds') or 0)+120)*1000)
            for value in ['model_provider="teamclaude"', 'model_providers.teamclaude.name="teamclaude"',
                f'model_providers.teamclaude.base_url="{url}/backend-api/codex"',
                'model_providers.teamclaude.wire_api="responses"', f'model_providers.teamclaude.stream_idle_timeout_ms={timeout}']:
                args += ['-c', value]
        else: args += ['-c', 'model_provider="openai"']
        return run(args, {**os.environ, 'CODEX_HOME': str(config_home)})
    args = ['claude', '--continue', '--effort', os.environ.get('CLAUDE_REASONING_EFFORT', 'high')]
    if os.environ.get('CLAUDE_MODEL'): args += ['--model', os.environ['CLAUDE_MODEL']]
    # Repository CLAUDE.md is loaded by Claude itself; append the slot assignment.
    override = config_home/'AGENTS.override.md'
    if mode != 'pmp' and override.is_file(): args += ['--append-system-prompt', override.read_text()]
    env = dict(os.environ)
    if config:
        env['ANTHROPIC_BASE_URL'] = url
        env['ANTHROPIC_AUTH_TOKEN'] = config.get('proxy', {}).get('apiKey') or 'teamclaude-loopback'
        env.pop('ANTHROPIC_API_KEY', None)
        env.pop('CLAUDE_CODE_OAUTH_TOKEN', None)
    # Preserve enabled slot MCP configuration without calling repo helpers.
    import tomllib
    source = config_home/'config.toml'
    settings = tomllib.loads(source.read_text()) if source.is_file() else {}
    servers = {}
    for name, spec in settings.get('mcp_servers', {}).items():
        if spec.get('enabled', True) is False: continue
        if spec.get('command'):
            values = spec.get('args', [])
            if name == 'serena': values = [v.replace('--context=codex', '--context=claude-code') for v in values]
            servers[name] = dict(command=spec['command'], args=values, env=spec.get('env', {}))
        elif spec.get('url'):
            headers = dict(spec.get('http_headers', {}))
            for header, variable in spec.get('env_http_headers', {}).items():
                if os.environ.get(variable): headers[header] = os.environ[variable]
            token = os.environ.get(spec.get('bearer_token_env_var', ''))
            if token: headers['Authorization'] = 'Bearer '+token
            servers[name] = dict(type='http', url=spec['url'], headers=headers)
    with tempfile.TemporaryDirectory(prefix='amd-claude-') as directory:
        mcp = Path(directory)/'mcp.json'
        mcp.write_text(json.dumps({'mcpServers': servers}))
        mcp.chmod(0o600)
        args += ['--mcp-config', str(mcp)]
        env.update(MCP_TIMEOUT='120000', MCP_TOOL_TIMEOUT='120000')
        return run(args, env)

try: sys.exit(main())
except Exception as error:
    print(f'Launcher: {error}', file=sys.stderr)
    sys.exit(1)
'@

# Version each installation so rerunning this file cannot alter active tabs.
$launchId = [Guid]::NewGuid().ToString('N')
$runtimePath = '$HOME/.local/share/allmydays-terminal/' + $launchId + '.py'
$installer = "import base64,pathlib,sys; p=pathlib.Path.home()/'.local/share/allmydays-terminal'; p.mkdir(parents=True,exist_ok=True); (p/(sys.argv[1]+'.py')).write_bytes(base64.b64decode(sys.stdin.read()))"
$encodedRuntime = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($runtime.Replace("`r", '')))
$encodedRuntime | & wsl.exe --exec python3 -c $installer $launchId
if ($LASTEXITCODE -ne 0) { throw 'Could not install the embedded WSL launcher.' }

# Encode shell payloads so Windows Terminal cannot interpret their semicolons
# or newlines as additional tab commands. Keep stdin attached for interactive CLIs.
function Get-WslCommand([string]$Script) {
    $payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script.Replace("`r", '')))
    return "source <(printf %s $payload | base64 -d)"
}

$repo = '$HOME/projects/tracker-app'
$prepare = Get-WslCommand "python3 $runtimePath check $AgentCli"
& wsl.exe --exec bash -ic $prepare
if ($LASTEXITCODE -ne 0) {
    Write-Warning 'TeamClaude could not start. Agent tabs will use the launcher fallback and display any errors.'
}

$tabs = @(
    @{ Title = 'planner'; Command = "python3 $runtimePath planner $AgentCli"; Directory = $repo },
    @{ Title = 'w4'; Command = "python3 $runtimePath w4 $AgentCli"; Directory = $repo },
    @{ Title = 'w5'; Command = "python3 $runtimePath w5 $AgentCli"; Directory = $repo },
    @{ Title = 'w6'; Command = "python3 $runtimePath w6 $AgentCli"; Directory = $repo },
    @{ Title = 'pmp'; Command = "python3 $runtimePath pmp $AgentCli"; Directory = '$HOME/projects/pickmyphone' },
    @{ Title = 'TeamClaude'; Command = "python3 $runtimePath dashboard $AgentCli"; Directory = '$HOME' },
    @{ Title = 'WSL'; PlainWsl = $true }
)

$terminalArgs = @('-w', 'new')
foreach ($tab in $tabs) {
    if ($terminalArgs.Count -gt 2) { $terminalArgs += ';' }
    if ($tab.PlainWsl) {
        $terminalArgs += @('new-tab', '--title', $tab.Title, '--suppressApplicationTitle',
            'wsl.exe', '--cd', '~')
        continue
    }
    $script = @'
set +e
if cd "__DIRECTORY__"; then
    __COMMAND__
    result=$?
    if [ "$result" -ne 0 ]; then
        printf '\nCommand exited with code %s. This tab is staying open.\n' "$result"
    fi
fi
exec bash -i
'@
    $script = $script.Replace('__DIRECTORY__', $tab.Directory).Replace('__COMMAND__', $tab.Command)
    $terminalArgs += @('new-tab', '--title', $tab.Title, '--suppressApplicationTitle',
        'wsl.exe', '--exec', 'bash', '-ic', (Get-WslCommand $script))
}

# ADB startup is idempotent; avoid disconnecting devices used by other slots.
$adb = 'C:\Users\rohit\Downloads\platform-tools-latest-windows\platform-tools\adb.exe'
if (Test-Path -LiteralPath $adb) {
    $adbCommands = "& '$adb' start-server`nif (`$LASTEXITCODE -eq 0) { & '$adb' devices }"
    $encodedAdb = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($adbCommands))
    Start-Process powershell.exe -ArgumentList "-NoExit -EncodedCommand $encodedAdb"
} else {
    Write-Warning "ADB not found at $adb"
}

# Exactly one terminal invocation. No retry or automatic tab-recreation loop.
& wt.exe @terminalArgs
if ($LASTEXITCODE -ne 0) {
    throw "Windows Terminal failed to launch (exit $LASTEXITCODE)."
}
