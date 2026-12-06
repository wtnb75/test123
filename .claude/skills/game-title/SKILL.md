---
name: game-title
description: Use when the user wants a Title screen with a demo (a bot playing in the background or a short replay of the game) added to an already-published game in this monorepo — decides how the demo is made, how the Title is laid out down to the smallest phone screens, and what must not change, then hands off to game-spec. Conversation only; no files touched.
allowed-tools: Bash(deskil --version), Bash(deskil flow:*)
---

Before anything else, run `deskil --version`. If the command is not found, tell the user to run `uv tool install git+https://github.com/wtnb75/deskil` and stop.

# game-title

The entry point for putting a Title (name, START, controls) and a demo of
the game behind or beside it onto a published game. It is the sibling of
`game-extend` for one recurring kind of change: **presentation-only**, no
rule, score or number of the game changes, and the work is the same shape
every time (see `docs/title-demo-survey.md` and the games already done:
first-game, pushline, spotdiff, primtris, digdle, calc1, absorb).

Like `game-extend`, this is a conversation, not an implementation step: no
files are touched and no `status_*` key is written here. Once the user
approves, `game-spec` opens the branch, writes `docs/spec/title-demo.md`
and resets the downstream stages, and the normal impl → … → publish chain
runs again.

Read `shared/title-demo/README.md` first — it holds the shared parts
(`DemoDirector`, `TitleDemoRunner`, the spec template, the "real game in
the background" pattern and its pitfalls) and is the source of truth for
how the demo is built. This skill decides *this game's* choices.

Run this skill as a step-by-step flow:

1. Run `deskil flow start ${CLAUDE_SKILL_DIR}/flow.toml [--arg package=<game-dir>]`.
2. Follow the instructions in the output. When the work is done, run the
   `next` command shown at the end of the output.
3. Repeat until the output ends with `Flow complete.`

## Inputs

- `PACKAGE=<game-dir>`. If not given, the flow asks.
- Requires `status_publish: done` (same rules as `game-extend`).
- Not for a game that already has a Title and a demo: a change to the demo
  is a `game-extend` / `game-polish` change.

## Added by the flow conversion

- The steps, the layout table, the bot rules and the handoff notes live in
  `flow.toml` (`prompts/handoff.md` for the handoff).
- `method` and `summary` have `max_visits = 4` (exceeding either ends at
  `too_long`). The original had no limit. `summary` can go back to `method`
  or `layout`.
