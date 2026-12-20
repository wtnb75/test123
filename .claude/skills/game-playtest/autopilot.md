# Autopilot rules

The mode in which the stage skills (`game-spec`, `game-codereview`, `game-qa`,
`game-polish`, `game-balance`, `game-publish`) run without their approval
stops. `game-playtest` turns it on for its change-request loop: the user's
requests are the agreement.

The switch is a file: a stage skill's "Autopilot" behavior applies while
`<game-dir>/.autopilot.md` exists, names the current branch, and has an empty
「止まった理由」. It is on disk, so a compacted context does not turn autopilot
off: when a stage is unsure what was agreed, it reads the file again instead
of asking. A session that does not have the file is not in autopilot.

The user can withdraw it at any time ("止めて", "ここからは確認して"): remove
the file (`git clean -fX -- <game-dir>/.autopilot.md`) and the stages ask as
usual from there.

What stays the same: every `game-review`, every gate (lint, test, coverage,
build), QA, the branch rules, one change per PR, and "pushing needs the
agreement" (here: the file).

What changes, per stage:

| stage | autopilot |
|---|---|
| spec | Write it, run the review, and go on without the approval stop. The spec must say what was agreed; show the spec diff and review result in the final report, not as a question. |
| codereview | Triage by your own recommendation without asking: accept → fix, reject → drop. A **spec** finding (would change player-visible behavior beyond the agreement) is not applied: it goes into the PR body under 「未対応の指摘」. Same round limit as usual (and the lighter level for a size-S change, see `game-codereview` "Level by size"). |
| qa | As usual, with the affected Scenes shot at all four sizes of AGENTS.md 4.6, so polish does not need a second run. |
| polish | No proposal and no extra items. Check **QA's screenshots** of the affected Scenes against the 4.6 list — don't start the containers again unless a size or state is missing; fix only what breaks the agreement (cut-off text, overlap, targets under 44 px) as part of the change (re-shoot just that), then mark done. |
| balance | No tuning; the initial numbers from the agreement stay. For a **gameplay** change, measure them once with automated play (`game-balance/automated-play.md`: seeded runs, medians, stated conditions) and put the numbers in the PR body, next to the before-numbers where they exist. A number that contradicts the 変えないもの list is a stop. Presentation-only: nothing to measure. Then mark done; the PR body says the numbers are untried by hand. |
| publish | No confirmation for the commit, push and PR update; the agreement covers them. |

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
「拡張の内容」, empty 「止まった理由」 again, and resume (`game-next`).

Never in autopilot: merge, publish a dev server, delete anything but its own
throwaway files, touch other games' directories.

## The file

Write `<game-dir>/.autopilot.md` with the Write tool (the name is in
`.gitignore`, so it never reaches a commit):

```markdown
# オートパイロット合意: <game-dir>

- 日付: YYYY-MM-DD
- ブランチ: <PR のブランチ>
- 承認: テストプレイの注文

## 拡張の内容
<the numbered requests>

## 止まった理由
（止まったときだけ書く: 段階・理由・ユーザーへの質問）
```
