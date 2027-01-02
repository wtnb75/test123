# Title とデモ

`docs/spec.md` の拡張。`Title` の背後で、ボットが本物のステージ 1（`stepSim`）を遊ぶ `Demo` Scene を流す。見た目だけの変更で、ルール・数値・保存・自己ベスト・Title の文言と START の操作（ステージ 1 を始める）は変えない。∞ ボタンは [endless.md](endless.md) の拡張で、デモは ∞ に変わらない。

## 概要

`Title`（ゲーム名・`STEPUP`・ステージ名・遊び方の説明 5 行・自己ベスト・`START`・`∞`）の背景で、本物の `Game` のステージ 1 と同じ盤面・自分・足場・弾・予告・演出を、ボットの入力で動かす `Demo` Scene を流す。ボットは画面の中央〜下部にいて、ジャンプと空中の足場を使いながら弾と予告をよける（開始前に、このゲームにしかない「ジャンプと空中の足場」の動きと、よけて遊ぶゲームであることが見える）。画面の上部まで登り続けることはしない。説明 5 行はそのまま残し、背景は暗幕で少し暗くする。

## 操作仕様

- `Title` の操作は変わらない（[docs/spec.md](../spec.md) の「操作仕様」）。START ボタンのタップ / クリック（押した場所で離したとき）、`Space` / `Enter` で、最初の 1 回だけ `Game`（ステージ 1。dev では `?stage=N`）を始める。`∞` ボタンは [endless.md](endless.md) のとおり（デモはそのまま続く）。
- デモは操作を受け付けない（`Demo` は入力のリスナーを持たない。画面のほかの場所のタップ・クリック・キー入力は何も起こさない）。
- 「画面を縦にしてください」の案内が出ている間は、`Title` の入力もモードボタンも受け付けず、**デモも進まない**（下の「回転の案内」）。
- 開始の要求を受け付けたら（`TitleDemoRunner.requestStart()` が `true`）、`Title` は `Demo` を止めて `Game` を始める。`Title` に何秒いても、`Game` は開始した瞬間から通常どおり進む（`Game` は `delta` で進み、`time.now` を使わない。`Title` の時計も `delta` を足して数える）。
- `Title` の `Enter` / `Space` のキー登録・ポインタの登録は、`Title` の `shutdown` で外す（これまでどおり）。`shutdown` で `Demo` も止める。

## 画面・Scene構成

### Scene と受け渡し

| Scene | キー | 役割 |
|---|---|---|
| `Title` | `Title` | 起動時の最初の Scene。画面の大きさを決め、暗幕・黒い幕・既存の文字とモードボタンを出し、背後で `Demo` を並行して動かす |
| `Demo` | `Demo` | 新設。`Game` を継承した背景用の Scene。本物のステージ 1 の盤面・自分・足場・弾・予告・演出を、ボットの入力で動かす。HUD（高さ・ライフ）・操作ヒント・入力・一時停止・回転の案内・Result への遷移は無い |
| `Game` / `Result` | 変わらない | 変わらない |

- `main.ts` の Scene の並びは `[Title, Game, Result, Demo]`（先頭の `Title` が自動で始まる）。
- `Title` は `create` の終わりに `scene.launch('Demo')` し、`scene.bringToTop()` で自分を前面に置く。`Demo` は `Title` が決めた論理サイズ（`applyScreenSize`）で始まる。
- モードボタンで `Title` が終わるとき（`scene.start('Game', …)`）、`Title` の `shutdown` が `Demo` を `scene.stop('Demo')` する。`Game` へ渡すのは `START` で `{ stage }`（通常は `TITLE_START_STAGE` = 1）、`∞` で `{ mode: 'endless' }`（[endless.md](endless.md)）。
- `Title` の背景（カメラ）は透けるようにし、背景の色は `Demo` 側（`BG_CSS`）が塗る。`Title` は `localStorage` などを書かない（自己ベストの読み込みはこれまでどおり `bestStore.load()` だけ）。

### Title のレイアウト

