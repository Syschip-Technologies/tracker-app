# AI Parallel Development

This guide sets up a repo so multiple AI workers can build in parallel without fighting the editor, Git, browser state, or each other.

## Recommended Layout

Use one parent folder per app:

```text
~/projects/<app>/
  main/                            # integration checkout, source of tickets, planner slot
  w1/                              # independent worker clone
  w2/
  w3/
  w4/
  w5/
  ops/
    codex-home/planner/
    codex-home/w1/
    auth/pw-cli-profile/root/
    auth/pw-cli-profile/w1/
    artifacts/
    dev_logs/
```

This is better than putting worker checkouts under `main/_slots` because tools opened at the main repo no longer scan every worker checkout, generated Nuxt folder, browser profile, Codex cache, and log file. The parent `<app>/` folder keeps the whole system organized under `~/projects` without making `main/` responsible for ops state.

The planner slot is the `main/` checkout. It owns `tickets/` and integration decisions. Workers get separate independent clones as direct siblings (`w1`, `w2`, etc.). Do not use `git worktree` for worker slots; clone slots stay connected through `./scripts/agent sync`, normal branch pushes, and PRs.

Legacy fallback:

```text
<app>/_slots/w1..w5
<app>/_ops/
```

Use it only when sibling directories are inconvenient. If you use it, keep aggressive VS Code watcher/search exclusions.

## Roles

- **Human:** chooses priorities, approves tickets, decides when to land.
- **Planner:** runs from `main/` and turns intent into ticket files under `tickets/` only.
- **Worker:** implements one ticket in one independent clone, verifies it, then opens a PR.

This separation keeps planning, implementation, and landing decisions explicit.

## Setup

Prerequisites: `git`, `pnpm`, the Codex CLI, and `playwright-cli` available on `PATH`. The deployment/runtime guides may add app-specific CLIs such as `wrangler`.

From `~/projects/<app>/main`, after the repo has an `origin` remote and the base branch has been pushed:

```bash
mkdir -p scripts .vscode
cp setup/templates/scripts/agent scripts/agent
cp setup/templates/scripts/pw-open scripts/pw-open
cp setup/templates/scripts/pw-auth scripts/pw-auth
cp setup/templates/scripts/pw-install scripts/pw-install
chmod +x scripts/agent scripts/pw-open scripts/pw-auth scripts/pw-install
cp setup/templates/vscode/main-settings.json .vscode/settings.json
cat setup/templates/gitignore-ai-workflow.txt >> .gitignore
./scripts/agent init
```

`./scripts/agent init` creates each worker slot with `git clone <origin> ../wN`, then checks out a slot branch from `origin/<base-branch>`. It intentionally does not use `git worktree`.

After `init`, each clone can receive the slot VS Code settings:

```bash
for slot in w1 w2 w3 w4 w5; do
  mkdir -p "../$slot/.vscode"
  cp setup/templates/vscode/slot-settings.json "../$slot/.vscode/settings.json"
done
```

If you sometimes open the parent folder, install parent-level watcher exclusions:

```bash
mkdir -p ../.vscode
cp setup/templates/vscode/parent-settings.json ../.vscode/settings.json
```

Optional overrides:

```bash
SLOT_BASE=.. OPS_DIR=../ops ./scripts/agent init
```

The template defaults to `..` for slot clones and `../ops` when the repo checkout is named `main`. Override paths only when your folder names differ.

## Normal Workflow

```bash
./scripts/agent plan ui "Improve journal mobile sheet"
./scripts/agent start-worker T0001 w1
./scripts/agent dev w1
./scripts/agent pw-open w1
```

When the worker says the ticket is ready to land:

```bash
./scripts/agent sync w1
pnpm -s gate
./scripts/agent pr w1
```

Workers should not merge directly to the base branch.

## Editor and Cache Rules

- Open VS Code on `~/projects/<app>/main` for planning or one active clone, for example `code ~/projects/<app>/w1`.
- Avoid opening `~/projects/<app>` as the editor workspace unless `setup/templates/vscode/parent-settings.json` is installed.
- Keep generated/cache directories excluded from file watchers and search.
- Keep Codex homes, Playwright profiles, screenshots, logs, and browser downloads under `~/projects/<app>/ops`, not inside source.
- Keep Nuxt/Jiti caches repo-local during gates through `NUXT_WORKSPACE_DIR`, `XDG_CACHE_HOME`, `JITI_FS_CACHE=0`, and `JITI_CACHE=0`.

## Design Rules for the Agent Script

- Commands should work for `planner` and `w1..w5` with the same shape where possible.
- `dev <slot>` should be idempotent and refuse duplicate dev servers unless `--force` is explicit.
- `resume` and short alias `r` should work for planner and workers.
- Slot state should be explicit: branch, ticket mapping, Codex home, dev log, Playwright profile, artifact dir.
- The script should support the parent-folder clone layout by default and legacy `_slots` layouts through `SLOT_BASE`/`OPS_DIR`.
