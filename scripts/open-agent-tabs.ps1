# Run from Windows PowerShell. Every agent waits for the shared TeamClaude proxy.
wsl.exe true

$repo = '~/projects/tracker-app'
$router = "cd $repo`n./scripts/agent router`nexec bash"
$planner = "cd $repo`n./scripts/agent r planner`nexec bash"
$w4 = "cd $repo`n./scripts/agent r w4`nexec bash"
$w5 = "cd $repo`n./scripts/agent r w5`nexec bash"
$w6 = "cd $repo`n./scripts/agent r w6`nexec bash"
# PickMyPhone also routes through the executable wrapper, retaining its own cwd.
$pmp = 'cd ~/projects/pickmyphone' + "`n" + '$HOME/.local/bin/tcodex resume' + "`nexec bash"

wt.exe -w new `
  new-tab --title 'TeamClaude' --suppressApplicationTitle wsl.exe bash -ic $router `; `
  new-tab --title 'planner' --suppressApplicationTitle wsl.exe bash -ic $planner `; `
  new-tab --title 'w4' --suppressApplicationTitle wsl.exe bash -ic $w4 `; `
  new-tab --title 'w5' --suppressApplicationTitle wsl.exe bash -ic $w5 `; `
  new-tab --title 'w6' --suppressApplicationTitle wsl.exe bash -ic $w6 `; `
  new-tab --title 'pmp' --suppressApplicationTitle wsl.exe bash -ic $pmp `; `
  new-tab --title 'shell' --suppressApplicationTitle wsl.exe bash -ic "cd $repo && exec bash"
