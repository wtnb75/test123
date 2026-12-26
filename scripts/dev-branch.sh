#!/usr/bin/env bash
# Run the dev server of the game changed on a remote branch, locally, without touching the current checkout.
#
# Usage: scripts/dev-branch.sh [branch]
# Env:   ALL_GAMES  space-separated game directories (the Taskfile passes it)
#        PORT       dev server port (default 8080)
#
# Flow: pick branch and game (_branch-game.sh) -> temporary detached worktree under /tmp -> pnpm install ->
# pnpm run dev (Vite's default host: localhost only).
# Removes the worktree on Ctrl-C.
set -euo pipefail

PORT="${PORT:-8080}"
# shellcheck source=scripts/_branch-game.sh
source "$(dirname "$0")/_branch-game.sh"
echo "running $GAME from origin/$BRANCH; press Ctrl-C to stop" >&2

WT="/tmp/dev-${GAME}-$(printf '%s' "$BRANCH" | tr '/' '-')"
cleanup() {
  trap - EXIT INT TERM
  git worktree remove --force "$WT" || true
}

git worktree add --detach "$WT" "origin/$BRANCH" >&2
# Set after `worktree add`: if it fails because the directory is in use by another run, leave that one alone.
trap cleanup EXIT INT TERM
(cd "$WT" && pnpm install --frozen-lockfile >&2)
(cd "$WT/$GAME" && pnpm run dev --port "$PORT" --host 0.0.0.0)
