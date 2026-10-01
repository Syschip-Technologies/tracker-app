# Windows PowerShell 5.1+. Uses the CLI selected in scripts/agent.
$ErrorActionPreference = 'Stop'

# Encode shell payloads so Windows Terminal cannot interpret their semicolons
# or newlines as additional tab commands. Keep stdin attached for interactive CLIs.
function Get-WslCommand([string]$Script) {
    $payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script.Replace("`r", '')))
    return "source <(printf %s $payload | base64 -d)"
}

$repo = '$HOME/projects/tracker-app'
$prepare = Get-WslCommand @'
cd "$HOME/projects/tracker-app" || exit 1
node scripts/teamclaude-client.mjs check
'@
& wsl.exe --exec bash -ic $prepare
if ($LASTEXITCODE -ne 0) {
    Write-Warning 'TeamClaude could not start. Agent tabs will use the launcher fallback and display any errors.'
}

$tabs = @(
    @{ Title = 'planner'; Command = './scripts/agent r planner'; Directory = $repo },
    @{ Title = 'w4'; Command = './scripts/agent r w4'; Directory = $repo },
    @{ Title = 'w5'; Command = './scripts/agent r w5'; Directory = $repo },
    @{ Title = 'w6'; Command = './scripts/agent r w6'; Directory = $repo },
    @{ Title = 'pmp'; Command = '$HOME/.local/bin/tcodex resume'; Directory = '$HOME/projects/pickmyphone' },
    @{ Title = 'TeamClaude'; Command = './scripts/agent router'; Directory = $repo },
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
exec bash --noprofile --norc -i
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
