#!/usr/bin/env bash
# Shared helpers for scripts/qa/*.sh (source this file; it is not meant to be run).
# share.sh and down.sh also run outside the container (task share:branch, possibly on macOS): keep this file portable
# (no flock, setsid, /proc or sha1sum).
#
# State (the env files the scripts hand to each other, server logs, the --shared site) lives in a private directory
# instead of predictable world-writable /tmp paths:
#   - created 0700 and refused unless it is a real directory owned by the caller, so another local user cannot
#     pre-create it or plant a symlink that a redirect would follow;
#   - an env file is parsed (known keys, validated values), never `source`d, so its content cannot run code.
# Parallel runs stay apart: state and container names are keyed by qa_key (this host + this checkout), ports are
# picked under a lock, and a server is stopped by its recorded PID.

# qa_check_game <name>: a game directory name is one path component made of [A-Za-z0-9._-], no leading dot.
qa_check_game() {
  case "$1" in
    "" | .* | *[!A-Za-z0-9._-]*)
      echo "invalid game-dir name: '$1' (letters, digits, '.', '_', '-' only)" >&2
      exit 1
      ;;
  esac
}

# qa_state_dir: prints the private state directory (creating it), or exits.
qa_state_dir() {
  local dir
  dir="${TMPDIR:-/tmp}/qa-$(id -u)"
  # a parallel run may create it first; the checks below decide whether it is usable
  [ -e "$dir" ] || [ -L "$dir" ] || mkdir -m 700 "$dir" 2>/dev/null || true
  if [ -L "$dir" ] || [ ! -d "$dir" ] || [ ! -O "$dir" ]; then
    echo "refusing to use ${dir}: not a directory owned by you" >&2
    exit 1
  fi
  chmod 700 "$dir"
  printf '%s\n' "$dir"
}

# qa_key <repo root>: the same value for every script of one checkout on one host, so nothing has to be passed on.
# The host is part of it because container names are shared by every session that uses the same dockerd.
qa_key() { printf '%s:%s' "$(hostname)" "$1" | cksum | cut -d ' ' -f 1; }

# qa_run_dir <repo root>: prints this checkout's part of the state directory (creating it), or exits.
qa_run_dir() {
  local base dir
  base="$(qa_state_dir)" || exit 1
  dir="${base}/$(qa_key "$1")"
  mkdir -p -m 700 "$dir"
  printf '%s\n' "$dir"
}

qa_answers() { curl -s -o /dev/null --max-time 2 "$1"; }

# qa_port_used <host> <port>: something accepts connections there, HTTP or not.
qa_port_used() { (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null; }

# The port lock is shared by all checkouts of this user. A holder that died is detected by its recorded PID.
QA_LOCK=""
QA_REAP_BUSY=0
qa_lock() {
  local lock holder i empty=0
  lock="$(qa_state_dir)/port.lock" || exit 1
  for ((i = 0; i < 900; i++)); do
    if mkdir "$lock" 2>/dev/null; then
      QA_LOCK="$lock"
      echo "$$" >"$lock/pid"
      trap qa_unlock EXIT
      return 0
    fi
    holder="$(cat "$lock/pid" 2>/dev/null || true)"
    if [ -z "$holder" ]; then empty=$((empty + 1)); else empty=0; fi
    if { [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; } || [ "$empty" -ge 25 ]; then
      qa_reap_lock "$lock"
    fi
    sleep 0.2
  done
  echo "could not get the port lock ${lock}" >&2
  exit 1
}

# qa_reap_lock <lock>: removes a lock whose holder is gone. Only one waiter at a time may do it, and it looks at the
# holder again: otherwise a late waiter could remove the lock that an earlier one has just taken over.
qa_reap_lock() {
  local reap="$1.reap" holder
  if ! mkdir "$reap" 2>/dev/null; then
    # the guard is held for milliseconds: still there after many tries means its holder died
    QA_REAP_BUSY=$((QA_REAP_BUSY + 1))
    if [ "$QA_REAP_BUSY" -ge 25 ]; then
      rmdir "$reap" 2>/dev/null || true
      QA_REAP_BUSY=0
    fi
    return 0
  fi
  holder="$(cat "$1/pid" 2>/dev/null || true)"
  if [ -z "$holder" ] || ! kill -0 "$holder" 2>/dev/null; then
    rm -f "$1/pid"
    rmdir "$1" 2>/dev/null || true
  fi
  rmdir "$reap" 2>/dev/null || true
}

qa_unlock() {
  [ -n "$QA_LOCK" ] || return 0
  rm -f "$QA_LOCK/pid"
  rmdir "$QA_LOCK" 2>/dev/null || true
  QA_LOCK=""
}

# qa_owns <pid> <port>: <pid> is still the server or tunnel started for <port> (a recorded PID may have been reused).
qa_owns() {
  [ -n "$1" ] && [ -n "$2" ] || return 1
  ps -ww -o command= -p "$1" 2>/dev/null \
    | grep -Eq -- "(--port[ =]|http\.server |--url http://(localhost|127\.0\.0\.1):)$2([^0-9]|\$)"
}

qa_tree() {
  local child
  echo "$1"
  for child in $(pgrep -P "$1" 2>/dev/null || true); do qa_tree "$child"; done
}

# qa_stop_tree <pid>: stops <pid> and its descendants (npm -> shell -> vite). Fails if one of them survives.
qa_stop_tree() {
  local pids pid i alive
  pids="$(qa_tree "$1")"
  for pid in $pids; do kill "$pid" 2>/dev/null || true; done
  for ((i = 0; i < 50; i++)); do
    alive=""
    for pid in $pids; do
      # a zombie (exited, not yet reaped) is gone for our purpose
      case "$(ps -o stat= -p "$pid" 2>/dev/null)" in "" | *Z*) ;; *) alive="$alive $pid" ;; esac
    done
    [ -z "$alive" ] && return 0
    [ "$i" = 30 ] && for pid in $alive; do kill -9 "$pid" 2>/dev/null || true; done
    sleep 0.1
  done
  echo "still running:${alive}" >&2
  return 1
}