- `Title` の文字・モードボタン（`START`・`∞`）・自己ベストの位置・大きさ・文言は、[docs/spec.md](../spec.md) の「Title」と [endless.md](endless.md) のとおり（`titleLayout`）。説明 5 行も同じ 5 行のまま。
- 追加するのは背景用の 2 枚だけ（どちらも画面全体。`x = width / 2`、`y = height / 2`、大きさ `width × height`）:
  - 暗幕: 黒、不透明度 `TITLE_VEIL_ALPHA`。デモの上、文字とモードボタンの下。
  - 黒い幕（走りの作り直し）: 黒、不透明度 `1 − runner.opacity()`（`TitleDemoRunner.opacity()`。最初は 0）。暗幕の上、文字とモードボタンの下。
- 描画順（奥から）: `Demo`（ゲームの画面）→ 暗幕 → 黒い幕 → ゲーム名・`STEPUP`・ステージ名・説明 5 行・自己ベスト・`START`・`∞` → 「縦にしてください」の案内（深度 1000）。暗幕・黒い幕は文字より先に作る（同じ深度のまま後から作った文字が上に来る）。文字とモードボタンは走りの作り直しの間も隠さない。
- 手計算の例（論理の大きさは [docs/spec.md](../spec.md) の「画面の大きさ」と同じ。`Demo` は論理の画面全体に描き、暗幕と黒い幕もそれを覆う）:

  | 画面（幅 × 高さ） | 論理の大きさ | 縮小率 | デモの実寸 | 案内 |
  |---|---|---|---|---|
  | 375 × 550（iPhone SE の Safari 縦） | 360 × 528 | 1.042 | 375 × 550 | 無し |
  | 667 × 310（同 横） | 360 × 520 | 0.596 | 約 215 × 310（案内の下） | 有り（デモは止まる） |
  | 390 × 844（スマホ縦） | 360 × 779 | 1.083 | 390 × 844 | 無し |
  | 1280 × 720（PC） | 360 × 520 | 1.385 | 約 499 × 720（左右に黒帯） | 無し |
  | 1024 × 768（iPad 横） | 360 × 520 | 1.477 | 約 532 × 768 | 無し |

  文字の大きさ・位置は [docs/spec.md](../spec.md) の「Title」の表のまま（H = 528 で名前 y = 100、説明の最初の行 y = 218、最後の行 y = 314、モードボタンの中心 y = 398。H = 520 で中心 y = 390）。文字は暗幕の上に出るので、デモが通っても読める（実機で確認する）。

### Demo（背景のゲーム）

`Game`（[docs/spec.md](../spec.md)）のステージ 1 と同じ `Sim`・`stepSim`・描画・予告の形を使う。`Game` を継承し、差し替えるのは次の点だけ。

- 盤面は常にステージ 1（`FIRST_STAGE`）。`Sim` は `Title` が決めた論理の高さで作る。
- 入力はボットが決める（下の「ボット」）。`Game` のキー・ポインタ・一時停止のきっかけ・回転の案内のリスナーは登録しない。
- HUD（`137 / 200 m` の高さ表示、右上のライフ ♥）、操作ヒント（開始の足場の下の 2 行）、一時停止の幕と文字は描かない。以下は `Game` と同じ: 盤面（足場・自分・弾・予告・下端の帯・進行バー）・足場の見た目（生える・寿命で薄くなる・点滅）・土煙・予告の脈動。画面の外に出た弾・予告・足場は `Game` と同じく捨てる。
- 盤面の乱数（予告の x・斜め・向き・追尾）は `Math.random`（`Game` と同じ）。ボット自体は乱数を使わない。
- **走りの終わり**: `sim.outcome`（`hit`・`left-behind`・`clear`）が付いたフレームの次のフレームで、走りを最初から作り直す（同じ画面の高さで新しい `Sim`。走りの時計も 0 に戻す。土煙は消す）。失敗・クリアの演出（画面の揺れ・紙吹雪）と `Result` への遷移は無い。走りの終わりは `Title` の幕の作り直しとは別に、いつでも起きる。
- 回転の案内は `Demo` では描かない（`Title` の案内が前面に出る）。`Title` の案内が出ている間、`Demo` の `update` は何もしない（時間・走り・土煙が進まない）。

