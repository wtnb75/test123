#!/usr/bin/env bash
# Run one Playwright script where up.sh put the browser (a QA container, or here in local mode), then copy its
# screenshots out.
#
# Usage: scripts/qa/run.sh <game-dir> <script.mjs> <out-dir> [extra files to copy next to the script...]
#
# The script imports helpers with `import { ... } from './lib.mjs'` (see scripts/qa/lib.mjs) and writes
# screenshots with lib's `shot`. Extra files (e.g. a JSON with answer positions) land next to the script: use
# relative paths (the directory is /work in a container, <game-dir>-work in local mode). The shots folder is emptied first, so each run only returns its own screenshots.
set -euo pipefail
# shellcheck source=scripts/qa/_state.sh
source "$(dirname "$0")/_state.sh"

GAME="${1:?usage: run.sh <game-dir> <script.mjs> <out-dir> [extra files...]}"
SCRIPT="${2:?script.mjs missing}"
OUT="${3:?out-dir missing}"
shift 3

qa_check_game "$GAME"
ENV_FILE="$(qa_run_dir "$(cd "$(dirname "$0")/../.." && pwd -P)")/${GAME}.env"
[ -f "$ENV_FILE" ] || { echo "run scripts/qa/up.sh ${GAME} first" >&2; exit 1; }
qa_load_env "$ENV_FILE" || { echo "run scripts/qa/up.sh ${GAME} again" >&2; exit 1; }

if [ "$MODE" = local ]; then
  WORK="$(dirname "$ENV_FILE")/${GAME}-work"
  rm -rf "$WORK/shots"
  mkdir -p "$WORK/shots"
  cp "$SCRIPT" "$WORK/"
  for f in "$@"; do cp "$f" "$WORK/"; done
else
  docker exec "$CONTAINER" bash -c 'rm -rf /work/shots && mkdir -p /work/shots'
  docker cp "$SCRIPT" "${CONTAINER}:/work/$(basename "$SCRIPT")"
  for f in "$@"; do docker cp "$f" "${CONTAINER}:/work/$(basename "$f")"; done
fi

status=0
if [ "$MODE" = local ]; then
  (cd "$WORK" && QA_BASE_URL="$BASE_URL" QA_SHOTS_DIR="$WORK/shots" node "$(basename "$SCRIPT")") || status=$?
else
  docker exec -w /work -e "QA_BASE_URL=${BASE_URL}" "$CONTAINER" node "$(basename "$SCRIPT")" || status=$?
fi

mkdir -p "$OUT"
if [ "$MODE" = local ]; then
  cp -R "$WORK/shots/." "$OUT/"
else
  docker cp "${CONTAINER}:/work/shots/." "$OUT/"
fi
echo "screenshots: $OUT ($(ls "$OUT" | wc -l) files)"
exit "$status"
