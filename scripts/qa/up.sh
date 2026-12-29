#!/usr/bin/env bash
# Start what a browser QA run needs (AGENTS.md section 9): a server for <game-dir> and a Chromium to open it with.
#   server   default   the Vite dev server (fast, hot reload)
#            --shared  the published shape: the game built with SHARED_VENDOR=1 (Phaser left out, loaded through an
#                      import map from ../vendor/), laid out like output/ (<repo>/<game>/ and <repo>/vendor/) and served
#                      under the repo sub-path, the way GitHub Pages serves it. dist-shared/ alone does not run.
# Where they run is picked automatically (printed as "mode: ...", never listening on every interface):
#   docker       this session is a container on a Docker network: server on this session's IP, browser in a
#                Playwright container on the same network (not --network host)
#   host-docker  Docker answers but this session is not on a Docker network (e.g. it runs on the host): server here,
#                browser in a Playwright container that reaches it as host.docker.internal
#   local        no usable Docker, or the container cannot reach the server: server on 127.0.0.1, Playwright here.
#                Chromium is never downloaded; the command to install it is printed when it is missing.
#
# Usage: scripts/qa/up.sh <game-dir> [port] [--shared]
#        Leave the port out: the first free one from 5191 is used. A given port that is taken is an error.
# Env:   PLAYWRIGHT_TAG (default v1.66.1-noble). Keep it at 1.60 or later: older `playwright install` hangs while
#        unpacking Chromium on Node 24.16 and later.
#
# Parallel runs from other checkouts, or for other games, do not collide: the container name and the state files are
# keyed by this host and checkout. Running it again for the same game replaces the previous server and container.
# Writes <state dir>/<key>/<game-dir>.env (MODE, BASE_URL, CONTAINER, PORT, SERVER_PID) for run.sh / down.sh. The state
# dir is private (${TMPDIR:-/tmp}/qa-<uid>, 0700); see scripts/qa/_state.sh.
# Clean up with scripts/qa/down.sh <game-dir>.
set -euo pipefail
# shellcheck source=scripts/qa/_state.sh
source "$(dirname "$0")/_state.sh"

SHARED=0
ARGS=()
for a in "$@"; do
  if [ "$a" = "--shared" ]; then SHARED=1; else ARGS+=("$a"); fi
done
GAME="${ARGS[0]:?usage: up.sh <game-dir> [port] [--shared]}"
WANT_PORT="${ARGS[1]:-}"
TAG="${PLAYWRIGHT_TAG:-v1.66.1-noble}"
PW_VERSION="${TAG#v}"
PW_VERSION="${PW_VERSION%%-*}"

qa_check_game "$GAME"
case "$WANT_PORT" in *[!0-9]*) echo "invalid port: $WANT_PORT" >&2; exit 1 ;; esac

ROOT="$(cd "$(dirname "$0")/../.." && pwd -P)"
[ -d "$ROOT/$GAME" ] || { echo "no such game directory: $GAME" >&2; exit 1; }

RUN_DIR="$(qa_run_dir "$ROOT")"
ENV_FILE="${RUN_DIR}/${GAME}.env"
LOG="${RUN_DIR}/${GAME}-server.log"

# our own previous server and container, if this is a rerun. The container goes first: if the new server does not
# start, run.sh must fail instead of using the old container against the new state.
if [ -f "$ENV_FILE" ] && qa_load_env "$ENV_FILE"; then
  qa_stop_recorded "$SERVER_PID" "$PORT"
fi
rm -f "$ENV_FILE"
# set after qa_load_env, which overwrites CONTAINER
CONTAINER_NAME="${GAME}-qa-$(qa_key "$ROOT")"
docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

