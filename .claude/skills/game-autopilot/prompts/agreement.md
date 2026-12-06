Ask for the approval once. Route A (pinned card): ask once, showing the card's agreement. Route B (not pinned): this replaces `game-extend` step 10; the one explicit approval covers both the extension and the autopilot.

Show the extension summary (what and why, core loop effect, controls, presentation-only or gameplay, must-not-change list, spec place, branch name, candidates left for later) and, under it, this block:

```markdown
## オートパイロット合意
- ここから PR を開くまで、確認を挟まずに進める（spec の承認 / codereview の採否 / polish・balance の選択 / push と PR 作成）
- polish・balance の調整は行わない（初期値のまま。gameplay の変更は、自動プレイの数字を PR に載せる。遊んでの調整は PR のテストプレイで行う）
- 止まる条件: 合意にない仕様の穴・合意からの逸脱・ゲートの失敗・合意の範囲を超える修正
- マージはしない（`game-playtest` で遊んでから）
```
