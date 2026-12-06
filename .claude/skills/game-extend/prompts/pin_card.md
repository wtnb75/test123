Write the agreement into the card in `<game-dir>/docs/backlog.md`, by adding these two fields at the end of the card (and correct the card's own 狙い / 何を足すか / 種別 / 規模 where the dialogue revised them):

```markdown
- 状態: 着手可（YYYY-MM-DD、基準 `<sha>`）
- 合意:
  - 足すもの: <concretely; the rules and where on the screen>
  - 操作: <added or changed controls, or なし>
  - 見た目と初期値の方向: <direction; the numbers already decided>
  - 変えないもの: <the must-not-change list>
  - 意図して変えるもの: <existing behavior that changes, or なし>
  - 測ったこと: <bot comparison / hand-worked join from the must-not-change step, with conditions; or なし>
  - spec の置き場所: <docs/spec.md の節 / docs/spec/<slug>.md>
  - ブランチ: <type>/<game-dir>-<slug>
```

`基準` is the commit the agreement was made against:
`git log -1 --format=%h origin/main -- <game-dir>/src <game-dir>/docs/spec.md <game-dir>/docs/spec`.
Write for a reader without this conversation: `game-autopilot` builds from these lines and the spec alone, and stops on anything they don't answer. Candidates left for later become cards of their own now (the `game-backlog` card format). The card keeps its place in the order unless the user moves it (a pinned card is taken before the top card by `game-autopilot`, so pinning is how the user says "this one next").
