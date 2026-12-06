---
name: game-extend
description: Use when the user wants to add a new element or feature to an already-published game in this monorepo — picks exactly one extension, agrees why, how it affects the core loop, what must not change and where it goes in the spec, then hands off to game-spec — or, with MODE=pin, records the agreement in the backlog card (状態: 着手可) so game-autopilot can build it later without the dialogue. Conversation only; no files touched except the backlog in MODE=pin.
allowed-tools: Bash(deskil --version), Bash(deskil flow:*)
---

Before anything else, run `deskil --version`. If the command is not found, tell the user to run `uv tool install git+https://github.com/wtnb75/deskil` and stop.

# game-extend

The entry point for growing a game after it has shipped. `game-idea`
starts from nothing; this starts from a working, published game and
decides the next *one* thing to add to it. Like `game-idea`, this is a
conversation, not an implementation step: no files are touched and no
`status_*` key is written here. Once the user approves, `game-spec` takes
over — it opens the branch, revises the spec and resets the downstream
stages, and the normal impl → … → publish chain runs again. With
`MODE=pin` the agreement is written into the backlog card instead, for a
later `game-autopilot` run.

Run this skill as a step-by-step flow:

1. Run `deskil flow start .claude/skills/game-extend/flow.toml [--arg package=<game-dir>|all] [--arg mode=pin] [--arg caller=autopilot] [--arg card=<slug>]`.
2. Follow the instructions in the output. When the work is done, run the
   `next` command shown at the end of the output.
3. Repeat until the output ends with `Flow complete.`

## Inputs

- `PACKAGE=<game-dir>`, or `all` for a pin sweep. If not given, the flow asks.
- `MODE=pin` (optional): agree now, build later (「詰めるだけ」「着手可にしておいて」).
- `CALLER=autopilot` (optional): `game-autopilot` calls this skill for steps
  1-9 and replaces step 10's approval by one combined approval (the
  extension plus the autopilot agreement).
- `CARD=<slug>` (optional): the starting card chosen by the caller.
- Requires `status_publish: done`.

## Modes

- **Normal**: ends at step 10 with explicit approval, then invokes
  `game-spec` with `PACKAGE=<game-dir>` and the summary. `game-spec` treats
  it as a post-publish revision (new `<type>/<game-dir>-<slug>` branch from
  `origin/main`, spec revision, downstream stages reset), then `game-next`
  drives the chain. The candidates the user didn't pick go into the
  summary's "left for later" list; `game-spec` records them in the backlog.
- **Pin only (`MODE=pin`)**: the dialogue is the same (nothing shortened: a
  later `game-autopilot` run has only what is written here), but the
  agreement is written into the backlog card as `状態: 着手可` and `合意`,
  on a docs-only branch. Nothing is built.
- **Pin sweep (`PACKAGE=all`)**: the top card of every game in turn, for a
  grooming session, so that a later `game-autopilot N=<count>` has something
  to run in each.

A 着手可 card whose game changes later is checked by `game-autopilot`
against its `基準`; it is not this skill's job to keep it fresh.

## Added by the flow conversion

- All of "Process", "Pin only" and "Pin sweep" live in `flow.toml`; the card
  template is `prompts/pin_card.md`.
- New args `caller` and `card` make the existing call from `game-autopilot`
  expressible. `run_backlog` has `max_visits = 3` (added; exceeding it ends
  at `end_no_card`).
- In a pin sweep, 「飛ばす」 is a choice at `pick`, `pin_down` and `summary`
  (`notes.common.sweep_skip`).
