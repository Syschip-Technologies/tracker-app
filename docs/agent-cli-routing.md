# Agent CLI and quota routing

The root `scripts/agent` is the launcher for all slots. Change its single
`AGENT_CLI` default to `codex` or `claude`, or override it for one invocation:

```bash
./scripts/agent r w6 --claude
./scripts/agent --codex new w6
./scripts/agent start-worker T0031 w5 --claude --goal
AGENT_CLI=claude ./scripts/agent r w5
AGENT_CLI=codex ./scripts/agent start-worker T0031 w5 --goal
./scripts/agent router
./scripts/agent router --manage
./scripts/agent project "$HOME/projects/pickmyphone" --codex
./scripts/agent project "$HOME/projects/pickmyphone" --new --claude
```

`--codex` / `--claude` override the environment and file default for one launch.
They work before the command or among arguments to `plan`, `start-worker`,
`start`, `new`/`new-session`, `r`/`resume`/`resume-planner`, and `project`.
The choice carries into newly opened worker terminals. Conflicting flags fail.
Use `--` before literal arguments to prevent their interpretation as flags.
Resume uses the selected CLI's own history in that slot. Switching CLIs starts
from their separate conversation histories while sharing the slot's files.

For a persistent default, change `AGENT_CLI="${AGENT_CLI:-codex}"` near the
top of `scripts/agent` to use `claude` after `:-` (or back to `codex`).
Alternatively, `export AGENT_CLI=claude` selects Claude for the current shell
and its children; `unset AGENT_CLI` restores the script default. An exported
value takes precedence over the file default. Always invoke the root launcher.

`plan`, `start-worker`, `start`, `new`/`new-session`, and `r`/`resume` all use
that selector. Git, tickets, dev servers, mobile, sync and PR commands keep their
existing behavior. Use the root launcher when a clone still has an older copy.
Provider/model overrides survive creation of a new Windows Terminal tab.
`project <directory>` resumes the chosen CLI in that directory using its global
configuration and the ordinary high-effort model default. `--new` starts fresh.
It does not allocate a slot, change branches, or inject All My Days slot rules.
For both CLIs, resume stays in the selected slot and leaves its current Git
branch unchanged. It does not filter conversations by branch or check out an
older branch. `start`/`start-worker` retain the existing ticket-branch setup;
`new` starts a fresh conversation without changing the branch.

## Sessions and instructions

- Codex keeps the existing per-slot `CODEX_HOME`, config, history and credentials.
  Ordinary launches use high effort; ticket workers use xhigh; worker resume
  reads the slot's configured effort. Existing `CODEX_*` overrides still work.
  Resume resolves an explicit session ID from the slot's read-only Codex index,
  independent of provider, restricted to this directory and interactive sessions.
  This avoids Codex's provider-filtered `resume --last` silently
  opening a new conversation after switching to TeamClaude. Archived sessions,
  subagents and other directories are excluded. Missing/incompatible
  history stops with an error; use `new` deliberately to start fresh. History is
  never rewritten, and direct-provider fallback uses the same selected ID.
- Claude keeps its native settings/login/history. Its `--continue` is scoped to
  the slot directory. New ticket workers start a fresh conversation in the same
  branch workflow. Claude loads the canonical repository and worker/planner
  instructions explicitly. Enabled slot MCP entries are translated to a private
  temporary JSON file; Serena uses its Claude context. Other native Claude
  settings remain in effect. Skills remain at `~/.agents/skills`; the injected
  instructions direct Claude there without copying the library.
- Claude defaults to its configured model and high effort. Optional
  `CLAUDE_MODEL` and `CLAUDE_REASONING_EFFORT` override those choices.
  `CLAUDE_CONFIG_DIR`, when set, survives new-terminal launches so resume uses
  the same Claude history store. A slot needs its own Claude conversation before
  there is anything for `r` to continue; Codex conversations are not imported.
- Changing CLI does **not** convert conversations. Each CLI resumes its own
  history. Both work on the same slot files/branch; do not run both concurrently
  against a slot. `--goal` uses Codex's actual goal engine in Codex. In Claude it
  supplies the same completion criteria as a normal autonomous task, not a
  persistent cross-turn goal engine or an infinite restart loop.

## TeamClaude

Both providers use the existing TeamClaude account pools. Codex uses the
documented `/backend-api/codex` Responses route. Claude uses base-URL routing
and the local gateway credential, so the proxy owns upstream OAuth refreshes.
Credentials are never copied into repository files or command arguments.

