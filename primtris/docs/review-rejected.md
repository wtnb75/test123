# primtris: コードレビューで見送った指摘

`game-codereview` が、見送った指摘を理由つきで残すファイル（spec ではない）。レビュアーに渡して、同じ指摘を繰り返さないために使う。コードが無くなった行は消す。

- `src/game/scenes/Title.ts`（時間の状態機械（clock・frozenAt・schedule など）が Scene の中にあり、結線が単体テストされない）— 理由: 純粋な部分（手・時刻表・フェード・配置）は単体テスト済み。結線は QA の連続撮影で確認する方針。コントローラの切り出しは別の変更
- `src/game/scenes/Title.ts`（桁数の入れ替えのたびに `BoxesView` とタイルを破棄・再作成する）— 理由: 作り直すのは入れ替えの 1 回だけで、数十個のオブジェクト。再利用の複雑さに見合わない
- `src/game/scenes/Title.ts`（`waitStart` を `DemoDirector` の内部の時間割から Scene が再計算している）— 理由: どちらも同じ定数（`TITLE_DEMO_OPTIONS`）から作っていて、ずれない
- `src/game/scenes/Title.ts`（桁数の入れ替え後、フェードインの端数分だけ、ディレクターの開始より早く完全に現れる）— 理由: 最大 1 フレーム（spec は ±1 フレームの精度）。最初の手の時刻は正しい
- `src/game/scenes/Title.ts`（ヒントの y を、桁数を渡して `demoLayout` から読んでいる）— 理由: 値は桁数に依存しない定数で、読みにくさだけ。動作に影響しない
- `src/game/scenes/Game.ts`（待ち時間用の `placed` と `tally.placed` の二重管理）— 理由: 待ち時間の個数をスコアから切り離すのは spec の意図。等しいことは単体テストで固定済み。統合は別の変更
- `src/game/scenes/Result.ts` / `Game.ts`（Result に `score` と 3 つの小計を別々に渡す）— 理由: どちらも同じ `tally` から 1 か所で作る。ずれる経路が無い
- `src/game/logic/primtris.ts`（`PlacementResult.scoreDelta` が本番で未使用）— 理由: 既存テストが参照し、「既存のテストは書き換えない」が回帰条件。削除は無関係なリファクタ
- `src/game/logic/scoring.ts`（`applyDrop` にパラメータを注入できない）— 理由: 先回りの汎化。バランス調整は定数の変更で足りる
- `src/game/scenes/Game.ts`（Scene の結線＝加点・COMBO・リトライのリセットにテストが無い）— 理由: Scene はテスト対象外の方針。QA の撮影で確認する
- `src/game/logic/scoring.test.ts`（初期値を固定するテストと、オラクルの 5・6 の直書き）— 理由: spec の初期値を固定するのが意図。オラクルは実装と独立にするため直書き
- `src/game/scenes/Result.ts`（論理サイズが 540 × 960 以外のときの内訳の衝突）— 理由: 論理サイズは 880〜1170 で変わるが、最小の 880 でも内訳（中心 581）・RETRY（704）・TITLE（774〜846）は重ならないことを確認済み
- `src/game/logic/logLayout.test.ts`（行の高さ 23 px が固定値で、Phaser の実測ではない）— 理由: spec が行の高さを約 23 と書き、実測は QA の「ログが 4 行溜まった状態」の撮影で確かめる方針。折り返しは実測の高さで判定する
- `src/game/scenes/Game.ts`（折り返しのとき、ログが 708 の目印を越えて 772 まで届く）— 理由: spec が 772（ボックスの上端の 8 px 上）を意図した限界として書き、落下中の数値・ポップアップとの重なりを許している
- `src/game/scenes/Game.ts`（ログを depth -1 にすると、背景の物に隠れうる）— 理由: Game に不透明な背景物は無い。QA の撮影でログが見えることを確かめる
- `src/game/scenes/Game.ts`（ログの追加ごとに測定用 Text を最大 4 回 `setText` する）— 理由: 投入 1 回につき数回で毎フレームではなく、4 個のごく短い文字列。キャッシュの複雑さに見合わない
- `src/game/logic/logLayout.test.ts`（ボックス領域の高さ 180・START の下端を直書き）— 理由: spec の値を固定するのが意図。定数の変更は spec の変更なので、テストも一緒に直す
- `src/game/scenes/Title.ts` / `logic/titleDemo.ts`（ミューテーションの生き残り: `wrong.length > 0` の判定と 1e-9 の比較）— 理由: 等価（間違った候補は常に 1 つ以上ある。端数の誤差の吸収）
