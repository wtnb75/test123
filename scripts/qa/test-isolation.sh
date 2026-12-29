#!/usr/bin/env bash
# Test that parallel QA runs do not collide (scripts/qa/up.sh, run.sh, down.sh, share.sh).
# docker, npm and cloudflared are replaced by stubs on PATH; the scripts under test are copied into temporary
# checkouts, so nothing here touches the real containers or QA state. Linux only (uses /proc). Work files stay in
# the temporary directory.
#
# Usage: bash scripts/qa/test-isolation.sh
set -uo pipefail

SRC="$(cd "$(dirname "$0")" && pwd -P)"
T="$(mktemp -d)"
export TMPDIR="$T/tmp" STUB="$T/stub" PATH="$T/bin:$PATH"
export QA_PORT_BASE=$((20000 + RANDOM % 20000))
mkdir -p "$TMPDIR" "$STUB/containers" "$T/bin" "$T/out"

cat >"$T/bin/docker" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  inspect) echo "testnet 127.0.0.1" ;;
  rm) rm -f "$STUB/containers/$3" ;;
  run) [ -e "$STUB/fail-run" ] && exit 1; touch "$STUB/containers/$4" ;;
  ps) ls "$STUB/containers" ;;
  exec) for a in "$@"; do case "$a" in *-qa-*) [ -e "$STUB/containers/$a" ] || exit 1; break ;; esac; done
    case "$*" in *QA_BASE_URL=*) printf '%s\n' "$@" | grep '^QA_BASE_URL=' ;; *" date "*) echo 20000101 ;; esac ;;
esac
exit 0
EOF

# `npm run dev -- --port P --host H [--strictPort]` serves the game directory's path; `npm run build` writes it.
cat >"$T/bin/npm" <<'EOF'
#!/usr/bin/env python3
import http.server, os, sys
here = os.getcwd()
if sys.argv[1:3] == ["run", "build"]:
    os.makedirs("dist-shared", exist_ok=True)
    open("dist-shared/index.html", "w").write(here)
    sys.exit(0)
if os.path.exists(os.environ["STUB"] + "/fail-server"):
    sys.exit(1)
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(here.encode())
    def log_message(self, *a):
        pass
args = sys.argv
port = int(args[args.index("--port") + 1])
host = args[args.index("--host") + 1]
http.server.ThreadingHTTPServer((host, port), H).serve_forever()
EOF

cat >"$T/bin/cloudflared" <<'EOF'
#!/usr/bin/env python3
import time
print("https://stub-tunnel.trycloudflare.com", flush=True)
time.sleep(600)
EOF
chmod +x "$T/bin/docker" "$T/bin/npm" "$T/bin/cloudflared"

for co in co1 co2; do
  mkdir -p "$T/$co/scripts/qa" "$T/$co/alpha" "$T/$co/beta" "$T/$co/gamma"
  cp "$SRC"/*.sh "$SRC"/lib.mjs "$T/$co/scripts/qa/"
  echo 'process.exit(0);' >"$T/$co/scripts/vendor-phaser.mjs"
done
QA1="$T/co1/scripts/qa" QA2="$T/co2/scripts/qa"

OTHERS=()
cleanup() {
  for g in alpha beta gamma; do
    "$QA1/down.sh" "$g" >/dev/null 2>&1
    "$QA2/down.sh" "$g" >/dev/null 2>&1
  done
  for p in "${OTHERS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null; done
  pkill -f "$T/bin/" 2>/dev/null
}
trap cleanup EXIT

FAILED=0
ok() { echo "ok   $1"; }
ng() { echo "FAIL $1"; FAILED=1; }
check() { local name="$1"; shift; if "$@"; then ok "$name"; else ng "$name"; fi; }

answers() { curl -s -o /dev/null --max-time 2 "$1"; }
url_of() { sed -n 's/.*BASE_URL=\([^ ]*\) container=.*/\1/p' "$1"; }
container_of() { sed -n 's/.* container=\([^ ]*\).*/\1/p' "$1"; }
port_of() { url_of "$1" | sed -n 's|^http://[^:]*:\([0-9]*\).*|\1|p'; }
run_url() { "$1/run.sh" "$2" "$T/scenario.mjs" "$T/shots" 2>/dev/null | sed -n 's/^QA_BASE_URL=//p'; }
serves() { [ "$(curl -s --max-time 2 "$1")" = "$2" ]; }
servers_in() {
  local n=0 p
  for p in $(pgrep -f "$T/bin/npm run dev"); do [ "$(readlink "/proc/$p/cwd")" = "$1" ] && n=$((n + 1)); done
  echo "$n"
}
other_server() { # <port>: a server that belongs to nobody in this test
  python3 -m http.server "$1" --bind 127.0.0.1 --directory "$T/out" >/dev/null 2>&1 &
  OTHERS+=("$!")
  for _ in $(seq 1 50); do answers "http://127.0.0.1:$1/" && return 0; sleep 0.1; done
  return 1
}
: >"$T/scenario.mjs"

