# Title とデモ

## 概要

Title の背後で、立方体をゆっくり回し、モグラが出て叩かれる様子を流す簡略描画のデモ。本物の `Game` は動かさず、固定の手順（乱数・ボットなし）で 12 秒周期に繰り返す。遊ぶ前に「立方体が回ってモグラが出て、叩くゲームだ」ことが伝わるようにする。Title の文言・位置・ボタン・自己ベスト（今は 2 行。位置は [`../spec.md`](../spec.md) の「レイアウト方針」）・一覧へのリンク、Game・Result の挙動と数値は変えない。

## 操作仕様

- デモは操作を受け付けない（入力のリスナーを持たない。タップ・ドラッグ・キーでデモは変わらない）。
- Title の操作は従来どおり: START ボタン（そのボタンの上で押して離す）、Enter／Space で Game を始める。デモの再生中・透明化中も同じ。
- 開始の要求は最初の 1 回だけ有効（`TitleDemoRunner.requestStart()` が true を返した 1 回だけ Scene を移す）。受け付けたあとはデモの時計も止まり、Game がいつもの初期状態（ステージ 1、ノルマ 15、残り 45 秒、`progress` 0、Pop なし、初期姿勢）から始まる。Title に何秒いても同じ（Title の時計は `update` の `delta` で数え、`this.time.now` を使わない）。
- デモは保存を読み書きしない（`best-store`・`localStorage` などを使わない）。Title の自己ベスト表示は従来どおり（読むだけ）。

## 画面・Scene構成

Scene は増えない（Title / Game / Result）。デモは Title の中に描く。

### 配置

- 論理サイズは従来どおり（`docs/spec.md`「画面の大きさ」）。立方体の中心は画面の中心 O（`screenCenter`。Game と同じ）。
- デモは Title の「背後」に描く: 同じ Scene に、Game の立体と同じ描画（`ShapeView`、形状はステージ 1 の立方体、`cubeScalePx`、`cameraDistance`、穴・盛り土・影・Pop の立体表現）で描く。Title の文字・自己ベスト・START ボタン・「← ゲーム一覧」のリンク（HTML）の位置は [`../spec.md`](../spec.md) の「レイアウト方針」のとおりで、デモより手前に描く（デモを先に作り、文字・ボタンを後に作る）。
- デモ全体を暗くする: デモの層（立方体・Pop・叩いた輪）の不透明度は `DEMO_ALPHA`（0.4）。Title の文字・ボタンは不透明度 1 のまま（暗くしない）。背景色は従来のまま。
- 置けない画面はない（デモは背景。立体の広がりは半径およそ 235px 以内で、論理サイズの短い辺 540 の中央に収まる）。画面の大きさごとの論理サイズと O（手計算の例）:

  | 表示の大きさ | 論理サイズ | O |
  |---|---|---|
  | 375 × 550（iPhone SE 縦） | 540 × 792 | (270, 396) |
  | 390 × 844（スマホ縦） | 540 × 1169 | (270, 584.5) |
  | 667 × 310（iPhone SE 横） | 1162 × 540 | (581, 270) |
  | 1280 × 720（PC） | 960 × 540 | (480, 270) |

- 表示の大きさが変わったとき（Title の作り直し）は、従来どおり Title を新しい論理サイズで作り直す（フェードなし）。デモはその Scene の `create` で時計 0 の新しい走りから始まる（前の Scene の Graphics・時計は残らない。更新は 1 つだけなので二重に進まない）。

### 見た目

