# stepup: code review で見送った指摘

`game-codereview` が、見送った指摘を理由つきで残すファイルです（次の回・次のサイクルで同じ指摘を繰り返さないため）。仕様ではありません。

- `src/game/scenes/Game.ts` の update: 物理が可変 `dt` で進み、ジャンプの頂点がリフレッシュレートで変わる（60Hz 約 99.9 px、120Hz 約 102 px、30fps 約 95 px） — 理由: 差は最大でも約 5%。1/60 s の固定刻みにすると、スマホに多い 120Hz の画面でカクつく。仕様は固定刻みを許可しているが求めてはいない。QA・`game-balance` で端末差が見えたら再検討する
- `src/game/scenes/Game.ts` の `pending`: 案内（縦にしてください）が出たとき、ためたアクションが残り、案内が消えた直後に空打ちが起きる — 理由: `pending` に入るのは案内が出ていない間だけで毎フレーム消費される。残るのは、操作と向き変更が同じフレームに重なった 1 回分だけで、実際にはほぼ起きない
- `src/game/scenes/Game.ts` の render ほか: 毎フレーム小さなオブジェクトを作る（予告の三角形、`judge` のクロージャ、`pressAction` の `filter`） — 理由: 多くても 1 フレームに 10 個ほどで、AGENTS.md 4.2 の「不要な生成」に当たるほどではない。可読性を優先する（実装レビューでも許容と判断）
- `src/game/logic/sim.ts` の `0.5`、`src/game/logic/physics.ts` の `SCREEN_WIDTH * 2`: パラメータ表に無い数値の直書き — 理由: どちらも仕様の本文が固定している値（クリアの許容 `goalY + 0.5`、「画面より広い」足場）で、調整の対象ではない
- 3 つの Scene の `__qa` の重複と `window` への代入 — 理由: 開発専用で本番ビルドには入らない（`__qa` が `dist/` に無いことを `game-check` で確認済み）。他のゲームも同じ形
- `src/game/scenes/ui.ts`: `BG_CSS` と `BG_COLOR`、`COLOR.goalText` と `COLOR.goal` が同じ色を 2 回書いている — 理由: 見た目の細部（実装裁量）で挙動に影響しない。変えるときは同じファイルの隣の行
- `src/game/scenes/Game.ts` の開発専用 `warp` の `0.6` — 理由: QA 用のおおまかな位置合わせで、本番ビルドには入らない
- `src/game/scenes/Game.ts` の `onBlur`: blur で `pending` とキーの状態を消さない — 理由: キーは Phaser が blur で自動的にリセットする。`pending` は高々 1 フレーム分（案内のときと同じ）
- `src/game/scenes/Game.ts` の update: 毎フレーム `before`（`{ x, y, onGround, vy }`）を 1 個作る — 理由: 1 フレームに 1 個の小さなオブジェクトで、上の「小さな毎フレームの生成」と同じ種類
- `src/game/scenes/Game.ts` の `renderOverlay`: 変わらない溝・ゴールの印を毎フレーム描き直す。`0.25`（溝の不透明度）と土煙の `- 2` が params.ts に無い — 理由: 描画の負荷は無視できる。2 つの値は見た目の細部（実装裁量）
- `src/game/scenes/ui.ts`: 控えめなボタンの縁の太さ・色が三項演算子の直書き — 理由: 見た目の細部（実装裁量）
- `src/game/logic/color.ts`: テストでしか使われない関数（`luminance` など）が本番のソースにある — 理由: 使われないのでビルドで除かれる。仕様の「4.5:1 を確かめる」ための純関数として残す
- `src/game/scenes/Game.ts` の `renderOverlay`: 帯の位置は `scale.gameSize.height`、濃さは `sim.height` と、画面の高さの出どころが 2 つある — 理由: Game の間は論理サイズが変わらない（`create` で決めて固定）ので、常に同じ値
- `src/game/logic/effects.test.ts` の「開始・ゴールの足場は点滅しない」が、ガードの有無で結果が変わらない — 理由: 指摘が誤り。テストは年齢 2.65 の足場の `kind` だけを変えて使うので、ガードを外すと 0.15 になって落ちる
- `src/game/logic/best.ts` の `runRecord`: 0 m の下限が `clear` より先に効き、`meters` が無い・0 の `clear` は保存されない — 理由: Game は `clear` のとき必ず 200 を渡す（到達不能）。仕様は「高さ 0 m は記録しない」で、判定は高さに対して行う
- `src/game/logic/best.ts` の `runRecord`: 整数・`GOAL_METERS` で頭打ちを前提にしていて、ここで丸めない — 理由: 丸めは Game 側の表示用の高さ（`displayMeters`）の責務で、Result はその値だけを受け取る（仕様「Result へ渡すもの」）。到達しない呼び出し元への防御は足さない
- `src/game/scenes/Result.ts` / `Title.ts` の記録の呼び出し回数（1 回だけ・毎回 `load`・Game が呼ばない）にテストが無い、「1 回だけ書く」テストが落ちえない — 理由: Scene のグルーは仕様が QA・目視に任せている（`scenes/**` はカバレッジの対象外）。ロジック側は `recordRun` の書き込みと `titleBestText` の読み直しで押さえてある
- `src/game/scenes/Result.ts`: `recordRun` が `create` の途中にあり、`data.meters ?? 0` を 2 回書いている。記録と表示行を分けるべき — 理由: Result は `RESIZE` で作り直さない（仕様）ので 1 回だけ。仮定の将来の変更への備えで、見た目のための分割はしない
- `src/game/logic/layout.test.ts` の自己ベストの行の配置テストが、9・10・11・28 を直書きしている — 理由: 正確な値（344 / 595 / 336 / 272）は別に固定している。文字の高さの概算で、フォント変更時は仕様の改訂と一緒に直す
- `src/game/scenes/ui.ts` の `COLOR.newBest` にコントラストのテストが無い — 理由: 背景 `#1b2540` との比はおよそ 7.5:1。テストで確かめるには Phaser を読み込む `ui.ts` を import するか色を二重に書く必要がある。色は実装裁量
- `src/game/logic/best.ts`: ほかのゲームと同じ形の `recordRun` / `titleBestText` を共有パッケージに寄せるべき — 理由: ゲームをまたぐリファクタリングで、この変更の目的（stepup の記録）の外。バックログ向き
- `src/game/scenes/Title.ts`: import の並び順、静的なラベルの途中での記録の読み込み — 理由: 見た目だけの指摘で、仕様どおり（Title に入るたびに読む）
- `src/game/logic/physics.test.ts` の「上昇中は通り抜ける」: `vy >= 0` の条件を確かめていない — 理由: 上昇中は前の足が上面以上にあれば新しい足は上面に届かないので、`vy >= 0` が無くても結果が変わらない（等価変異。変異チェックで確認済み）
- `src/game/logic/sim.ts` の `judge(s, fatalHit = false)`: 既定値が「当たりなし」で、旧来の `judge(s)` が弾を見ない — 理由: `judge` は `stepSim` からだけ呼ぶ内部関数で、弾の判定は `resolveHits` に移した（仕様どおり）。引数を必須にすると取り残し・クリアの既存テストが全部変わるだけで、得るものが無い
- `src/game/logic/sim.test.ts` の「致命的な当たりが優先」2 件が `judge(s, true)` の短絡しか見ない — 理由: 優先順位は `lives.test.ts` の `stepSim` 経由のテスト（致命的・非致命 × クリア・取り残し 4 通り）で押さえている。この 2 件は `judge` 単体の確認
- `src/game/logic/lives.test.ts` の配置・パラメータのテストが定数を直書きで固定している — 理由: 仕様のパラメータ表の値を固定するのが目的（`game-balance` で変えるときは仕様と一緒に直す）。実際の描画の大きさは QA のスクリーンショットで確かめる
- `src/game/scenes/Game.ts` の import の並び（`HIT_*` と `HINT_*`）: lint は通っていて、並び順の規則は無い — 理由: 見た目だけの指摘
- `src/game/logic/demoBot.ts` のボット: 落下中に足より下の弾へ当たる、斜めの弾の通過位置を今の高さで予測する — 理由: デモだけの挙動で、足より下を「落ちる線まで」数える案は 300 シードの被弾が 345→320 と小差で、H = 528 では増えた（作り直しは 9→1 に減る）。気になる場合はバックログで詰める
- `src/game/logic/demoRun.ts` の走り始め: 足場を作る線まで地面がスクロールする数秒は空中の足場が出ない — 理由: 中央〜下部にとどまる方針の結果で、ジャンプは見えている
- `src/game/logic/demoRun.test.ts` の品質テスト: 被弾数を測らない — 理由: 回避の向きは `demoBot.test.ts` の手計算の例で固定している。走りの品質は生存の割合で見る
- `src/game/logic/effects.ts` の `invulnAlpha`: 残り時間の浮動小数の引き算で、点滅の切り替えが 0.1 s の境界で 1 フレームずれうる — 理由: 見えない差（60 fps で 1 フレーム）。仕様のテストも境界を避けて区間の真ん中で確かめている
