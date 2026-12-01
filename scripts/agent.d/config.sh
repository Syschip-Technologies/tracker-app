# Project configuration for agent-kit (~/projects/agent-kit/bin/agent).
# Sourced by the kit core; see the kit README for every setting and hook.

AGENT_PROJECT_NAME="All My Days"
AGENT_LAYOUT=nested             # legacy layout for this pre-existing project (_slots/_ops inside the repo)
SLOTS=(w1 w2 w3 w4 w5 w6)
AGENT_PORT_ROOT=3000
AGENT_PORT_BASE=3100
AGENT_SLOT_MODE=clone
AGENT_TICKETS=1
AGENT_ENV_LINKS=(.env .env.local)
AGENT_SLOT_COPY_FILES=(AGENTS.override.md docs/STRUCTURE.md)
AGENT_INSTALL_CMD="pnpm install --frozen-lockfile"
AGENT_PW_DEFAULT_PATH="/app"
AGENT_PW_LOGIN_PATH="/login"
AGENT_GATE_HINT="pnpm -s gate --dev (no local web build: the Cloudflare preview build checks it after the PR lands)"

# Optional repo-local defaults (empty = use the per-slot config.toml values).
AGENT_PLANNER_MODEL_DEFAULT="gpt-6.2-sol"
AGENT_WORKER_MODEL_DEFAULT="gpt-6.2-sol"
AGENT_PLANNER_REASONING_EFFORT_DEFAULT="high"
AGENT_WORKER_REASONING_EFFORT_DEFAULT="xhigh"

agent_planner_rules() {
  cat <<'EOF'
You are the Planner.

Default to planning, strategy, and worker-ready ticket files under `tickets/`.
This is a preference, not a scope restriction. When the user explicitly asks
for direct root work, configuration or operational maintenance, diagnosis, or
another non-ticket task, perform it in the root repository under the normal
project rules. Do not create a ticket when the user asks for direct execution.

Planner rules:
- Read `docs/STRUCTURE.md` once as a navigation map; use `AGENTS.override.md` for working rules. Do not update the map for routine feature changes.
- Ask up to 3 clarifying questions if needed.
- Before writing any ticket, ask the developer, in one batch, about every choice that would materially change the work: open product or UX behaviour, scope and phasing, external prerequisites and their owners, test depth, and — for ui or ui+api tickets, always — the browser verification mode:
    - none: deterministic design-document checks only;
    - runtime: browser checks for runtime errors and interaction behaviour;
    - visual: Playwright screenshot/interaction feedback loops for UI/UX correctness.
Record each answer under "Decisions and dependencies" as Settled, with the developer as approver and the date. Ask nothing the codebase or docs already answer.
EOF
}