- 描くもの: 立方体の見える面・盛り土・穴、Pop（モグラ）とその影、叩いた輪。Game の「Pop の立体表現」「描く順」に従い、色・陰影・形は Game と同じ（`ShapeView` を使う）。
- 描かないもの: 方向矢印（デモは回して見せる）、HUD、浮かぶ文字、バナー、地面、背景の追加。
- 描く順（奥から）: 立方体・Pop → 叩いた輪 → Title の文字・ボタン（「← ゲーム一覧」は HTML で一番手前）。
- 暗さ: デモの層の不透明度 = `DEMO_ALPHA` × 走りの作り直しの不透明度（0〜1）。Title の文字・ボタン・背景は変わらない。
- 立方体の回転: R(t) = Rx(`DEMO_TILT_X`) · Ry(`DEMO_TURN_Y` + `DEMO_SPIN_RAD_PER_SEC` × t)（t は走りの始まりからの秒）。`DEMO_TILT_X` 0.55・`DEMO_TURN_Y` 0.7 は Game の初期姿勢と同じ。1 周期（12 秒）でちょうど 1 回転（2π rad）し、t = 0 と t = 12 の姿勢が一致する。
- モグラの出入り: 下の「デモの手順」の表の時刻に、各穴からモグラが `popInSec`（0.18 秒）で出て、`hitSec` に叩かれて即座に消える（輪が出る）。`hitSec` のない 1 体は `lifeSec`（2.2 秒）で `popOutSec`（0.18 秒）かけて引っ込む。Pop の高さ・大きさ・顔・影は Game と同じ式（age = t − `startSec`）。表の各モグラは、出ている間ずっと、その穴の面が見えている（表はその区間に面が見える穴を選んである）。
- 叩いた輪: モグラを叩いた瞬間（`hitSec`）から、Game の叩いた輪と同じ `hitRingSec`（0.25 秒）・開始半径 `hitRingStartRadiusPx`（20px）・終了半径 `hitRingEndRadiusPx`（60px）・線の太さ `hitRingStrokePx`（4px）・色 `#ffe066` で、広がりながら透明になる。半径と不透明度は経過時間に比例（進み 0 → 1 で半径 20 → 60、不透明度 1 → 0）。位置は叩いた時点の Pop の画面位置（`hitSec` の姿勢で、穴の中心を `popHeight` 上げた点を投影した位置）に固定で、そのあと立体が回っても動かない。

### デモの手順

| モグラ | 出る (s) | 叩く (s) | 穴（面） |
|---|---|---|---|
| 1 | 0.3 | 1.1 | 穴 40（+Z の中央） |
| 2 | 2.0 | 3.3 | 穴 13（−X の中央） |
| 3 | 3.8 | 5.1 | 穴 49（−Z の中央） |
| 4 | 5.6 | 6.9 | 穴 4（+X の中央） |
| 5 | 7.5 | —（9.7 に引っ込む） | 穴 3（+X の row 1・col 0） |
| 6 | 10.0 | 10.8 | 穴 40（+Z の中央） |
| 7 | 11.1 | 11.7 | 穴 43（+Z の row 2・col 1） |

- 穴の番号は `docs/spec.md`「Game の盤面（立方体）」のとおり。すべてモグラ（ネコ・時計・おとりは出ない）。
- 時刻は走りの始まり（Title の `create` からの `update` の delta の合計）からの経過秒。純関数 `demoAt(elapsedMs, origin)` は、`elapsedMs` を `DEMO_CYCLE_SEC`（12 秒）の剰余（負の時間は周回して正）にして、上の表の出ている Pop・叩いた輪と回転を返す。したがって 1 周期後は同じ手順が繰り返される。
- 手計算の例（t 秒）:
  - t = 0: 回転は Game の初期姿勢（`initialRotation()` = Rx(0.55) · Ry(0.7)）と同じ。Pop 0 体、輪 0 個。
  - t = 0.3: 穴 40 のモグラが age 0 で出る（高さ 0）。
  - t = 1.1: 穴 40 のモグラは消え、穴 40 の位置に叩いた輪が進み 0（半径 20px）。
  - t = 1.225: その輪は進み 0.5（半径 40px、不透明度 0.5）。t = 1.35 ちょうどでは描かない。
  - t = 9.7: 穴 3 のモグラが age 2.2 で消える（輪は出ない）。
  - t = 12: t = 0 と同じ回転・同じ手順（剰余 0）。

## 状態

`DemoDirector`（`shared/title-demo`）と `TitleDemoRunner` の対応:

| `DemoDirector` の項目 | このゲームでの内容 |
|---|---|
| 状態 S | 使わない（`0`。デモの絵は Scene が `runner.clock` と `demoAt` から決める） |
| `rounds` | 1 |
| `start()` | `0` |
| `plan(state)` | `[0]`（何もしない 1 手） |
| `play(state, action)` | `{ moved: true, roundDone: true, detail: undefined }` |
| `advance` | 無い |
| `timing` | `stepMs` = `DEMO_WAIT_MS`（1 手なので使われない）、`waitMs` = `DEMO_WAIT_MS`（6000）、`fadeMs` = `DEMO_FADE_MS`（300） |

