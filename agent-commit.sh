#!/usr/bin/env bash
# One atomic agent commit; implemented by the shared agent kit.
set -euo pipefail
AGENT_KIT_DIR="${AGENT_KIT_DIR:-$HOME/projects/agent-kit}"
exec "$AGENT_KIT_DIR/bin/agent-commit" "$@"
