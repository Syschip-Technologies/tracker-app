#!/usr/bin/env bash
set -euo pipefail

# agent-commit.sh
# Creates one atomic commit of current changes, respecting .gitignore.
# Agent identity resolution:
#   1) If $AGENT exists, use it.
#   2) Else, prefer slot + ticket identity (for example "w1-T0016") when it can
#      be inferred from the slot path / branch.
#   3) Else, prefer the root dev/planner checkout identity when on the main
#      repo checkout (for example "dev-root").
#   4) Else, assign and persist "AGENT-<5digits>" per terminal (TTY), reusing it
#      for all runs from that terminal session.

# --- resolve repo root (so cache lives inside this repo, not globally) ---
REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [[ -z "${REPO_ROOT}" ]]; then
  echo "Error: not inside a Git repository." >&2
  exit 1
fi
cd "$REPO_ROOT"

# In worktrees, .git is a file, not a directory. Use the common git dir.
GIT_COMMON_DIR="$(git rev-parse --git-common-dir 2>/dev/null || true)"
if [[ -z "${GIT_COMMON_DIR}" ]]; then
  echo "Error: failed to locate git common dir." >&2
  exit 1
fi
if [[ "${GIT_COMMON_DIR}" != /* ]]; then
  GIT_COMMON_DIR="$REPO_ROOT/$GIT_COMMON_DIR"
fi

CACHE_DIR="$GIT_COMMON_DIR/.agent-cache"
mkdir -p "$CACHE_DIR"

# --- agent detection: env > per-TTY stable id > fallback ---
detect_agent() {
  # 1) explicit environment variable
  if [[ -n "${AGENT:-}" ]]; then
    echo "$AGENT"
    return
  fi

  local slot_name=""
  local current_branch=""
  local ticket_id=""

  current_branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"

  # Prefer a stable, human-meaningful slot id inside slot paths (e.g. "w1").
  if [[ "$REPO_ROOT" =~ /_slots/(w[0-9]+)$ ]]; then
    slot_name="${BASH_REMATCH[1]}"
  fi

  # Fall back to the slot base branch if needed.
  if [[ -z "$slot_name" && "$current_branch" =~ ^slot-ws/(w[0-9]+)$ ]]; then
    slot_name="${BASH_REMATCH[1]}"
  fi

  if [[ "$current_branch" =~ ^agent/(T[0-9]+)$ ]]; then
    ticket_id="${BASH_REMATCH[1]}"
  fi

  # Best available deterministic identity: slot + ticket.
  if [[ -n "$slot_name" && -n "$ticket_id" ]]; then
    echo "${slot_name}-${ticket_id}"
    return
  fi

  # If only the slot is known, keep that stable human-readable fallback.
  if [[ -n "$slot_name" ]]; then
    echo "$slot_name"
    return
  fi

  # If only the ticket is known, keep it deterministic rather than random.
  if [[ -n "$ticket_id" ]]; then
    echo "agent-${ticket_id}"
    return
  fi

  # Main repo checkout on the dev branch should identify as the root/dev agent
  # rather than falling back to a random legacy AGENT-xxxxx value.
  if [[ "$REPO_ROOT" != */_slots/* && "$current_branch" == "dev" ]]; then
    echo "dev-root"
    return
  fi

  # Identify the terminal. Typical: /dev/pts/N -> key "pts-N"
  local tty_path key cache_file
  tty_path="$(tty 2>/dev/null || true)"
  if [[ -n "$tty_path" && "$tty_path" != "not a tty" ]]; then
    key="$(basename "$tty_path" | sed 's:/:_:g')"
  else
    # Non-interactive or no TTY: tie it to the current shell PID
    key="no-tty-$$"
  fi

  cache_file="$CACHE_DIR/agent-id-${key}"

  if [[ -f "$cache_file" ]]; then
    # Reuse existing id for this terminal
    cat "$cache_file"
    return
  fi

  # Generate a new 5-digit number [10000, 99999]
  # Prefer $RANDOM (bash), fall back to /dev/urandom if needed.
  local num
  if [[ -n "${RANDOM:-}" ]]; then
    num=$(( (RANDOM % 90000) + 10000 ))
  else
    num="$(od -An -N2 -tu2 < /dev/urandom | awk '{print ($1 % 90000) + 10000}')"
  fi

  local agent_id="AGENT-${num}"

  printf '%s\n' "$agent_id" > "$cache_file"
  echo "$agent_id"
}

AGENT_NAME="$(detect_agent)"
RUN_ID="$(date +%Y%m%d-%H%M%S)"
SUMMARY="${1:-"auto-commit"}"

# --- optional: serialize add/commit if multiple agents finish at once ---
LOCKFILE="$REPO_ROOT/.agent-commit.lock"
exec 200>"$LOCKFILE"
if command -v flock >/dev/null 2>&1; then
  flock 200
fi

# --- stage all changes, honoring .gitignore ---
git add -A

# --- avoid empty commits (nothing staged after add) ---
if git diff --cached --quiet; then
  echo "No staged changes after add -A. Aborting."
  exit 0
fi

# --- single atomic commit ---
git commit -m "agent:${AGENT_NAME} run:${RUN_ID} ${SUMMARY}"

# --- lightweight metadata as a git note (optional, ignore failures) ---
git notes add -m "agent=${AGENT_NAME}; run=${RUN_ID}" HEAD || true

echo "Committed atomic run for ${AGENT_NAME} (run ${RUN_ID})."