# qa_stop_recorded <pid> <port>: stops the process only if it is still ours.
qa_stop_recorded() {
  qa_owns "$1" "$2" || return 0
  qa_stop_tree "$1"
}

# qa_serve <host> <port or empty> <probe path> <log>
# Starts a server on the given port, or on the first free one from QA_PORT_BASE (default 5191), and sets PORT and
# SERVER_PID. The caller defines `qa_launch <port>`, which starts the server in the background, and
# `qa_record <port>`, which writes the state (called right after the start, so down.sh can clean up a failed run).
# A given port that is taken is an error: it may serve another run's game.
qa_serve() {
  local host="$1" want="$2" path="$3" log="$4" base="${QA_PORT_BASE:-5191}" port i failures=0
  qa_lock
  for ((port = ${want:-$base}; port < ${want:-$base} + 100; port++)); do
    if qa_port_used "$host" "$port" || qa_port_used 127.0.0.1 "$port"; then
      [ -z "$want" ] && continue
      echo "port ${port} is already in use; leave the port out to pick a free one" >&2
      exit 1
    fi
    qa_launch "$port"
    SERVER_PID=$!
    qa_record "$port"
    for ((i = 0; i < 30; i++)); do
      kill -0 "$SERVER_PID" 2>/dev/null || break
      if qa_answers "http://${host}:${port}${path}" && kill -0 "$SERVER_PID" 2>/dev/null; then
        PORT="$port"
        qa_unlock
        return 0
      fi
      sleep 1
    done
    failures=$((failures + 1))
    # a server that is alive but silent will not do better on another port
    if kill -0 "$SERVER_PID" 2>/dev/null; then
      qa_stop_tree "$SERVER_PID" || true
      break
    fi
    [ -n "$want" ] || [ "$failures" -ge 3 ] && break
  done
  echo "server did not start; see ${log}" >&2
  exit 1
}

# qa_load_env <file>: sets MODE, BASE_URL, CONTAINER, PORT, SERVER_PID and TUNNEL_PID from <file> (KEY=VALUE lines).
# Anything else is ignored. PORT is required, the others may be absent.
# Returns 1 (with all of them empty) when a value does not look right, so a caller that must still clean up can go on.
qa_load_env() {
  local k v
  MODE="" BASE_URL="" CONTAINER="" PORT="" SERVER_PID="" TUNNEL_PID=""
  while IFS='=' read -r k v || [ -n "$k" ]; do
    case "$k" in
      MODE) MODE="$v" ;;
      BASE_URL) BASE_URL="$v" ;;
      CONTAINER) CONTAINER="$v" ;;
      PORT) PORT="$v" ;;
      SERVER_PID) SERVER_PID="$v" ;;
      TUNNEL_PID) TUNNEL_PID="$v" ;;
    esac
  done <"$1"
  if [[ "$MODE" =~ ^(docker|host-docker|local)?$ ]] \
    && [[ "$BASE_URL" =~ ^(http://[A-Za-z0-9.-]+:[0-9]+(/[A-Za-z0-9._/-]*)?)?$ ]] \
    && [[ "$CONTAINER" =~ ^([A-Za-z0-9][A-Za-z0-9_.-]*)?$ ]] \
    && [[ "$PORT" =~ ^[0-9]+$ ]] \
    && [[ "$SERVER_PID" =~ ^[0-9]*$ ]] \
    && [[ "$TUNNEL_PID" =~ ^[0-9]*$ ]]; then
    return 0
  fi
  MODE="" BASE_URL="" CONTAINER="" PORT="" SERVER_PID="" TUNNEL_PID=""
  echo "unexpected content in $1" >&2
  return 1
}