### 回転の案内

- `rotatePromptScale(適用中の表示の大きさ, 論理の大きさ)` が `null` でない間（[docs/spec.md](../spec.md) の「画面の大きさ」と同じ条件。667 × 310 など）、`Title` の `update` は時計（`TitleDemoRunner`）を進めず、黒い幕の不透明度も変えない。`Demo` の `update` も `fx`・走りの時計・`Sim` を進めない。
- 案内が消えたら、どちらも止まった続きから再開する（案内が出ていた時間の分は進まない）。表示の大きさが変わって論理の大きさが変わるときは、`Title` が Scene ごと作り直され（`exit.to('Title')`）、`Demo` も新しい `Title` が launch し直す（走りは最初から）。

### 走りの作り直し（TitleDemoRunner の対応）

| `DemoDirector` の要素 | このゲームでの内容 |
|---|---|
| 状態 `S` | 無い（`null`。`Demo` Scene が `Sim` を持つ） |
| ラウンド | 1 つの走り（`rounds` = 1） |
| `start()` | `null` を返す |
| `plan(state)` | 何もしない 1 つの手順（`[0]`） |
| `play(state, action)` | `{ moved: true, roundDone: true, detail: null }`（`waitMs` 後に `action` イベントが 1 回出てラウンドが終わる。イベントは無視する） |
| `advance` | 無い |
| `timing` | `stepMs` は使われない。`waitMs` = `DEMO_RUN_SECONDS × 1000 / 2`、`fadeMs` = `DEMO_FADE_SECONDS × 1000` |

- 時計は `Title` の `update` の `deltaMs` を `TitleDemoRunner.update` に渡して数える（`time.now` を使わない）。
- 時刻列（構築時の時刻を 0 とする。`waitMs` 20000、`fadeMs` 500）:

| t (ms) | 起きること |
|---|---|
| 0 | 走りの始まり（`Demo` は `Title` の `create` で launch 済み。幕は開いている） |
| 20000 | 手順の 1 手（何も起きない。イベントは無視する） |
| 40000 | `fade-out`。黒い幕が閉じ始める（不透明度 `curtain` は 0 から 1 へ） |
| 40250 | 幕は 0.5（`runner.opacity()` = 0.5） |
| 40500 | `fade-in`。幕が閉じきる同じ瞬間に `demoPhase` = `fading-in`、`Title` は `Demo` を `stop` → `launch` して作り直す |
| 40750 | 幕は 0.5 |
| 41000 | 幕が開ききる。`waiting` に戻る |
| 61000 | 次の手順の 1 手 |
| 81000 | 次の `fade-out` |

  黒い幕が閉じ始めるのは、最初が 40 秒、以降は 41 秒ごと（`DEMO_RUN_SECONDS` + 2 × `DEMO_FADE_SECONDS`）。`Title` が `Demo` を作り直しても、キー・ポインタのリスナーは増えない（`Demo` はどれも登録しない）。

## ボット

`Sim` と走りの時計 `elapsed`（秒。走りを作り直すと 0）から、そのフレームの入力 `{ dir, actions }` を決める純粋な関数（`decideDemoInput`。`Sim` を読むだけで書き換えない。乱数を使わない。同じ状態と同じ `elapsed` なら同じ入力）。

