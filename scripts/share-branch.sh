#!/usr/bin/env bash
# Share the game changed on a remote branch through a Cloudflare Quick Tunnel, without touching the current checkout.
#
# Usage: scripts/share-branch.sh [branch]
# Env:   ALL_GAMES  space-separated game directories (the Taskfile passes it)
#        PORT       dev server port (default: the first free one from 5191)
#
# Flow: pick branch and game (_branch-game.sh) -> temporary detached worktree under /tmp -> pnpm install ->
# scripts/qa/share.sh.
# Stops (tunnel, dev server, worktree) on Ctrl-C. The dev server has no authentication: see scripts/qa/share.sh.
set -euo pipefail

PORT="${PORT:-}"
# shellcheck source=scripts/_branch-game.sh
source "$(dirname "$0")/_branch-game.sh"
echo "sharing $GAME from origin/$BRANCH" >&2

WT="/tmp/share-${GAME}-$(printf '%s' "$BRANCH" | tr '/' '-')"
cleanup() {
  trap - EXIT INT TERM
  "$WT/scripts/qa/down.sh" "$GAME" "$PORT" || true
  git worktree remove --force "$WT" || true
}
trap cleanup EXIT INT TERM

git worktree add --detach "$WT" "origin/$BRANCH" >&2
(cd "$WT" && pnpm install --frozen-lockfile >&2)
"$WT/scripts/qa/share.sh" "$GAME" "$PORT"

echo "sharing; press Ctrl-C to stop" >&2
sleep infinity
