---
name: game-playtest
description: Use when the user wants to play an open game PR before merging it — picks the PR, publishes its dev server through a tunnel, waits for the user's verdict, on OK asks the user to merge on GitHub and checks the result, and reflects change requests on the same PR branch until it is OK.
allowed-tools: Bash(deskil --version), Bash(deskil flow:*)
---

Before anything else, run `deskil --version`. If the command is not found, tell the user to run `uv tool install git+https://github.com/wtnb75/deskil` and stop.

# game-playtest

The last human step for a game PR (typically one opened by `solo:loop`,
`solo:impl`, `game-publish` or `game-balance`): play it, then merge it or change it.

The user asking for this skill is the request to publish the dev server
(AGENTS.md 9.1: it is never published on the agent's own initiative). The
URL has no authentication, so give it only to the user, and stop the tunnel
whenever this skill ends or pauses for long.

Run this skill as a step-by-step flow:

1. Run `deskil flow start ${CLAUDE_SKILL_DIR}/flow.toml [--arg pr=<number>]`.
2. Follow the instructions in the output. When the work is done, run the
   `next` command shown at the end of the output.
3. Repeat until the output ends with `Flow complete.`

## Inputs

- `PR=<number>` (optional). Without it the flow lists the open game PRs and
  asks which one. Several PRs waiting is normal after `solo:loop` runs:
  they are played one after another.
- Needs `cloudflared` (see `scripts/qa/share.sh`).

The user merges on GitHub; the agent never runs `gh pr merge`. Only PRs
from this repository are taken (never a fork).

## Checklist (before reporting a merge)

- The PR merged was the one the user played, at the head commit that was
  shown to them when they were asked to merge (the flow compares it with
  the PR's head afterwards; nothing else is pushed after the play).
- What the PR left open is named in the merge report (and added to the
  backlog after the merge if the user wants it kept).
- CI was green and the PR mergeable at the moment of the merge.
- The tunnel and the dev server are stopped.
- The user's change requests are all either done, or listed as left for a
  later PR.

## Change requests

The change-request loop runs in autopilot: read `autopilot.md` (next to this
file).

## Added by the flow conversion

- `check_state` has `max_visits = 6` and `requests` has `max_visits = 10`
  (exceeding either ends at `blocked`). The original had no limits.
- The `cloudflared` check moved to the first state (`begin`).