The standalone `~/.local/bin/tcodex` points to an installed copy under
`~/.local/share/codex-router/` containing `tcodex`, `teamclaude-client.mjs`, and
`codex-resume-session.py`. It does not depend on this checkout.
`tcodex resume` and `tcodex resume --last` resolve this directory's existing
session across providers. Explicit IDs and picker/search options remain supported.
Plain `codex` still uses native configuration/authentication; use `tcodex` for
TeamClaude routing outside slot commands.
The standalone `~/.local/bin/tclaude` similarly points to
`~/.local/share/codex-router/tclaude` and uses the same installed helper. Run
`tclaude` from any repository for a new Claude conversation, `tclaude --continue`
for Claude's latest conversation in that directory, or `tclaude --resume` for
Claude's session picker. Arguments are passed through unchanged; these standalone
Claude commands use Claude's native session selection, not the slot launcher's
branch-aware selection. Neither global wrapper depends on this checkout.
Refresh the installed wrappers/helper when updating their implementation.
Remove any older `tcodex` shell function with `unset -f tcodex` in existing
shells; shell functions take precedence over executables.

Each launch checks the proxy. If unavailable and tmux is installed, it starts the
full server TUI in a detached, persistent tmux session under a lifetime `flock`.
Without tmux, ordinary agent launches retain the headless startup fallback.
Startup waits up to about 15 seconds. Simultaneous tabs share that server.
`./scripts/agent router --full` reveals the full TUI: `p` probes quotas and `g`
opens settings. Detach with `Ctrl-b` then `d`, or close the terminal tab; `q`
stops the server. The dedicated tmux socket is
`~/.local/state/agent-router/teamclaude-tui.sock` (respecting `XDG_STATE_HOME`)
and ignores personal tmux configuration. The Windows workspace launcher uses
this full mode; agents can safely start first because they create the same TUI.
If an older/external server already owns the port, full mode offers a one-time
`restart` prompt. Wait for active requests to finish before confirming. It verifies
the same-user TeamClaude PID and never kills an arbitrary listener; a supervised
server that restarts itself is reported instead of entering a restart loop.
Enter without `restart` opens the limited monitor and leaves the server running.
`./scripts/agent router` attaches its live quota monitor;
closing the monitor does not stop routing. Its smaller command set is intentional
upstream behavior: `s` switches accounts, `R` reloads config, and `q` detaches.
It cannot edit configuration or manually probe quotas. `./scripts/agent router --manage` opens the full
browser dashboard against the same running proxy (using the Windows browser
when launched from WSL), without restarting it or interrupting requests.
Startup logs live under
`~/.local/state/agent-router/` (or `$XDG_STATE_HOME/agent-router`).

If configuration/server startup is unavailable, the launcher explicitly warns
and falls back to the selected CLI's normal credentials, without pooled quota
rotation. A failure **after the CLI has started** is returned unchanged, never
automatically replayed: it could have already modified files. Relaunch/resume
after correcting a model/authentication error. This avoids double execution.

Account selection, 429 failover, refresh and exhaustion waiting belong to
TeamClaude. Keep the existing priority-0 main account, priority-1 backups and
98% threshold. `holdSeconds: 3600` allows up to one hour waiting for capacity;
both client timeouts cover this wait. No extra-usage billing is enabled by
the launcher. If every account stays exhausted beyond that hour, manual
continuation may be needed. Mid-stream provider failures are not guaranteed
to be transparently recoverable.

TeamClaude 1.1.22 reads `holdSeconds` when its server starts; reloading account
configuration does not update that wait. Restart the server after changing it,
when no workers have outstanding requests. The launcher never kills an existing
server or worker to apply settings.

`scripts/open-agent-tabs.ps1` is the Windows workspace layout, copied to
`C:\Users\rohit\Desktop\tracker-app-no-servers.ps1`. Its `$AgentCli` line selects
Codex or Claude and passes that flag to the root `scripts/agent` for all agent
tabs. PowerShell owns only tab order/titles, Windows Terminal argument transport,
keeping an interactive shell after exit, and Windows ADB startup. The root
launcher owns routing, session selection, models, instructions, and MCP config.
PickMyPhone uses `project`; the plain WSL tab opens in `~/projects/tracker-app`.
This intentionally depends on the root checkout and installs no embedded runtime.
One Windows Terminal invocation opens the workspace; no tab-recreation loop runs.
Codex tabs allow application-title updates so its working spinner remains visible;
their assigned names are initial labels, then Codex supplies its configured title.
Claude, TeamClaude, and plain WSL tabs retain fixed assigned titles.
Shell initialization must work independently of this launcher. In this WSL
installation, `~/.bashrc` gives fnm an owned private cache directory when the
inherited `XDG_RUNTIME_DIR` is missing, rather than assuming `/run/user/1001`
survives WSL restarts. No app dev servers are launched.

## Local Security Workflows

The shared `~/.agents/skills/codex-security/SKILL.md` is the only discoverable
Security entry point. It routes to the 15 official workflows in
`~/.local/share/codex-security/0.1.95`, extracted unchanged from
`@openai/codex-security@0.1.31`. Keep that package outside skill discovery and
preserve its full layout for relative references and terminal helpers.