URL_PATH=""
if [ "$SHARED" = 1 ]; then
  # Same layout as `task build`'s output/: <site>/<repo>/<game>/ next to <site>/<repo>/vendor/, served under /<repo>/.
  REPO="$(basename "$(git -C "$ROOT" remote get-url origin 2>/dev/null || echo site)" .git)"
  SITE="$(mktemp -d "${RUN_DIR}/site-${GAME}-XXXXXX")"
  (cd "$ROOT/$GAME" && SHARED_VENDOR=1 npm run build >"$LOG" 2>&1) || { echo "shared build failed; see $LOG" >&2; exit 1; }
  mkdir -p "$SITE/$REPO/$GAME"
  cp -R "$ROOT/$GAME/dist-shared/." "$SITE/$REPO/$GAME/"
  node "$ROOT/scripts/vendor-phaser.mjs" "$SITE/$REPO/vendor" "$ROOT/$GAME"
  URL_PATH="/${REPO}/${GAME}/"
fi

# exec + redirects: the backgrounded subshell must not keep this script's stdout (a pipe) open
qa_launch() {
  if [ "$SHARED" = 1 ]; then
    (cd "$SITE" && exec nohup node "$ROOT/scripts/qa/serve.mjs" --port "$1" --host "$BIND" >"$LOG" 2>&1 </dev/null) &
  else
    # --strictPort: without it vite moves to the next port and the URL would point at someone else's server
    # QA_HOST_DOCKER lets the dev server accept the Host header host.docker.internal (scaffold/vite/config.dev.mjs)
    local host_docker=""
    [ "$MODE" = host-docker ] && host_docker=1
    (cd "$ROOT/$GAME" && QA_HOST_DOCKER="$host_docker" exec nohup npm run dev -- --port "$1" --host "$BIND" \
      --strictPort >"$LOG" 2>&1 </dev/null) &
  fi
}
qa_record() {
  printf 'MODE=%s\nBASE_URL=%s\nCONTAINER=%s\nPORT=%s\nSERVER_PID=%s\n' \
    "$MODE" "http://${URL_HOST}:$1${URL_PATH}" "$CONTAINER" "$1" "$SERVER_PID" >"$ENV_FILE"
}
start_server() {
  qa_serve "$BIND" "$WANT_PORT" "${URL_PATH:-/}" "$LOG"
  BASE_URL="http://${URL_HOST}:${PORT}${URL_PATH}"
}

# Server plus Playwright container ($MODE, $BIND, $URL_HOST and the docker run options in NET_ARGS are set).
# Returns 1, leaving nothing running, when the container cannot reach the server; other failures exit (set -e is
# off here because the caller uses ||).
start_in_container() {
  CONTAINER="$CONTAINER_NAME"
  start_server
  # docker pulls the image the first time
  docker run -d --name "$CONTAINER" "${NET_ARGS[@]}" "mcr.microsoft.com/playwright:${TAG}" sleep infinity >/dev/null || exit 1
  if ! docker exec "$CONTAINER" node -e \
    'fetch(process.argv[1],{signal:AbortSignal.timeout(10000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' \
    "$BASE_URL"; then
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    qa_stop_recorded "$SERVER_PID" "$PORT"
    return 1
  fi
  docker exec "$CONTAINER" bash -c "mkdir -p /work && cd /work && npm init -y >/dev/null && npm install playwright@${PW_VERSION} 2>&1 | tail -n 1" || exit 1
  docker cp "$ROOT/scripts/qa/lib.mjs" "${CONTAINER}:/work/lib.mjs" || exit 1
}

