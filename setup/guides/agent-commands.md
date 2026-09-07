# Agent Commands

These commands assume `setup/templates/scripts/agent` has been copied to `scripts/agent`.

## First Reads

Each agent session should read:

- `STRUCTURE.md` for the project map.
- `AGENTS.override.md` for rules and working method.
- The assigned `tickets/T####__*.md` file.

## Human Flow

```bash
./scripts/agent init
./scripts/agent plan ui|api|ui+api "Title"
./scripts/agent start-worker T#### [wN]
```

When a ticket is ready to land, tell the worker to run the end process:

```bash
./scripts/agent sync wN
pnpm -s gate
./scripts/agent pr wN
```

## Core Commands

- `./scripts/agent init` - create/update independent slot clones and ops directories.
- `./scripts/agent plan ui|api|ui+api "Title"` - open Planner; Planner writes ticket files only.
- `./scripts/agent start-worker T#### [wN]` - start Worker in a new terminal, auto-picking a free slot when possible.
- `./scripts/agent start wN T####` - start Worker in the current terminal.
- `./scripts/agent resume planner|wN` - resume the latest session.
- `./scripts/agent r planner|wN` - short resume alias.
- `./scripts/agent new-session planner|wN` - start a fresh session while keeping resume available later.
- `./scripts/agent dev root|wN [--force]` - run a dev server and write logs under the ops directory.
- `./scripts/agent pw-open root|wN` - open/reuse a headed Playwright CLI browser.
- `./scripts/agent pw root|wN <command...>` - run Playwright CLI commands against the named profile.
- `./scripts/agent pw-login root|wN` - repair/login the named browser profile.
- `./scripts/agent pw-auth` - sync an authenticated root/planner profile to worker profiles.
- `./scripts/agent sync wN` - merge latest base into the worker branch.
- `./scripts/agent pr wN` - push the worker branch and open a PR compare URL.
- `./scripts/agent status` - show slot, branch, and ticket state.

## Defaults and Overrides

Recommended default for new repos:

```bash
~/projects/<app>/main
~/projects/<app>/w1..w5
~/projects/<app>/ops
```

When `scripts/agent` runs from `main/`, it defaults to `..` for slot clones and `../ops`. The planner is the `main/` checkout, not a separate clone.

`./scripts/agent init` requires `remote.origin.url` and `origin/<base-branch>` because worker slots are created as independent clones. Commit and push the base branch before initializing slots.

Override paths when your folder names differ:

```bash
SLOT_BASE="$HOME/projects/myapp" \
OPS_DIR="$HOME/projects/myapp/ops" \
./scripts/agent init
```

Legacy internal layout is still supported:

```bash
SLOT_BASE="$PWD/_slots" OPS_DIR="$PWD/_ops" ./scripts/agent init
```

If commands are launched from a worker clone and the main checkout is not `../main`, set `INTEGRATION_ROOT` to the main checkout:

```bash
INTEGRATION_ROOT="$HOME/projects/myapp/main" ./scripts/agent status
```

## Worker Done Criteria

- Code changes are scoped to the ticket.
- `pnpm -s gate` passes before landing.
- UI work includes Playwright CLI screenshots and console review when requested by project rules.
- The worker syncs before opening a PR.
- The worker never merges directly to the base branch.