- 時計: Title の `update` の `delta` を `runner.update(delta)` に渡す。`demoStart` は Title の `create` で 0、`fade-in` イベントで `runner.clock` にする。デモの経過 = `min(runner.clock − demoStart, DEMO_CYCLE_SEC × 1000)`。1 周期の終わり（12 秒）で静止し、次の走りの始まり（`fade-in`）で 0 に戻る。
- 走りの作り直し: `fade-out` でデモの層の不透明度が `DEMO_ALPHA`（0.4）→ 0（`DEMO_FADE_MS` 300 ms。150 ms で半分）、`fade-in` で新しい走り（時計 0）にして 0 → `DEMO_ALPHA`。不透明度は `DEMO_ALPHA × runner.opacity()`。
- 時刻列（`DEMO_WAIT_MS` 6000、`DEMO_FADE_MS` 300。Title を作った時刻を 0 とする）:

  | t (ms) | 起きること |
  |---|---|
  | 0 | 走りの始まり、`waiting` |
  | 6000 | 手順（1 手、`action` イベント） |
  | 12000 | `fade-out`（不透明度 1 → 0、デモは 12 秒で止まった姿勢） |
  | 12150 | `runner.opacity()` 0.5 |
  | 12300 | `fade-in`（不透明度 0、`demoStart` = 12300、新しい走り） |
  | 12600 | 不透明度 1、`waiting` へ |
  | 18600 | 次の手順（2 周期目の `action`） |
  | 24600 | 2 回目の `fade-out` |
  | 24900 | 2 回目の `fade-in` |

- 開始の門: `runner.requestStart()` は最初の 1 回だけ true。START ボタン・Enter・Space のどれでも `requestStart()` を通る。true のあとは `runner.update` が null を返し、時計が止まる。入力のリスナーは Title の既存のものだけ（デモは持たない）。Scene の終了で外れる。
- 開発用の読み取り（dev だけ。`if (import.meta.env.DEV)` の中に直接書く）: `window.__qa` = `{ scene: 'Title', demoVisible: true, demoPhase: runner.director.phase, demoRounds: runner.director.rounds, demoElapsed: runner.clock − demoStart（0〜12000） }`。本番の bundle に残さない（`rg -c __qa dist/assets/*.js` が何も出さない）。

## ルール

ゲーム本体のルール・数値・保存・Result は変えない。デモは乱数・保存・Game の状態を使わない。デモをどれだけ進めても `createRun()` の初期状態（ステージ 1、残り 45 秒、`progress` 0、Pop なし、`spawnTimer` 0.3）は変わらない。

## パラメータ表

| 名前 | 初期値 | 意味 |
|---|---|---|
| `DEMO_CYCLE_SEC` | 12 | デモ 1 周期の長さ（秒）。1 周期で 1 回転し、手順が繰り返す |
| `DEMO_FADE_MS` | 300 | 走りの作り直しの透明化の片道の長さ（ms） |
| `DEMO_WAIT_MS` | 6000 | `TitleDemoRunner` の待ち（`DEMO_CYCLE_SEC × 1000 / 2`）。`fade-out` は 2 回の待ちのあと（12000 ms） |
| `DEMO_TILT_X` | 0.55 | デモの立方体の x 軸まわりの傾き（rad。Game の `initialTiltX` と同じ） |
| `DEMO_TURN_Y` | 0.7 | デモの立方体の y 軸まわりの開始角（rad。Game の `initialTurnY` と同じ） |
| `DEMO_SPIN_RAD_PER_SEC` | 2π / 12 ≒ 0.5236 | デモの回転の速さ（rad/秒。1 周期で 2π） |
| `DEMO_ALPHA` | 0.4 | デモの層の不透明度（Title の文字・ボタンは 1） |
| デモの手順 | 「デモの手順」の表 | モグラの出る時刻・叩く時刻・穴 |

値同士の制約: `DEMO_WAIT_MS` = `DEMO_CYCLE_SEC × 1000 / 2`、`DEMO_FADE_MS` < `DEMO_WAIT_MS`、`DEMO_SPIN_RAD_PER_SEC` = 2π / `DEMO_CYCLE_SEC`。

## テスト観点

