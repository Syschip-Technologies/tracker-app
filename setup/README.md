# Setup Framework

Goal: take a fresh Nuxt repo to a production-ready app foundation and an AI-led parallel development workflow that can start work quickly.

This folder is a copy/paste kit. It has two layers:

- **App runtime layer:** Nuxt 4, Nuxt UI, Supabase Auth, NuxtHub, Cloudflare Workers, quality gates.
- **AI workflow layer:** planner/worker commands, independent slot clones, isolated Codex homes, Playwright profiles, logs, artifacts, and editor exclusions.

## Human Quickstart

Prerequisites for the full setup: `pnpm`, `git`, the Codex CLI, `playwright-cli`, and the deployment CLIs used by the runtime layer (`wrangler`, Supabase tooling if your app uses Supabase).

### 1) Create the app

```bash
mkdir -p ~/projects/<app>
cd ~/projects/<app>
pnpm dlx nuxi@latest init main
cd main
git init
```

Copy this `setup/` folder into the repo root.

Before creating AI worker clones, add/push an `origin` remote for the repo. Clone slots are independent Git clones, so `./scripts/agent init` needs `origin/<base-branch>` to exist.

### 2) Install the app runtime

```bash
pnpm add @nuxt/ui @nuxt/fonts @nuxtjs/supabase @nuxthub/core @nuxtjs/color-mode drizzle-orm zod unstorage aws4fetch
pnpm add -D @cloudflare/workers-types wrangler drizzle-kit eslint @nuxt/eslint-config
```

Copy the app templates listed in `setup/templates/README.md`, then configure:

- Supabase: URL, anon key, redirect URLs.
- Cloudflare: D1, KV, R2, Cache bindings for preview and prod.
- Quality gates: `scripts/lint`, `scripts/gate`, `eslint.config.mjs`, `tsconfig.json`.

Runtime guides:

- `setup/guides/cloudflare-workers-builds.md`
- `setup/guides/supabase-auth.md`
- `setup/guides/quality-gates.md`

### 3) Install the AI workflow layer

Recommended folder layout:

```text
~/projects/<app>/
  main/                  # canonical repo checkout; planner runs here
  w1..w5/                # independent worker clones
  ops/                   # Codex homes, browser profiles, logs, artifacts
```

Copy:

- `setup/templates/scripts/agent` -> `scripts/agent`
- `setup/templates/scripts/pw-open` -> `scripts/pw-open`
- `setup/templates/scripts/pw-auth` -> `scripts/pw-auth`
- `setup/templates/scripts/pw-install` -> `scripts/pw-install`
- `setup/templates/vscode/main-settings.json` -> `.vscode/settings.json`
- `setup/templates/vscode/slot-settings.json` -> each slot `.vscode/settings.json` after `./scripts/agent init`
- `setup/templates/vscode/parent-settings.json` -> `~/projects/<app>/.vscode/settings.json` only if you open the parent folder in VS Code
- `setup/templates/gitignore-ai-workflow.txt` -> append relevant entries to `.gitignore`

Then run:

```bash
chmod +x scripts/agent scripts/pw-open scripts/pw-auth scripts/pw-install
# Required first: git remote add origin <repo-url>, commit, and push the base branch.
./scripts/agent init
./scripts/agent pw-install chromium
```

AI workflow guide:

- `setup/guides/ai-parallel-dev.md`
- `setup/guides/agent-commands.md`

## Recommended Defaults

- Use independent clone slots as direct siblings of `main/` (`w1`, `w2`, etc.), not Git worktrees and not `_slots` inside the main repo, for new projects.
- Keep the planner on the canonical `main/` checkout. Do not create a separate planner clone.
- Keep ops state outside source: Codex homes, Playwright profiles, logs, screenshots, browser downloads.
- Open VS Code on `main/` or one active worker clone, not the parent folder containing everything.
- Use one planner to create tickets and one worker per slot to implement.
- Land through PRs only: sync, verify, push, open PR.

## Existing Repo Quick Start

```bash
pnpm install
cp setup/templates/.env.example .env
pnpm dev
```

For existing repos that already use `_slots`, keep that layout until a separate migration is planned. The agent script template still supports the legacy layout through `SLOT_BASE` and `OPS_DIR`.
