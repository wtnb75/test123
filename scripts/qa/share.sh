#!/usr/bin/env bash
# Put a game's dev server on the internet through a Cloudflare Quick Tunnel, so it can be tried from another machine
# or a phone. Nothing is configured: cloudflared hands out a random https://<words>.trycloudflare.com URL every run.
#
# The dev server has no authentication. Anyone who learns the URL can load the game (and the source it serves), so
# share the URL only with whoever should see it and stop the tunnel when done: scripts/qa/down.sh <game-dir>.
#
# Usage: scripts/qa/share.sh <game-dir> [port]
#        Leave the port out: the first free one from 5191 is used. A given port that is taken is an error.
# Needs: cloudflared on PATH (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)
#
# Starts the dev server itself (bound to 127.0.0.1: the tunnel connects locally) with SHARE_TUNNEL=1, which is what makes
# scaffold/vite/config.dev.mjs accept *.trycloudflare.com Host headers. Only a server this checkout recorded here is
# reused; up.sh keeps its own state and server.
# State and logs go to the private state directory (see scripts/qa/_state.sh), not to predictable /tmp paths.
# Prints the public URL on stdout as the last line; progress goes to stderr.
# Do not look the URL up in the first few seconds: a name resolved right after it is issued can keep failing for
# 40s+ on that resolver (checked: waiting ~8s first gave 200 every time).
set -euo pipefail
# shellcheck source=scripts/qa/_state.sh
source "$(dirname "$0")/_state.sh"

GAME="${1:?usage: share.sh <game-dir> [port]}"
WANT_PORT="${2:-}"
qa_check_game "$GAME"
case "$WANT_PORT" in *[!0-9]*) echo "invalid port: $WANT_PORT" >&2; exit 1 ;; esac

ROOT="$(cd "$(dirname "$0")/../.." && pwd -P)"
[ -d "$ROOT/$GAME" ] || { echo "no such game directory: $GAME" >&2; exit 1; }
command -v cloudflared >/dev/null 2>&1 || {
  echo "cloudflared is not installed; see the download page in the header of this script" >&2
  exit 1
}

RUN_DIR="$(qa_run_dir "$ROOT")"
ENV_FILE="${RUN_DIR}/${GAME}.share.env"
SERVER_LOG="${RUN_DIR}/${GAME}-share-server.log"
TUNNEL_LOG="${RUN_DIR}/${GAME}-tunnel.log"

# 200 only when the dev server accepts a *.trycloudflare.com Host header (a blocked host gets 403)
accepts_tunnel_host() {
  [ "$(curl -s -o /dev/null -w "%{http_code}" --max-time 2 -H "Host: probe.trycloudflare.com" "http://127.0.0.1:$1/")" = 200 ]
}

PORT="" SERVER_PID="" TUNNEL_PID="" REUSE=0
if [ -f "$ENV_FILE" ] && qa_load_env "$ENV_FILE"; then
  if qa_owns "$TUNNEL_PID" "$PORT"; then
    echo "a tunnel for ${GAME} is already running; run down.sh first (its URL is in ${TUNNEL_LOG})" >&2
    exit 1
  fi
  if qa_owns "$SERVER_PID" "$PORT" && [ "${WANT_PORT:-$PORT}" = "$PORT" ] && accepts_tunnel_host "$PORT"; then
    REUSE=1
  else
    qa_stop_recorded "$SERVER_PID" "$PORT"
  fi
fi

qa_record() {
  printf "BASE_URL=http://127.0.0.1:%s\nPORT=%s\nSERVER_PID=%s\nTUNNEL_PID=%s\n" \
    "$1" "$1" "$SERVER_PID" "$TUNNEL_PID" >"$ENV_FILE"
}
if [ "$REUSE" = 1 ]; then
  echo "reusing the dev server on port ${PORT}" >&2
  TUNNEL_PID=""
else
  # exec + redirects: the backgrounded subshell must not keep this script's stdout (a pipe) open
  qa_launch() {
    (cd "$ROOT/$GAME" && SHARE_TUNNEL=1 exec nohup npm run dev -- --port "$1" --host 127.0.0.1 --strictPort \
      >"$SERVER_LOG" 2>&1 </dev/null) &
  }
  TUNNEL_PID=""
  qa_serve 127.0.0.1 "$WANT_PORT" / "$SERVER_LOG"
fi
# not "localhost": it may resolve to ::1, where someone else's server can listen on the same port
LOCAL_URL="http://127.0.0.1:${PORT}"

: >"$TUNNEL_LOG"
(exec nohup cloudflared tunnel --no-autoupdate --url "$LOCAL_URL" >"$TUNNEL_LOG" 2>&1 </dev/null) &
TUNNEL_PID=$!
qa_record "$PORT"

URL=""
for _ in $(seq 1 30); do
  URL="$(grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" "$TUNNEL_LOG" | head -n 1 || true)"
  [ -n "$URL" ] && break
  sleep 1
done
[ -n "$URL" ] || { echo "no tunnel URL after 30s; see $TUNNEL_LOG" >&2; exit 1; }

echo "public on port ${PORT}: the dev server has no authentication; stop it with scripts/qa/down.sh ${GAME}" >&2
# QR code for opening the URL on a phone; stderr, so that the URL stays the last line of stdout. Optional: a failure
# here must not fail the script, the tunnel is already up
if command -v qrencode >/dev/null 2>&1; then
  qrencode -t ANSIUTF8 "$URL" >&2 || true
fi
echo "$URL"