- 手順（純関数 `demoAt`）: 「デモの手順」の表の境界（出る 1 ms 前は出ない・その時刻で出る、`hitSec` で消える、`hitSec` の 1 ms 前は残る、輪は `hitSec` で進み 0、`hitSec + hitRingSec / 2` で進み 0.5、`hitSec + hitRingSec` ちょうどで消える、穴 3 は `start + lifeSec` で引っ込む）。モグラの age が経過時間と一致し、高さ・大きさが Game と同じ式（`popHeight`・`headRadius`）に従う。各モグラの出ている間、その穴の面が見える（`isFacing`）。輪の位置は `hitSec` の回転で穴の中心を `popHeight` 上げた点の投影。同じ引数で 2 回呼ぶと同じ結果で、引数を書き換えない。
- 回転と繰り返し: `demoAt(0)` の回転は `initialRotation()` と一致（誤差 1e-9）。`t` と `t + 12000`・`t + 24000`・`t + 36000` で同じ結果。負の時間は周回して正の時間と同じ（`demoAt(-1000)` = `demoAt(11000)`）。1 周期で回転が 2π 進む（`t = 6000` で半回転）。
- 時計（`TitleDemoRunner` と `TITLE_DEMO_GAME` / `TITLE_DEMO_OPTIONS`）: 上の時刻列のとおり（6000 action、12000 fade-out、12300 fade-in、18600 action、24600 fade-out）。`runner.opacity()` は 12000 で 1、12150 で 0.5、12300 で 0、12450 で 0.5、12600 で 1。最初の `requestStart()` だけ true、以後 false、`update` は null を返して時計が止まる（121000 ms まで進めたあとでも）。`requestStart()` のあとに `createRun()` で作る Game の初期状態は、デモをどれだけ進めても同じ（ステージ 1、残り 45 秒、`progress` 0、Pop なし、`spawnTimer` 0.3）。
- 保存しない: デモのロジック・表示・時計（`demo.ts`・`TitleDemoView.ts`・`TitleDemoRunner`）を動かしてもブラウザのストレージに触らない（`localStorage` / `sessionStorage` / `indexedDB` の読み書きが 0 回）。デモのソースに保存の呼び出しがない。
- 回帰: 既存の単体テストは期待値を変えずに通る（Game・Result・回転・叩き・出現・矢印・画面サイズ・ベスト記録）。Title の文言と位置（ゲーム名 56px・一言 24px・操作 3 行 22px・自己ベスト 26px の 2 行・ボタン 260 × 80、O からの相対位置は [`../spec.md`](../spec.md) の「レイアウト方針」）は変えない。Title の `__qa` は従来の `scene` に `demoVisible`・`demoPhase`・`demoRounds`・`demoElapsed` を足す。

## 完了条件

- `pnpm --filter moleroll run lint`・`test`・`test:coverage`（4 指標とも 90% 以上）・`build` が通る。単体ビルドと共有ビルドの両方で Title が起動してデモが動く。`rg -c __qa moleroll/dist/assets/*.js` が何も出さない。
- 実ブラウザ（375 × 550・667 × 310・390 × 844・1280 × 720）の Title で、デモの上でもゲーム名・一言説明・操作説明 3 行・自己ベスト・START が読め、画面から切れない。左上の「← ゲーム一覧」の領域は今のまま空いている。デモが動いている（`scripts/qa/title-viewports.mjs` のスクリーンショットで確認）。
- 実ブラウザ: 画面の大きさを変えて Title が作り直されても、デモが二重に進まない（`__qa.demoElapsed` の進みが 1 秒あたり約 1000 ms のままで、作り直した直後は 0 から）。デモの再生中に START（クリック）・Enter・Space で Game が始まり、ステージ 1・残り 45 秒・`progress` 0 の初期状態から始まる（`scripts/qa/title-start.mjs`）。
- デモは操作を受け付けず（デモの上のタップ・ドラッグ・キーで変わらない）、記録を書かない。Title を離れたあと、デモの入力リスナー・タイマーは残らない。
- 変えないもの（回帰条件）: Game・Result の挙動と数値、Title の文字・ボタン・自己ベスト・一覧へのリンクと START の操作、Title の位置と文字の大きさ。

## 実装裁量

- 純粋ロジックのファイル名・関数名（`demoAt` など）と、返す形。
- デモの Graphics を Title Scene に直接置くか、小さな部品（`TitleDemoView`）にまとめるか。
- 叩いた輪を 1 つの Graphics の `strokeCircle` で描くか、別の GameObjects にするか。
- 透明化のイージング（長さは `DEMO_FADE_MS`、不透明度は直線）。
- dev の `__qa` の追加の値。
- Title の `__qa` の `demoElapsed` の丸め方。
