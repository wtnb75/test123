# レビューで見送った指摘（shogello）

`game-codereview` で却下した指摘と理由です。次のレビューで同じ指摘が出たとき、再び議論しないために残します。仕様（`spec.md`）ではありません。

- `src/game/scenes/Game.ts`（`cpuTurn`）: CPU に合法手が無いとき何もせず固まる — 理由: 勝敗判定（`judge`）が「次に指す側に動かせる手が無い」を必ず先に終局にするので、手の無い状態で CPU の番にはならない。到達しない分岐を足すと、かえって読みにくくなる
- `src/game/scenes/Game.ts`（`onKey`）: 使わないキー（Shift・Tab など）でも `keyboardUsed` が立ち、成る / 成らないボタンのフォーカス枠が出る — 理由: 枠が出るだけで操作には影響せず、次のポインタ操作で消える。直すには対象キーの一覧が要り、かえって読みにくくなる
- `src/game/scenes/Game.ts`（ふくらみの絵）: 絵を必要になったときに作るので、大量に寝返る手で Text を何個も作る — 理由: 作るのは、これまでの最大の寝返り枚数に達したときだけの 1 回。事前に最大の 63 個を作ると、毎回の Scene 開始で無駄になる。1 フレームの遅れが見えたら QA で直す
- `src/game/scenes/Game.ts`（ふくらみの絵）: 本物の駒の文字の上にコピーを重ねるので、始まりと終わりの 1 フレームだけ文字が濃く見えるかもしれない — 理由: 同じ絵の重ね描きで、ふくらむ間はコピーが元を覆う。spec は重ねるかどうかを実装裁量にしている。見えるかは QA の連続撮影で判断する
- `src/game/scenes/Game.ts`（`paintPiece`）: 角丸の半径 6・縁の色・枠の太さが直書き — 理由: 見た目の細部（spec の実装裁量）。駒の大きさを変える予定はなく、`PIECE_INSET` と別の値であることに問題はない
- `src/game/logic/effects.test.ts`・`flow.test.ts`: `Set` の確認や「新しいセル」の確認が、直前の確認と重なっている — 理由: 冗長だが無害。spec のテスト観点（動かしたマスと寝返ったマスは重ならない）を、そのまま読める形で残す
- `src/game/logic/layout.ts`: HUD の行の位置・Title / Result の縦位置・ボタンの間隔が `params.ts` に無い — 理由: 見た目の配置（spec の実装裁量）で、ゲームバランスに関わる数値ではない。画面レイアウトの数値は `layout.ts` に置く方針
- `src/game/logic/rules.test.ts`: `MOVE_LIMIT` が 100 であることを固定するテストは、手数制限を短くすると落ちる — 理由: spec のテスト観点が値を挙げていて、意図しない変更を捕まえるためのもの。値を変えるときは spec と一緒に直す
- `package.json`（`description`）: 駒取りと寝返りの並びが「取ると寝返る」とも読める — 理由: プレイヤーに表示されない開発向けの一行で、README と spec はルールを正確に書いている
- `docs/backlog.md`（`flip-effects`）: 「王を寝返らせたときの演出」が王を取る決着を含まない — 理由: 寝返りの演出のカードで、対象を広げるかは着手するときに決める
- `src/game/scenes/ui.ts`（`addChoice`）: `addButton` の押す・離す・外れる処理を写していて、片方だけ直したときにずれる。`pointerupoutside` も無い — 理由: `addButton` は押した見た目まで絡んでいて、共通化は別の変更。`pointerout` と `wasCanceled` で取り消しは足りる
- `src/game/logic/cpu.ts`（`replyScores`）: 候補ごとに `applyMove`（内部で `judge` が手を作る）と `allMoves` で、手の生成が 2 回になり、深さ 1 でも返しをすべて評価するので遅い — 理由: 初期局面から終盤までの 990 局面で、「ふつう」「つよい」の 1 手は中央値 約 1ms、最大 約 2ms（PC の Node）、CPU を 6 倍に絞ったブラウザでも 40ms 未満で、目安の 1 秒（スマホ）に十分収まる。早い打ち切りを足すと読みにくくなる
- `src/game/logic/cpu.test.ts`: 検証用の `canFellKing` が `applyMove` と `judge` を共有しているので、`judge` の誤りは両方に出る — 理由: `judge` と `applyMove` は `rules.test.ts` が、手で数えた値で確かめている
- `src/game/scenes/ui.ts`（`SceneExit.leaving`）: 単体テストが無い — 理由: Scene の糊付けで、START のあとに矢印キーを押しても強さが変わらないことは QA で確かめる
- `src/game/scenes/Title.ts`: ローカルの別名 `const accepting = this.accepting` が冗長 — 理由: 無害な書き方の好みで、直しても挙動は変わらない