# two games started at once
"$QA1/up.sh" alpha >"$T/a.log" 2>&1 & pa=$!
"$QA1/up.sh" beta >"$T/b.log" 2>&1 & pb=$!
wait "$pa"; ra=$?
wait "$pb"; rb=$?
check "two games start at once" test "$ra$rb" = 00
check "two games get different ports" test "$(port_of "$T/a.log")" != "$(port_of "$T/b.log")"
check "two games get different containers" test "$(container_of "$T/a.log")" != "$(container_of "$T/b.log")"
check "run.sh of the first game gets its own server" serves "$(run_url "$QA1" alpha)" "$T/co1/alpha"
check "run.sh of the second game gets its own server" serves "$(run_url "$QA1" beta)" "$T/co1/beta"

# rerun in the same checkout
"$QA1/up.sh" alpha >"$T/a2.log" 2>&1
check "rerun succeeds" test "$?" = 0
check "rerun leaves one server" test "$(servers_in "$T/co1/alpha")" = 1
"$QA1/down.sh" alpha >/dev/null 2>&1
"$QA1/down.sh" beta >/dev/null 2>&1

# the same game from two checkouts
"$QA1/up.sh" alpha >"$T/c1.log" 2>&1 & pa=$!
"$QA2/up.sh" alpha >"$T/c2.log" 2>&1 & pb=$!
wait "$pa"; ra=$?
wait "$pb"; rb=$?
check "two checkouts start at once" test "$ra$rb" = 00
check "two checkouts get different ports" test "$(port_of "$T/c1.log")" != "$(port_of "$T/c2.log")"
check "two checkouts get different containers" test "$(container_of "$T/c1.log")" != "$(container_of "$T/c2.log")"
check "two checkouts keep separate state files" test "$(find "$TMPDIR" -name alpha.env | wc -l)" = 2
"$QA1/down.sh" alpha >/dev/null 2>&1
check "down.sh stops its own server" test "$(servers_in "$T/co1/alpha")" = 0
check "down.sh keeps the other server" serves "$(url_of "$T/c2.log")" "$T/co2/alpha"
check "down.sh keeps the other container" test -e "$STUB/containers/$(container_of "$T/c2.log")"
"$QA2/down.sh" alpha >/dev/null 2>&1

# down.sh without state or port
if other_server 5191; then
  "$QA1/down.sh" gamma >/dev/null 2>&1
  check "down.sh without state leaves port 5191 alone" answers "http://127.0.0.1:5191/"
else
  ng "port 5191 is needed for this case"
fi

# explicit port in use, and automatic choice around a port that does not speak HTTP
other_server "$((QA_PORT_BASE + 200))"
"$QA1/up.sh" alpha "$((QA_PORT_BASE + 200))" >"$T/d.log" 2>&1
check "an explicit port in use is an error" test "$?" != 0
"$QA1/down.sh" alpha >/dev/null 2>&1
python3 -c 'import socket,sys,time; s=socket.socket(); s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1); s.bind(("127.0.0.1",int(sys.argv[1]))); s.listen(); time.sleep(600)' "$QA_PORT_BASE" &
silent=$!
OTHERS+=("$silent")
sleep 0.5
"$QA1/up.sh" alpha >"$T/e.log" 2>&1
check "a busy port is skipped" test "$(port_of "$T/e.log")" != "$QA_PORT_BASE" -a -n "$(port_of "$T/e.log")"
"$QA1/down.sh" alpha >/dev/null 2>&1
kill "$silent"