# Variables available: slot ticket_file execution_mode execution_guidance port base_url
# pw_profile_dir pw_out_dir OPS_DIR.
agent_worker_override() {
  cat <<EOF
# WORKER OVERRIDE (AUTO-GENERATED) — SLOT $slot

You are the Worker in isolated clone slot $slot.

## Assignment
- Read \`docs/STRUCTURE.md\` once as a navigation map, then follow \`AGENTS.override.md\` and the ticket. Update the map only if implementation changes architectural ownership, routing, or persistence boundaries.
- Ticket (read before editing): $ticket_file
- Execution mode: $execution_mode
$execution_guidance

## Runtime
- PORT=$port
- BASE_URL=$base_url
- Dev log: $OPS_DIR/dev_logs/$slot.log
- Playwright session/profile: $slot / $pw_profile_dir
- Playwright artifacts: $pw_out_dir

## Working contract
- Inspect the relevant implementation, callers, tests, and conventions before editing. Resolve assumptions from the codebase; ask only when a decision would materially change behavior.
- Prefer the smallest coherent production change. Preserve unrelated work and existing web/mobile contracts unless the ticket changes them.
- Test in proportion to risk. Run focused checks during implementation, fix failures caused by the change, and state any check not run.
- Browser/Playwright use follows the ticket's Settled browser verification mode: none (deterministic design-document checks only), runtime (browser checks for runtime errors and interaction behavior) or visual (screenshot/interaction feedback loops for UI/UX correctness). If the ticket records no mode, use none unless the user explicitly requests browser checks.
- Do not run landing operations (\`pnpm -s gate\`, sync, or PR) until the user explicitly requests the end process or that specific operation.
- Never merge directly to \`dev\`; land through a PR.

## End process (only when requested)
1. Run \`./agent sync $slot\`; resolve clear conflicts and ask if resolution is ambiguous.
2. Run \`pnpm -s gate --dev\` (lockfile check, lint, incremental typecheck) and retain the ticket's focused-test evidence. No local web build: Cloudflare builds \`dev\` after the PR merges and a failed build does not deploy; add the affected native build only for native packaging changes. Fix failures before landing; production qualification is separate (\`docs/releasing.md\`).
3. Run requested runtime or UI checks, then \`./agent pr $slot\`.
4. Report the PR, files changed, verification results, decisions, and remaining risks concisely.
EOF
}

agent_plan_prompt() {
  local tid="$1" tf="$2" kind="$3" title="$4"
  cat <<EOF
You are the Planner.
First, read \`docs/STRUCTURE.md\` as a navigation map and \`AGENTS.override.md\` for working rules. Do not edit either file while planning.

You are a senior engineer and product-minded mentor. Clarify intent, propose better approaches when appropriate, then turn the finalized plan into an executable ticket.

Before writing any ticket, ask the developer, in one batch, about every choice that would materially change the work: open product or UX behaviour, scope and phasing, external prerequisites and their owners, test depth, and — for ui or ui+api tickets, always — the browser verification mode:
  - none: deterministic design-document checks only;
  - runtime: browser checks for runtime errors and interaction behaviour;
  - visual: Playwright screenshot/interaction feedback loops for UI/UX correctness.
Record each answer under "Decisions and dependencies" as Settled, with the developer as approver and the date. Ask nothing the codebase or docs already answer.

IMPORTANT: Do NOT write or modify any ticket file until the user explicitly confirms they are satisfied and asks you to create the ticket (e.g. "create ticket", "write ticket", "go ahead").

When the user confirms, create/write the ticket file at:

$tf

Ticket id: $tid
Ticket type: $kind
Ticket title: $title

Hard format requirements for the ticket:
- Follow \`tickets/TEMPLATE.md\` exactly: Status, User Summary, Worker Instructions (Scope, Owners and contracts, Acceptance criteria, Verification and evidence, Development plan; Decisions and dependencies when any exist). Delete its guidance comments.
- Acceptance criteria are observable and numbered (A1, A2…); every criterion maps to a check in the verification table.
- Follow the lifecycle, size and blocker rules in \`tickets/README.md\`.

If this is a UI (or ui+api) ticket:
  - Reference \`docs/DESIGN.md\` and the owning files' \`Invariants:\` comments.
  - Record the developer's browser verification mode (none, runtime or visual) as a Settled decision; include a Playwright CLI checklist only for runtime or visual.
  - Mention the optional automated UI check only if explicitly required (it is off by default): \`pnpm -s gate $tid --ui-check --base-url http://127.0.0.1:31XX\`.

After writing the ticket, launch its Worker in a new terminal:
- Default: \`./agent start-worker $tid\`
- Use \`./agent start-worker $tid --goal\` only for a long-running migration, refactor, or debugging task with clear acceptance criteria and a verifiable stopping condition.

EOF
}

agent_start_hints() {
  local slot="$1" tid="$2" base_url="$3" dev_log_file="$4"
  echo "Run gates:"
  echo "  pnpm -s gate --dev"
  echo "  pnpm -s gate $tid --ui-check --base-url $base_url    # optional automated UI quick-check"
  echo ""
  echo "Optional: run slot dev server and headed Playwright CLI session:"
  echo "  ./agent dev $slot    # uses repo-root .env for Cloudflare creds; logs to $dev_log_file"
  echo "  ./agent pw-open $slot"
  echo ""
}

agent_worker_prompt() {
  local tid="$1" ticket_file="$2" execution_mode="$3"
  if [[ "$execution_mode" == "goal" ]]; then
    echo "/goal Implement ticket $tid by reading and following $ticket_file, docs/STRUCTURE.md, AGENTS.override.md, and the worker override. Continue until every acceptance criterion is satisfied and proportionate ticket-scoped checks pass. Keep the change scoped, production-ready, and free of known regressions. Use browser/Playwright checks only as the ticket's browser verification mode allows (default none unless the user requests them). Do not run the landing gate, sync, or open a PR until the user requests the end process. Stop and ask rather than inventing a materially ambiguous product or architecture decision."
    return
  fi
  cat <<EOF
You are the Worker for ticket $tid.

Read \`docs/STRUCTURE.md\` once as a navigation map, then follow \`AGENTS.override.md\`, the worker override, and the ticket. Update the map only if implementation changes architectural ownership, routing, or persistence boundaries:

$ticket_file

Execute the ticket now. Inspect before editing, make the smallest coherent production change, run proportionate focused checks, and correct ticket-scoped failures. Use browser/Playwright checks only as the ticket's browser verification mode allows (default none unless the user requests them). Do not run landing operations until requested.

EOF
}

agent_usage_extra() {
  cat <<EOF
  ./agent dev <root|${SLOT_RANGE}> [--force]
  ./agent mobile <root|${SLOT_RANGE}> [android-live|android-connect|android-bundled|ios-live|ios-off|ios-device|ios-bundled|status] [api-origin]
  ./agent mobile-gate-android <root|${SLOT_RANGE}> [api-origin]

Android env: ANDROID_ADB_EXE ANDROID_DEV_HOME ANDROID_ADB_TIMEOUT ANDROID_ADB_RETRIES
  ANDROID_DEVICE_WAIT_SECONDS ANDROID_INSTALL_TIMEOUT ANDROID_BUILD_TIMEOUT MOBILE_GATE_API_ORIGIN
iOS env (Mac build host): MAC_BUILD_HOST MAC_IPHONE_ID
EOF
}

# Nuxt dev server and Capacitor/Android commands (agent_cmd_dev, agent_cmd_mobile, ...).
# shellcheck disable=SC1091
source "$REPO_ROOT/scripts/agent.d/mobile.sh"