No Security-specific plugin/app feature overrides are set in the planner;
Codex's effective defaults and other configuration layers apply. This setup
does not enforce cloud-plugin synchronization isolation. No Security MCP
server is configured.
Use the current agent and the workflows' terminal/prompt-only paths; respect
existing delegation settings. Explicit deep scans use the isolated launcher below;
do not try to perform managed Deep with the ordinary session's missing MCP tools.

### On-Demand Deep Scans

```bash
./scripts/agent security-deep root --dry-run
./scripts/agent security-deep w6 --path server/api --dry-run
# Explicitly launch inference only when ready:
./scripts/agent security-deep w6 --path server/api
```

`scripts/security-deep.mjs` runs the pinned official CLI
`@openai/codex-security@0.1.31`, installed outside application dependencies:

```bash
npm install --prefix "$HOME/.local/share/codex-security/cli-0.1.31" \
  --no-audit --no-fund --ignore-scripts @openai/codex-security@0.1.31
```

The launcher targets the selected current checkout, including uncommitted changes;
it never changes branches, resumes ordinary conversations, patches code, or
publishes findings. Avoid editing that checkout during a scan: the recorded
branch/revision/dirty flag describe its starting state, not an immutable snapshot.
`--path` is repeatable and accepts existing checkout-relative directories;
absolute paths, files, and paths/symlinks escaping the checkout are rejected.
This command always runs the Codex scanner regardless of `AGENT_CLI`.

Defaults: the `scripts/agent` worker model, `high` effort, 2 discovery workers,
0 nested subagents, 6 discovery runs, 1 discovery hour, stop after 2 runs without
new findings or 2 consecutive errors. Options allow 1-4 workers, 1-20 runs,
up to 4 discovery hours, a different model, and `high|xhigh` effort. Use
`./scripts/agent security-deep root --help` for flags. These caps bound work,
not exact token cost or quota consumption. Finalization gets 20 extra minutes,
then the launcher interrupts the process group and allows 30 seconds for cleanup
before killing it. Cancellation/deadline artifacts can have incomplete coverage.
A shared nonblocking `flock` prevents concurrent launcher deep scans.

TeamClaude readiness/startup uses the existing client helper; the scanner itself
uses the equivalent loopback Responses provider, gateway token, and quota-aware
idle timeout. No fallback to direct Codex credentials is permitted. Routing and
quota exhaustion are owned by TeamClaude, including its existing hold behavior;
the launcher never replays a failed scan. Trusted Access/model entitlement still
depends on the routed upstream account and is not verified by a dry-run.

Each invocation creates a private directory beneath
`${XDG_STATE_HOME:-$HOME/.local/state}/all-my-days/security-deep/`, with
`invocation.json`, credential-free `scan-config.json`, `results/`, and isolated
runtime state. The state path must be outside Git checkouts. Keep these artifacts
private; they can contain source excerpts, findings, and transcripts. Nothing is
automatically uploaded as a report, but inference necessarily sends reviewed code
to the accounts' upstream model service through local TeamClaude.

The official CLI's pinned Codex runtime enables its local Security plugin and
multi-agent mode **only inside that invocation**. Normal slot configurations are
untouched. The scanner gets fresh homes, file-only credential storage, no copied
ChatGPT auth, no inherited cloud secrets/telemetry/publication hooks, and only a
local gateway API key. It cannot authenticate as the user's web account to sync
web-installed plugins/apps. Scanner-only `remote_plugin`, `apps`, and
`plugin_sharing` overrides are additional restrictions, not the isolation
mechanism. No permanent MCP server or ordinary slot subagents are enabled.

The launcher denies sandbox approval escalation and preserves the official scan
permission profile; it is not a separate OS security principal. Scan only trusted,
authorized code. Node 22.13+/24/26, Python 3.10+, Git, `flock`, and the official
runtime's Linux Bubblewrap/user-namespace support are prerequisites. Do not
disable sandboxing to bypass a failed preflight.

`--dry-run` validates local scope, configuration, provider selection, and limits;
it does not start the proxy, Codex, plugin server, or model calls and does not
verify live auth, model access, Python, or sandbox support. Scan exit codes are
propagated; lock contention is 75, launcher interruption is 130. A zero exit code
is not a declaration that the app is secure: read `results/report.md` and the
canonical findings/coverage/manifest, including coverage limitations.

Restart Codex after changing skill discovery or feature configuration. Updates
are explicit: replace the local package and update the entry point's version
path together; no automatic download or cloud installation is configured.

## Checks

```bash
node --test tests/agent-launch.test.mjs
node scripts/teamclaude-client.mjs check
tcodex --version
```

Sources: [TeamClaude accounts and Codex routing](https://github.com/KarpelesLab/teamclaude/blob/master/docs/accounts.md),
[quota/hold behavior](https://github.com/KarpelesLab/teamclaude/blob/master/docs/quota.md),
[Claude gateway authentication](https://code.claude.com/docs/en/llm-gateway-connect).