1. **ボタン（`actions`、0 か 1）**: 自分が地面（足場の上）にいれば 1（ジャンプ）。空中なら、次の 3 つがすべて成り立つとき 1（足元に足場を作る）、それ以外は 0: `vy >= 0`（上昇が終わっている）、`lock <= 0`（ジャンプ直後の `JUMP_LOCK` が明けた）、`足の y − viewTop >= 画面の高さ × DEMO_BUILD_Y_RATIO`（足が足場を作る線まで下りた）。線より上では頂点に達しても足場を作らず、落ちてくる。線まで下りる前に下の足場に乗れば、そこからまたジャンプする。足場を作ったフレームでその足場に着地し、次のフレームでまたジャンプする。ジャンプの高さは約 102 px なので、足は画面の中央付近（H = 528 で上から約 46% と 65% の間）を往復する。線はモードボタン（H = 528 で y = 370〜426）より上にあるので、足場を作る瞬間の足場と自分はボタンに隠れない（古い足場はスクロールで下がり、ボタンの裏を通る）。
2. **向き（`dir`、−1・0・+1）**: `[0, −1, +1]` の順に候補を比べ、いちばん得点が高いものを選ぶ（同点は先のもの）。
   - 候補の位置 `candX` = `clamp(自分の x + 向き × MOVE_SPEED × DEMO_MOVE_LOOKAHEAD, PLAYER_W / 2, SCREEN_WIDTH − PLAYER_W / 2)`。
   - **危険**: 予告 1 個ごとに、弾が今の高さの自分の中央を通る x を予測する（追尾の予告は自分を狙うので自分の x）。`xPred = w.x + w.vx × max(0, (自分の足の y − PLAYER_H / 2 − (viewTop − BULLET_R)) / w.vy)`。弾 1 個ごとに、足より下（`b.y > 自分の足の y + BULLET_R`）の弾は無視し、追尾の弾は自分の x、それ以外は `xPred = b.x + b.vx × max(0, (自分の足の y − PLAYER_H / 2 − b.y) / b.vy)`。それぞれ `|xPred − candX| < DEMO_DODGE_REACH` なら、`(DEMO_DODGE_REACH − 距離) × DEMO_DODGE_WEIGHT` を引く。
   - **巡回**: 目標点 `T` = `SCREEN_WIDTH / 2 + SCREEN_WIDTH × DEMO_ROAM_X_RATIO × sin(2π × elapsed / DEMO_ROAM_X_PERIOD)`（`elapsed = 0` で画面の中央）。`max(0, |candX − T| − DEMO_ROAM_DEADZONE) / SCREEN_WIDTH × DEMO_ROAM_WEIGHT` を引く。
   - **端**: `edge = min(candX − PLAYER_W / 2, SCREEN_WIDTH − PLAYER_W / 2 − candX)` が `DEMO_EDGE_MARGIN` 未満なら、`(DEMO_EDGE_MARGIN − edge) × DEMO_EDGE_WEIGHT` を引く。
3. ステージ 1 には壁・トゲ・敵・アイテムが無いので、ボットはそれらを見ない。

### 品質の閾値（テストで確かめる）

「中央〜下部の割合」は、1 フレームごとの `(足の y − viewTop) / 画面の高さ` が 0.45 以上 0.85 以下である割合。

- 固定のシード（mulberry32 の seed 1）で、H = 528 の 40 秒: 142.3 m に達し（閾値 120 m 以上）、足場づくりは 53 回（閾値 40 回以上）、x の横断幅は 322 px（閾値 `SCREEN_WIDTH` の 40% = 144 px 以上）、中央〜下部の割合は 90% 以上、走りの作り直しは 0 回。
- 60 個のシード（seed 1〜60）ずつ、H = 528 と H = 779 の 40 秒の走り: 失敗せずに続く走りが 90% 以上（実測: 57/60・60/60）。続いた走りはすべて、120 m 以上に達し（実測の最小 142.3 / 136.4 m）、足場づくりが 40 回以上（最小 53 / 52 回）、横断幅が `SCREEN_WIDTH` の 1/3 = 120 px 以上（最小 158 / 133 px）。中央〜下部の割合は、60 走の合計で 90% 以上（実測 96.6% / 97.5%）。どのフレームでも足は画面の上から 25% より上に行かない（この 2 つは、失敗した走りのフレームも含めて数える）。空振りの検査として、足場づくりの回数（`platforms` に新しく現れた `built` の数）が 0 でないことを数える。

## ルール

- デモは `Game` のルール・数値・難易度・保存に影響しない（`Demo` の `Sim` は別のインスタンスで、`Game` の `Sim` と共有しない）。`Demo` の到達した高さは保存・表示しない（`Result` へ進まず、`recordRun`・`BestStore` を呼ばない。ブラウザの保存も読まない・書かない）。
- `Title` は自己ベストの行を出すために `bestStore.load()` で読むだけ（これまでどおり）。
- `Demo` は `Game`・`Result`・`Title` の通常の経路を変えない。

