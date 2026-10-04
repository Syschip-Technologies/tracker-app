# Shared launch boundary. Git/ticket operations remain in scripts/agent.
agent_cli_require() {
  case "$AGENT_CLI" in
    codex|claude) need "$AGENT_CLI" ;;
    *) die "AGENT_CLI must be codex or claude (got: $AGENT_CLI)" ;;
  esac
  need node
}

# Windows Terminal starts a fresh WSL environment. Carry only launcher settings,
# quoted as shell arguments, so a one-command selector/model override survives.
agent_command_string() {
  local key
  local command=(env "AGENT_CLI=$AGENT_CLI")
  for key in SLOT_BASE OPS_DIR TICKETS_DIR CODEX_HOME_ROOT PLANNER_CODEX_HOME GLOBAL_CODEX_HOME \
    CODEX_PLANNER_MODEL CODEX_WORKER_MODEL CODEX_PLANNER_REASONING_EFFORT \
    CODEX_WORKER_REASONING_EFFORT CODEX_START_REASONING_EFFORT CODEX_RESUME_REASONING_EFFORT \
    CLAUDE_MODEL CLAUDE_REASONING_EFFORT CLAUDE_CONFIG_DIR TEAMCLAUDE_CONFIG TEAMROUTER_CONFIG; do
    [[ ! -v "$key" ]] || command+=("$key=${!key}")
  done
  printf '%q ' "${command[@]}" "$REPO_ROOT/scripts/agent" "$@"
}

launch_agent() (
  local target="$1" mode="$2" prompt="${3:-}"
  agent_cli_require
  [[ "$target" == planner || "$target" == project || " ${SLOTS[*]} " == *" $target "* ]] || die "Invalid slot: $target"
  case "$mode" in new|resume|standard|goal) ;; *) die "Invalid launch mode: $mode" ;; esac
  local path="$SLOT_BASE/$target" slot_home="$CODEX_HOME_ROOT/$target"
  if [[ "$target" == planner ]]; then
    path="$REPO_ROOT"
    slot_home="$PLANNER_CODEX_HOME"
  elif [[ "$target" == project ]]; then
    path="${4:?Missing project directory}"
    slot_home="$GLOBAL_CODEX_HOME"
  fi
  [[ -d "$path" ]] || die "Missing slot clone: $path"
  cd "$path"
  if [[ "$target" != planner && "$target" != project ]]; then
    export XDG_CACHE_HOME="$path/.cache/xdg" JITI_FS_CACHE=0 JITI_CACHE=0
    mkdir -p "$XDG_CACHE_HOME"
  fi

  local model effort
  local cli_args=()
  if [[ "$AGENT_CLI" == codex ]]; then
    export CODEX_HOME="$slot_home"
    if [[ "$target" == planner || "$target" == project ]]; then
      model="${CODEX_PLANNER_MODEL:-$AGENT_PLANNER_MODEL_DEFAULT}"
      effort="${CODEX_PLANNER_REASONING_EFFORT:-$AGENT_PLANNER_REASONING_EFFORT_DEFAULT}"
    else
      model="${CODEX_WORKER_MODEL:-$AGENT_WORKER_MODEL_DEFAULT}"
      case "$mode" in
        standard|goal) effort="${CODEX_WORKER_REASONING_EFFORT:-$AGENT_WORKER_REASONING_EFFORT_DEFAULT}" ;;
        resume) effort="${CODEX_RESUME_REASONING_EFFORT:-$(codex_reasoning_effort_from_config "$slot_home/config.toml")}" ;;
        *) effort="${CODEX_START_REASONING_EFFORT:-$AGENT_PLANNER_REASONING_EFFORT_DEFAULT}" ;;
      esac
    fi
    [[ -n "$model" ]] || model="$(codex_model_from_global_config)"
    [[ -n "$effort" ]] || effort=high
    if [[ "$mode" == resume ]]; then
      need python3
      local session_id
      session_id="$(python3 "$REPO_ROOT/scripts/codex-resume-session.py" "$slot_home" "$path")" || return 1
      echo "Resuming Codex session $session_id ($target)." >&2
      cli_args+=(resume "$session_id")
    fi
    [[ "$mode" != goal ]] || cli_args+=(--enable goals)
    [[ -z "$model" ]] || cli_args+=(-m "$model")
    is_valid_reasoning_effort "$effort" || die "Invalid Codex reasoning effort: $effort"
    cli_args+=(-c "model_reasoning_effort=\"$effort\"" --cd "$path")
    [[ -z "$prompt" ]] || cli_args+=("$prompt")
    exec "$REPO_ROOT/scripts/tcodex" "${cli_args[@]}"
  fi

  # Claude keeps its own login, settings and directory-scoped conversations.
  # Explicitly supply the canonical instructions: it does not read AGENTS files.
  local instructions=""
  if [[ -f "$path/AGENTS.override.md" ]]; then
    instructions="$(<"$path/AGENTS.override.md")"
  fi
  if [[ "$target" != project && -f "$slot_home/AGENTS.override.md" ]]; then
    instructions+=$'\n\n'"$(<"$slot_home/AGENTS.override.md")"
  fi
  instructions+=$'\n\nUse the relevant skills in ~/.agents/skills when they help; read the selected SKILL.md before applying it.'
  cli_args+=(--append-system-prompt "$instructions")
  need python3
  local mcp_dir="$OPS_DIR/claude-config/$target" mcp_file
  mkdir -p "$mcp_dir"
  mcp_file="$(mktemp "$mcp_dir/mcp.XXXXXX.json")"
  trap 'rm -f "$mcp_file"' EXIT
  python3 "$REPO_ROOT/scripts/claude-mcp-config.py" "$slot_home/config.toml" "$mcp_file"
  cli_args+=(--mcp-config "$mcp_file")
  export MCP_TIMEOUT=120000 MCP_TOOL_TIMEOUT=120000
  [[ "$mode" != resume ]] || cli_args+=(--continue)
  # No Codex model names, TOML flags, or /goal slash commands reach Claude.
  model="${CLAUDE_MODEL:-}"
  effort="${CLAUDE_REASONING_EFFORT:-high}"
  [[ -z "$model" ]] || cli_args+=(--model "$model")
  cli_args+=(--effort "$effort")
  if [[ "$mode" == goal ]]; then
    prompt="${prompt#/goal }"
    echo "Claude goal-style worker: acceptance-driven prompt; Codex's persistent /goal engine is not available." >&2
  fi
  [[ -z "$prompt" ]] || cli_args+=("$prompt")
  node "$REPO_ROOT/scripts/teamclaude-client.mjs" claude "${cli_args[@]}"
)