# leftovers of a run that died
mkdir -p "$TMPDIR/qa-$(id -u)/port.lock"
echo 999999999 >"$TMPDIR/qa-$(id -u)/port.lock/pid"
timeout 60 "$QA1/up.sh" alpha >"$T/f.log" 2>&1
check "a stale lock is taken over" test "$?" = 0
envfile="$(grep -l "^PORT=$(port_of "$T/f.log")\$" $(find "$TMPDIR" -name alpha.env) /dev/null | head -n 1)"
"$QA1/down.sh" alpha >/dev/null 2>&1
sleep 600 &
unrelated=$!
OTHERS+=("$unrelated")
printf 'BASE_URL=http://127.0.0.1:1\nCONTAINER=alpha-qa-0\nPORT=1\nSERVER_PID=%s\n' "$unrelated" >"${envfile:-$T/out/none}"
"$QA1/down.sh" alpha >/dev/null 2>&1
check "a reused PID is not killed" kill -0 "$unrelated"

# a start that fails half way
touch "$STUB/fail-run"
"$QA1/up.sh" alpha >"$T/g.log" 2>&1
check "a failed container start is an error" test "$?" != 0
mv "$STUB/fail-run" "$STUB/fail-run.off"
"$QA1/down.sh" alpha >/dev/null 2>&1
check "down.sh stops the server of a failed start" test "$(servers_in "$T/co1/alpha")" = 0

# a rerun whose server does not start must not leave the previous container usable
"$QA1/up.sh" alpha >"$T/i.log" 2>&1
touch "$STUB/fail-server"
"$QA1/up.sh" alpha >"$T/j.log" 2>&1
check "a rerun whose server fails is an error" test "$?" != 0
"$QA1/run.sh" alpha "$T/scenario.mjs" "$T/shots" >/dev/null 2>&1
check "run.sh fails after a failed rerun" test "$?" != 0
mv "$STUB/fail-server" "$STUB/fail-server.off"
"$QA1/down.sh" alpha >/dev/null 2>&1

# unreadable state left by something else
"$QA1/up.sh" alpha >"$T/k.log" 2>&1
envfile="$(find "$TMPDIR" -name alpha.env | head -n 1)"
"$QA1/down.sh" alpha >/dev/null 2>&1
echo 'PORT=abc' >"$envfile"
"$QA1/up.sh" alpha >"$T/l.log" 2>&1
check "up.sh goes on over a broken state file" test "$?" = 0
check "up.sh keeps the container name over a broken state file" test "$(container_of "$T/l.log")" = "$(container_of "$T/k.log")"
"$QA1/down.sh" alpha >/dev/null 2>&1

# a run that died while taking over a stale lock
mkdir -p "$TMPDIR/qa-$(id -u)/port.lock" "$TMPDIR/qa-$(id -u)/port.lock.reap"
echo 999999999 >"$TMPDIR/qa-$(id -u)/port.lock/pid"
timeout 60 "$QA1/up.sh" alpha >"$T/m.log" 2>&1
check "a leftover reap guard does not block" test "$?" = 0
"$QA1/down.sh" alpha >/dev/null 2>&1

# shared build
"$QA1/up.sh" alpha --shared >"$T/s.log" 2>&1
check "--shared starts" test "$?" = 0
url="$(run_url "$QA1" alpha)"
check "--shared run.sh gets the sub path" test "${url%/alpha/}" != "$url"
check "--shared serves the build" serves "$url" "$T/co1/alpha"
"$QA1/down.sh" alpha >/dev/null 2>&1
check "--shared down.sh succeeds" test "$?" = 0
check "--shared server is stopped" test "$(curl -s --max-time 2 "${url:-http://127.0.0.1:1/}")" = ""

# share.sh
"$QA1/share.sh" alpha >"$T/h.log" 2>&1
check "share.sh prints the URL last" test "$(tail -n 1 "$T/h.log")" = "https://stub-tunnel.trycloudflare.com"
check "share.sh starts a server and a tunnel" test "$(servers_in "$T/co1/alpha")$(pgrep -fc "$T/bin/cloudflared")" = 11
# "localhost" may resolve to ::1, where a server of someone else can listen on the same port
check "the tunnel points at the address the server is bound to" \
  test "$(pgrep -af "$T/bin/cloudflared" | grep -c -- '--url http://127\.0\.0\.1:')" = 1
"$QA1/down.sh" alpha >/dev/null 2>&1
check "down.sh without port stops the tunnel" test "$(pgrep -fc "$T/bin/cloudflared")" = 0
check "down.sh without port stops the shared server" test "$(servers_in "$T/co1/alpha")" = 0

if [ "$FAILED" = 0 ]; then echo "all passed"; else echo "some cases failed (logs in $T)"; fi
exit "$FAILED"
