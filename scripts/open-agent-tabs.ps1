# Windows PowerShell 5.1+ workspace layout; scripts/agent owns agent behavior.
$ErrorActionPreference = 'Stop'
$AgentCli = 'codex' # codex | claude; change this one line to select the CLI.
if ($AgentCli -notin @('codex', 'claude')) { throw 'AgentCli must be codex or claude' }
$repo = '$HOME/projects/tracker-app'

# Encode shell payloads so Windows Terminal cannot interpret their semicolons
# or newlines as additional tab commands. Keep stdin attached to interactive CLIs.
function Get-WslCommand([string]$Script) {
    $payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script.Replace("`r", '')))
    return "source <(printf %s $payload | base64 -d)"
}

$tabs = @(
    @{ Title = 'planner'; Agent = $true; Command = "./scripts/agent r planner --$AgentCli" },
    @{ Title = 'w4'; Agent = $true; Command = "./scripts/agent r w4 --$AgentCli" },
    @{ Title = 'w5'; Agent = $true; Command = "./scripts/agent r w5 --$AgentCli" },
    @{ Title = 'w6'; Agent = $true; Command = "./scripts/agent r w6 --$AgentCli" },
    @{ Title = 'pmp'; Agent = $true; Directory = '$HOME/projects/pickmyphone'; Command = "`"$repo/scripts/agent`" project `"`$PWD`" --$AgentCli" },
    @{ Title = 'TeamClaude'; Command = './scripts/agent router' },
    @{ Title = 'WSL'; Command = '' }
)

$terminalArgs = @('-w', 'new')
foreach ($tab in $tabs) {
    if ($terminalArgs.Count -gt 2) { $terminalArgs += ';' }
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
    $directory = if ($tab.Directory) { $tab.Directory } else { $repo }
    $script = $script.Replace('__DIRECTORY__', $directory).Replace('__COMMAND__', $tab.Command)
    # Codex owns its live title (including the working spinner); the assigned
    # title is only the initial label. Other tabs keep their fixed names.
    $titleMode = if ($tab.Agent -and $AgentCli -eq 'codex') { '--useApplicationTitle' } else { '--suppressApplicationTitle' }
    $terminalArgs += @('new-tab', '--title', $tab.Title, $titleMode,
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

# Exactly one terminal invocation; exited agents leave a normal interactive shell.
& wt.exe @terminalArgs
if ($LASTEXITCODE -ne 0) {
    throw "Windows Terminal failed to launch (exit $LASTEXITCODE)."
}
