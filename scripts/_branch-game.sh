# shellcheck shell=bash
# Sourced by share-branch.sh and dev-branch.sh: pick a remote branch and the game it changes.
#
# Needs: ALL_GAMES  space-separated game directories (the Taskfile passes it)
# Args:  $1         branch (optional; asked with fzf, or `select` without fzf)
# Sets:  BRANCH, GAME (exits on failure)
#
# Flow: list live remote branches -> pick one -> `git diff --name-only origin/main...origin/<branch>` -> the games
# whose directory appears in it.
GAMES="${ALL_GAMES:?ALL_GAMES is required (run through: task share:branch / task dev:branch)}"

git fetch --prune origin >&2

BRANCH="${1:-}"
if [ -z "$BRANCH" ]; then
  BRANCHES=()
  # No `mapfile`: macOS ships bash 3.2.
  while IFS= read -r b; do BRANCHES+=("$b"); done < <(git for-each-ref --format='%(refname:strip=3)' refs/remotes/origin | grep -vxE 'HEAD|main')
  [ "${#BRANCHES[@]}" -gt 0 ] || { echo "no remote branches other than main" >&2; exit 1; }
  if command -v fzf >/dev/null 2>&1; then
    BRANCH="$(printf '%s\n' "${BRANCHES[@]}" | fzf --prompt='branch> ')"
  else
    PS3='branch number: '
    select BRANCH in "${BRANCHES[@]}"; do [ -n "$BRANCH" ] && break; done
  fi
fi
[ -n "$BRANCH" ] || { echo "no branch selected" >&2; exit 1; }
git rev-parse --verify --quiet "origin/$BRANCH" >/dev/null || { echo "no such remote branch: $BRANCH" >&2; exit 1; }

# Games whose directory has a changed file (shared/* and the like never match: only ALL_GAMES entries count)
CHANGED="$(git diff --name-only "origin/main...origin/$BRANCH")"
FOUND=()
for g in $GAMES; do
  if printf '%s\n' "$CHANGED" | grep -q "^${g}/"; then FOUND+=("$g"); fi
done
[ "${#FOUND[@]}" -gt 0 ] || { echo "origin/$BRANCH changes no game (shared packages and docs only?)" >&2; exit 1; }

if [ "${#FOUND[@]}" -eq 1 ]; then
  GAME="${FOUND[0]}"
else
  echo "origin/$BRANCH changes several games:" >&2
  PS3='game number: '
  select GAME in "${FOUND[@]}"; do [ -n "$GAME" ] && break; done
fi
