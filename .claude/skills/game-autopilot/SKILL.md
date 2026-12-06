---
name: game-autopilot
description: Use when the user wants a backlog card of a published game (or several, N=) carried through to an open PR without further stops (autopilot) — a card already pinned down (状態: 着手可) runs on its recorded agreement, any other card is first pinned down in a few rounds of dialogue; then spec, impl, test, check, codereview, qa and publish run on the agreed content. Merging is game-playtest's job.
allowed-tools: Bash(deskil --version), Bash(deskil flow:*)
---

Before anything else, run `deskil --version`. If the command is not found, tell the user to run `uv tool install git+https://github.com/wtnb75/deskil` and stop.

# game-autopilot

`game-extend` plus "and then don't stop". The work has two halves that need
different things from the user:

- **deciding what to build** needs the user's attention (a few rounds of
  questions), and few tokens;
- **building it** (spec → … → an open PR) needs tokens, and no attention.

They don't have to happen in the same session. A card pinned down earlier
(`game-extend MODE=pin`, typically while grooming the backlog) carries its
agreement in `docs/backlog.md` as `状態: 着手可`; this skill then runs on it
without the dialogue. A card that is not pinned is pinned here first. The
playtest and the merge come afterwards (`game-playtest`).

This skill adds no new stage and no status key. It records the agreement in
a file (`<game-dir>/.autopilot.md`, git-ignored) so the stage skills can skip
their approval stops (each has an "Autopilot" section).

Run this skill as a step-by-step flow:

1. Run `deskil flow start .claude/skills/game-autopilot/flow.toml [--arg package=<game-dir>] [--arg n=<count>]`.
2. Follow the instructions in the output. When the work is done, run the
   `next` command shown at the end of the output.
3. Repeat until the output ends with `Flow complete.`

## Inputs

- `PACKAGE=<game-dir>` (optional). If given, use it as is and skip the
  choice of the game (the card is still chosen). Otherwise the flow chooses.
- `N=<count>` (optional, default 1). Run that many cards one after another,
  each of a different game, each to its own branch and PR. Only 着手可 cards
  are taken when `N` > 1.

## Autopilot rules

The file is the switch: a stage skill's "Autopilot" section applies while
`<game-dir>/.autopilot.md` exists, names the current branch, and has an
empty 「止まった理由」. It is on disk, so a compacted context does not turn
autopilot off: when a stage is unsure what was agreed, it reads the file
again instead of asking. A session that does not have the file (a new
checkout: the uncommitted work is gone with it) is not in autopilot.

The user can withdraw it at any time ("止めて", "ここからは確認して"): remove
the file (`git clean -fX -- <game-dir>/.autopilot.md`) and the stages ask as
usual from there.

`game-playtest` uses the same switch for its change-request loop: it writes
the file with the user's requests as the agreement.

What stays the same: every `game-review`, every gate (lint, test, coverage,
build), QA, the branch rules, one change per PR, and "pushing needs the
agreement" (here: the file).

What changes, per stage:

| stage | autopilot |
|---|---|
| spec | Write it, run the review, and go on without the approval stop. The spec must say what was agreed; show the spec diff and review result in the final report, not as a question. |
| codereview | Triage by your own recommendation without asking: accept → fix, reject → drop. A **spec** finding (would change player-visible behavior beyond the agreement) is not applied: it goes into the PR body under 「未対応の指摘」. Same round limit as usual (and the lighter level for a size-S card, see `game-codereview` "Level by size"). |
| qa | As usual, with the affected Scenes shot at all four sizes of AGENTS.md 4.6, so polish does not need a second run. |
| polish | No proposal and no extra items. Check **QA's screenshots** of the affected Scenes against the 4.6 list — don't start the containers again unless a size or state is missing; fix only what breaks the agreement (cut-off text, overlap, targets under 44 px) as part of the change (re-shoot just that), then mark done. |
| balance | No tuning; the initial numbers from the agreement stay. For a **gameplay** card, measure them once with automated play (`game-backlog` "Automated play": seeded runs, medians, stated conditions) and put the numbers in the PR body, next to the before-numbers where they exist (the card's 根拠, the comparison from `game-extend` step 5, or a condition in which the new element is off) — don't build a second checkout for it. A number that contradicts the 変えないもの list is a stop. Presentation-only: nothing to measure. Then mark done; the PR body says the numbers are untried by hand. |
| publish | No confirmation for the commit, push and `gh pr create`; the agreement covers them. |

Stop and tell the user (end the turn) when:

- the spec, impl, test or review finds a question the agreement doesn't
  answer (a spec gap, a conflict with the must-not-change list);
- a gate or QA fails and the fix would go beyond the agreed scope, or the
  same stage fails twice;
- the work turns out to need a second purpose (it no longer fits one PR);
- anything would need an external asset, a new dependency, or a change to
  `Taskfile.yml`'s `GAMES`.

Before ending the turn, write the stage, the reason and the question under
「止まった理由」 in `.autopilot.md`. When the user answers, add the answer to
「拡張の内容」, empty 「止まった理由」 again, and resume (`game-next`); the
chain is back in autopilot without a second approval.

Never in autopilot: merge, publish a dev server, delete anything but its own
throwaway files, touch other games' directories.

## Added by the flow conversion

- Choosing the game and card, routes A (pinned) and B (not pinned), the
  agreement block (`prompts/agreement.md`), the `.autopilot.md` template
  (`prompts/autopilot_file.md`), the stop handling, completion and the
  `N` > 1 loop live in `flow.toml`.
- `survey` has `max_visits = 30` (exceeding it ends at `report_done`); it
  bounds re-picking and the `N` > 1 loop. The limit was added by the
  conversion: the original had none.
- Not in the flow: the "Autopilot rules" above (the per-stage table), which
  the other stage skills refer to.