# Playwright in this environment. The browser is checked before the server starts, so a failure leaves nothing running.
start_local() {
  MODE=local BIND=127.0.0.1 URL_HOST=127.0.0.1 CONTAINER=""
  local work="${RUN_DIR}/${GAME}-work" out
  mkdir -p "$work"
  # like a new container: drop scenarios, extra files (title-cases.json, ...) and screenshots of earlier runs
  find "$work" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name 'package*.json' -exec rm -rf {} +
  if ! grep -q "\"version\": *\"${PW_VERSION}\"" "$work/node_modules/playwright/package.json" 2>/dev/null; then
    (cd "$work" && npm init -y >/dev/null && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install "playwright@${PW_VERSION}" >"$LOG" 2>&1) \
      || { echo "could not install playwright@${PW_VERSION}; see $LOG" >&2; exit 1; }
  fi
  cp "$ROOT/scripts/qa/lib.mjs" "$ROOT/scripts/qa/check-browser.mjs" "$work/"
  if ! out="$(cd "$work" && node check-browser.mjs 2>&1)"; then
    case "$out" in
      *"Executable doesn't exist"*)
        echo "Chromium for Playwright ${PW_VERSION} is not installed. Install it by hand, then run up.sh again:" >&2
        echo "  npx playwright@${PW_VERSION} install chromium" >&2
        echo "Do not run npm install in this repository, even if Playwright suggests it (it uses pnpm)." >&2
        ;;
      *"shared libraries"* | *"missing dependencies"*)
        printf '%s\n' "$out" >&2
        echo "Chromium cannot start: system libraries are missing here. Use a session with Docker, or run inside" >&2
        echo "the image mcr.microsoft.com/playwright:${TAG}" >&2
        ;;
      *)
        printf '%s\n' "$out" >&2
        echo "Chromium did not start (see the message above)" >&2
        ;;
    esac
    exit 1
  fi
  start_server
}

# This session's own network name and IP (a QA container must join the same network to reach the server).
NET="" IP="" REASON=""
if command -v docker >/dev/null 2>&1; then
  NET_LINE="$(docker inspect "$(hostname)" --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{$v.IPAddress}}{{"\n"}}{{end}}' 2>/dev/null | head -n 1 || true)"
  NET="${NET_LINE%% *}"
  IP="${NET_LINE##* }"
  if [ -n "$NET" ] && [ -n "$IP" ]; then
    MODE=docker REASON="this session is on the Docker network ${NET}"
  elif docker version >/dev/null 2>&1; then
    MODE=host-docker REASON="Docker answers, but this session is not on a Docker network"
  else
    MODE=local REASON="the Docker server does not answer"
  fi
else
  MODE=local REASON="there is no docker command"
fi

# printed before each setup, so that a failure still says which mode was picked and why
say_mode() { echo "mode: ${MODE} (${REASON})"; }
fall_back() { MODE=local REASON="the Playwright container cannot reach the server"; say_mode; }
say_mode
case "$MODE" in
  docker)
    BIND="$IP" URL_HOST="$IP" NET_ARGS=(--network "$NET")
    start_in_container || fall_back
    ;;
  host-docker)
    # Docker Desktop forwards host.docker.internal to the host's loopback. On Linux it is the bridge gateway, which
    # the server has to listen on (never 0.0.0.0).
    BIND=127.0.0.1
    if [ "$(uname -s)" = Linux ]; then
      GATEWAY="$(docker network inspect bridge --format '{{range .IPAM.Config}}{{println .Gateway}}{{end}}' 2>/dev/null | grep -m 1 -E '^[0-9]+(\.[0-9]+){3}$' || true)"
      if [ -n "$GATEWAY" ] && python3 -c 'import socket,sys; socket.socket().bind((sys.argv[1],0))' "$GATEWAY" 2>/dev/null; then
        BIND="$GATEWAY"
      fi
    fi
    URL_HOST=host.docker.internal NET_ARGS=(--add-host=host.docker.internal:host-gateway)
    start_in_container || fall_back
    ;;
esac
[ "$MODE" = local ] && start_local

SERVED="dev server"
[ "$SHARED" = 1 ] && SERVED="shared build (served under the repo sub-path)"
if [ "$MODE" = local ]; then
  WHERE="local UTC date: $(date -u +%Y%m%d)"
else
  WHERE="container UTC date: $(docker exec "$CONTAINER" date -u +%Y%m%d)"
fi
echo "ready: ${SERVED}  BASE_URL=${BASE_URL} container=${CONTAINER:--} (${WHERE})"
echo "next:  scripts/qa/run.sh ${GAME} <script.mjs> <out-dir> [extra files...]"