## パラメータ表

| 名前 | 初期値 | 意味 |
|---|---|---|
| `DEMO_RUN_SECONDS` | 40 秒 | 1 つの走りの長さ（`TitleDemoRunner` の `waitMs` はこの半分の 20000 ms） |
| `DEMO_FADE_SECONDS` | 0.5 秒 | 走りの作り直しの、幕が閉じる・開く時間（それぞれ 500 ms） |
| `TITLE_VEIL_ALPHA` | 0.35 | デモの上の暗幕の不透明度 |
| `DEMO_BUILD_Y_RATIO` | 0.65 | 空中で足場を作るのは、足の位置の比（画面の高さに対する比。上端が 0）がこの値以上になってから |
| `DEMO_MOVE_LOOKAHEAD` | 0.25 秒 | 向きを比べる候補の位置（`MOVE_SPEED` で進んだ先）を取る時間 |
| `DEMO_DODGE_REACH` | 40 px | 予測した弾の x と候補の x がこれ未満なら危険とみなす（`PLAYER_W / 2 + BULLET_R` に余裕を足した値） |
| `DEMO_DODGE_WEIGHT` | 4 | 危険の近さ 1 px あたりの減点 |
| `DEMO_ROAM_X_RATIO` | 0.25 | 巡回の左右の振れ幅（画面の幅に対する比。中心は画面の中央） |
| `DEMO_ROAM_X_PERIOD` | 8 秒 | 巡回の左右の 1 往復の時間 |
| `DEMO_ROAM_DEADZONE` | 20 px | 巡回の目標点と候補の差がこれ以内なら動かない |
| `DEMO_ROAM_WEIGHT` | 40 | 巡回の目標点からの距離（画面の幅に対する比）の減点の重み |
| `DEMO_EDGE_MARGIN` | 24 px | 画面の端からこれより近い候補を避ける |
| `DEMO_EDGE_WEIGHT` | 1 | 端の近さ 1 px あたりの減点 |

ボットは既存の値（`SCREEN_WIDTH`、`PLAYER_W`、`PLAYER_H`、`MOVE_SPEED`、`BULLET_R`、`JUMP_LOCK`、`JUMP_SPEED`、`GRAVITY`、`PLATFORM_W` など）を `Game` と同じ意味で使う。待ち（20000 ms）は 1 手の演出より長い（演出は無い）。`DEMO_FADE_SECONDS` は 0 より大きく、`DEMO_RUN_SECONDS` は 2 × `DEMO_FADE_SECONDS` より長い。

## テスト観点

- ボットの入力（手計算）:
  - 地面で `actions = 1`。ジャンプ直後（`vy < 0`）は `actions = 0`。足が線（H = 528 で `viewTop + 343.2`）にあって `vy >= 0` かつ `lock <= 0` で `actions = 1`。`lock` が 0.1 の間は `vy >= 0` でも `actions = 0`、`lock = 0` で `1`（境界）。足が線より 1 px 上（342.2）なら `vy >= 0`・`lock = 0` でも `actions = 0`（境界）。空中で押すと足場が 1 枚でき、そのフレームで着地し、次のフレームでも `actions = 1`（ジャンプ）。
  - 巡回: 何も無いとき、`elapsed = 2`（`DEMO_ROAM_X_PERIOD` の 1/4）で目標点 x = 180 + 360 × 0.25 = 270、自分が x = 180 なら `dir = +1`。`elapsed = 6`（3/4）で目標点 90、`dir = −1`。自分が x = 270・`elapsed = 2` なら `dir = 0`（デッドゾーン）。x = 10（左端）・`elapsed = 2` なら `dir = +1`（端の減点）。x = 15 で x = 30 の予告があれば `dir = +1`。
  - 予告: 空中の自分 (180, 100)・viewTop 0・`vy = 200`・`t = 0.8` で、予告 x = 210（vx = 0）は `xPred = 210` で `dir = −1`、x = 150 なら `dir = +1`。斜め（x = 260、vx = −110）は `xPred ≈ 208.9` で `dir = −1`、x = 340 なら `xPred ≈ 288.9` で `dir = 0`。追尾の予告は `xPred = 自分の x` で `dir` は 0 でない（±1 のどちらか）。
  - 弾: 弾 (200, 40, vx 0, vy 200) は `xPred = 200` で `dir = −1`。足より下（y = 120）の弾は無視して `dir = 0`。追尾の弾（`homingLeft` あり）は `xPred = 自分の x` で `dir` は 0 でない。`xPred = 180 + DEMO_DODGE_REACH` ちょうどは危険でなく `dir = 0`、1 px 近づくと `dir = −1`（境界）。
  - 純粋: 同じ状態・同じ `elapsed` で 2 回呼ぶと結果が同じで、`Sim` は書き換わらない。
