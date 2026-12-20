---
name: game-item
description: Use when the user wants to build one backlog item (docs/solo/<ID>.md) through the game-* stages instead of solo:impl — e.g. "B-002 を game で進めて" — for a change to a published game where feel, browser QA or the user's approval of the spec matters.
allowed-tools: Bash(deskil --version), Bash(deskil flow:*)
---

Before anything else, run `deskil --version`. If the command is not found, tell the user to run `uv tool install git+https://github.com/wtnb75/deskil` and stop.

# game-item

The entry from the backlog into the game stages. It checks one `ready` item,
cuts the branch `solo/<ID>` and hands the item to `game-spec`; the chain then
runs as usual (`game-next`), and `game-publish` marks the item `done`.

The branch name is what ties the work to the item: `solo:loop` and
`game-playtest` recognise a pull request from `solo/<ID>`. Until that pull
request is open, `solo:loop` does not know the item is taken, so don't run the
loop meanwhile.

Use `solo:impl` instead for an item outside a single published game
(`repo`, `shared/`, several games), or one that needs no user attention.

Run this skill as a step-by-step flow:

1. Run `deskil flow start .claude/skills/game-item/flow.toml --arg id=<ID>`.
2. Follow the instructions in the output. When the work is done, run the
   `next` command shown at the end of the output.
3. Repeat until the output ends with `Flow complete.`
