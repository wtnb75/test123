#!/usr/bin/env bash
# Clean up after a QA run: remove the Playwright container (if one was used) and stop the server (dev server or the --shared static
# server) started by up.sh, and the server and Cloudflare tunnel started by share.sh.
# Run it even when QA failed (AGENTS.md section 9).
#
# Usage: scripts/qa/down.sh <game-dir> [port]
#        Without a port it stops only what this checkout recorded for the game, so other runs are left alone.
#        With a port it also stops whatever QA server or tunnel is on that port (e.g. when the state was lost).
set -euo pipefail
# shellcheck source=scripts/qa/_state.sh
source "$(dirname "$0")/_state.sh"

GAME="${1:?usage: down.sh <game-dir> [port]}"
qa_check_game "$GAME"
ARG_PORT="${2:-}"
case "$ARG_PORT" in *[!0-9]*) echo "invalid port: $ARG_PORT" >&2; exit 1 ;; esac

ROOT="$(cd "$(dirname "$0")/../.." && pwd -P)"
RUN_DIR="$(qa_run_dir "$ROOT")"
CONTAINER_NAME="${GAME}-qa-$(qa_key "$ROOT")"
status=0

# best effort: cleanup must go on even when a state file is unreadable
for file in "${RUN_DIR}/${GAME}.env" "${RUN_DIR}/${GAME}.share.env"; do
  [ -f "$file" ] || continue
  if ! qa_load_env "$file"; then
    echo "a server or tunnel may still be running; pass its port to down.sh" >&2
    status=1
  elif ! { qa_stop_recorded "$TUNNEL_PID" "$PORT" && qa_stop_recorded "$SERVER_PID" "$PORT"; }; then
    status=1
    continue
  fi
  CONTAINER_NAME="${CONTAINER:-$CONTAINER_NAME}"
  rm -f "$file"
done

if [ -n "$ARG_PORT" ]; then
  pattern="cloudflared tunnel .*--url http://(localhost|127\.0\.0\.1):${ARG_PORT}( |\$)"
  pattern="${pattern}|npm run dev( --)? --port ${ARG_PORT}( |\$)"
  pattern="${pattern}|vite.js --config vite/config.dev.mjs --port ${ARG_PORT}( |\$)"
  pattern="${pattern}|qa/serve\.mjs --port ${ARG_PORT}( |\$)"
  pkill -f "$pattern" 2>/dev/null || true
  sleep 1
  if pgrep -f "$pattern" >/dev/null 2>&1; then
    echo "the server or tunnel on port ${ARG_PORT} is still running" >&2
    status=1
  fi
fi

docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -qx "$CONTAINER_NAME"; then
  echo "container ${CONTAINER_NAME} is still there" >&2
  status=1
fi

[ "$status" = 0 ] && echo "cleaned up: ${GAME} (servers, tunnel and any container of this checkout)"
exit "$status"