- 走りの進み（`advanceDemoRun`）: `createDemoRun(779)` はステージ 1・高さ 779・`viewTop` 0・高さ 0 m・足場は `ground` と `goal` だけ・`elapsed` 0。固定のシード（mulberry32 の seed 1、H = 528、40 秒、`dt = 1/60`）と、60 シードずつ H = 528 と 779 の走りが、「品質の閾値」の条件をすべて満たす。走りの終わり（`hit` / `left-behind` / `clear` のどれでも）の次の `advanceDemoRun` は新しい `Sim`（高さ 0、`outcome` null、足場は `ground` と `goal`、自分の x = 180、`elapsed` は `dt` から）に戻り、終わった `Sim` はそのまま残す。
- 走りの時刻列（`TitleDemoRunner`、`DEMO_RUN_GAME` / `DEMO_RUN_OPTIONS`）: `rounds` 1、`waitMs` 20000、`fadeMs` 500、`stepMs` 0。19999 ms で何も起きず、20000 で `action`（無視）、40000 で `fade-out`、40250 で不透明度 0.5、40500 で `fade-in`（不透明度 0）、40750 で 0.5、41000 で `waiting`（不透明度 1）、61000 で `action`、81000 で `fade-out`。最初は不透明度 1。
- START の門: `requestStart()` は最初の 1 回だけ `true`、以降 `false`、`leaving` が `true` になり、そのあと `update` は `null` を返して時計が止まる（`clock` が増えない）。`Title` の START は `this.exit.to('Game', { stage: TITLE_START_STAGE })` でステージ 1 の `Game` へ進み、`Title` は `Demo` を `scene.stop('Demo')` する（ソースで確認）。`∞` は `this.exit.to('Game', { mode: 'endless' })` で、同じく `Demo` を止める（[endless.md](endless.md)）。
- 自己ベスト・保存: デモの経路のファイル（`demoBot.ts`・`demoRun.ts`・`scenes/Demo.ts`・`scenes/Game.ts`・`scenes/Title.ts`）に `recordRun`・`.record(`・`localStorage`・`sessionStorage`・`indexedDB` が無い（ソースを読んで確認）。`Demo.ts` に `Result` へ進む `scene.start('Result'` / `exit.to(` と `bestStore` が無い。
- 回帰: `Game`・`Result` の既存の単体テストが変更なしで通る。`Title` の文言・説明 5 行・自己ベストの位置と文字の大きさは変わらない（[docs/spec.md](../spec.md) の「テスト観点」のまま）。モードボタンの `START`・`∞` の配置は [endless.md](endless.md) のとおり。

## 完了条件

- 起動すると `Title` が出て、背景でデモが動く（ボットが画面の中央〜下部でジャンプと足場づくりをしながら、弾と予告をよける。画面の上部で跳ね続けない。約 40 秒ごとに黒い幕が閉じて作り直される。スクリーンショットの連続で確認する）。
- 375 × 550・390 × 844・1280 × 720 の実ブラウザで、デモが動き、説明 5 行・モードボタン（`START`・`∞`）・「← ゲーム一覧」が読め、重ならず、画面の中に収まる（`scripts/qa/title-viewports.mjs` で写真と `__qa.demoVisible` を確認し、`scripts/qa/look.mjs` で全画面を見る）。
- 667 × 310（および 844 × 390）の回転の案内中は、デモが進まない（`__qa.guard` が `true` の間に `__qaDemo.state` の `meters`・`viewTop`・`player` と `__qa.clock` が変わらないことを 2 回読んで確認する）。
- START（ボタンのタップ / クリック、`Enter`、`Space`）で、通常の `Game`（ステージ 1）が START の瞬間から始まる（`scripts/qa/title-start.mjs` の 3 経路。`Title` に 12 秒いたあとも `Game` の `state.meters` が 0 から始まり、時間が削られない）。デモの再生中・幕の閉じ開きの間も START は働く。
- デモは自己ベストの保存を書き換えない（`localStorage` の `stepup.best` がデモの再生で変わらない。`Result` を経由したときだけ保存される。単体テストのソース検査と QA）。
- 変えないもの（それぞれ、既存の単体テストが書き換えなしで通ることと、ブラウザ QA で前回と同じ結果であることで確認する）: ルール・数値・難易度・ステージ・アイテム・一時停止・Game と Result の画面と操作、`Title` の文言・説明 5 行・自己ベストの配置と大きさ（記録があるときだけ出る）。モードボタンは `START`・`∞` の 2 つ（[endless.md](endless.md)）。
- `stepup/docs/spec/title-demo.md` と `README.md` に説明がある（README は Title のデモに 1 行触れる）。
- `npm run lint`・`npm run test:coverage`（4 指標とも 90% 以上）・`npm run build` が stepup で通る。dev 専用の `__qa` / `__qaDemo` が本番の bundle に残らない（`rg -c __qa stepup/dist/assets/*.js` が何も出さない）。
- (manual) 実機（スマホ）で、背景が文字の邪魔にならず、足場を作ってよける動きが見える（依頼者が確認する）。

## 技術要件

- `stepup/package.json` に `"title-demo": "workspace:*"` を宣言し、`pnpm install` でロックファイルを更新する。`shared/title-demo/README.md` の「使うゲーム」に stepup を足す。
- ボットと走り（`logic/demoBot.ts`・`logic/demoRun.ts`）は Phaser に依存しない純粋なロジックにして単体テストする。タイトルの時計は `TitleDemoRunner`（`title-demo`）を使う。
- `Demo` は `Game` を継承する。`Game` の `private` のうち `Demo` が使うものを `protected` にし、差し替える部分（ヒント、HUD、入力と一時停止の組、HUD の描画）を小さな hook に分ける。通常のプレイの経路・見た目は変えない。盤面と画面固定の描画（`worldView.ts`）は `Game` と `Demo` で共有する。
- dev 専用の `window.__qa`: `Title` は `{ scene: 'Title', size, guard, demoVisible, demoPhase, demoRounds, clock, curtain }`（`∞` ボタンの確認用に `endlessButton` を足す。[endless.md](endless.md)）、`Game` は `state.mode` を足すほかはこれまでどおり、`Result` は `mode` を足す、`Demo` は別のグローバル `__qaDemo` に `{ scene: 'Demo', state, ... }` を出す（`Game` の `__qa` は上書きしない）。どれも `if (import.meta.env.DEV) { … }` の中に直接書き、本番の bundle に残らないことを確かめる。

## 実装裁量

- 純粋ロジック・描画のファイル名と分け方（`logic/demoBot.ts`・`logic/demoRun.ts`・`scenes/worldView.ts`・`scenes/Demo.ts`）。
- 黒い幕の閉じ開きの細かい動き（直線。長さは `DEMO_FADE_SECONDS`）と、暗幕の色（黒）。
- デモの描画の細部（`Game` と同じ描画をそのまま使う。HUD・ヒントを出さないことだけが仕様）。
- `Game` に足す hook の名前と数、`private` を `protected` にする範囲（通常のプレイの挙動は変えない）。
- `Title` の `__qa`・`Demo` の `__qaDemo` の細かい項目（`__qaDemo.state` の中身が `Game` の `state` と同じ形であること以外）。
- 回転の案内が有効かを `Demo` が知る方法（`rotatePromptScale` と同じ条件を計算する）。
