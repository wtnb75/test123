# Title のデモ

`docs/spec.md` の拡張。Title に、英単語を打って消す・床でライフが減る・金の単語でライフが戻る様子を見せる、台本どおりのデモを流す。`Title` の名前・自己ベスト・START ボタンとゲームのルール・数値は変えない。

## 概要

Title の中央の領域で、英単語が上から降ってきて、キーが打たれて消える・床に着いてライフが 1 減る・金の単語を打ち切るとライフが 1 戻る、を順に見せて、また最初から繰り返す。画面には数字・記号・共通の英単語と絵だけを出し、日本語の説明文は出さない（AGENTS.md 4.7）。デモは `Game` のルール・得点・ライフ・自己ベスト・`localStorage` に影響しない。

## 操作仕様

- デモは操作を受け付けない（デモの領域をタップ・クリックしても何も起きない）。
- Title の操作（START のボタン、`Enter`）は、デモの再生中・透明化の間もこれまでどおり働く。START で `Game` を始める。
- `Game` の操作は変わらない。

## 画面・Scene構成

デモは `Title` Scene の中に描き、Scene は増やさない。領域の計算は Phaser に依存しない `src/game/logic/titleDemo.ts`、描画は `src/game/scenes/Title.ts`。

### 領域と配置

Title のレイアウト（`titleLayout`、幅 360）:

| 要素 | 縦の位置（H = 論理の高さ、240〜800） | 根拠 |
|---|---|---|
| ゲーム名 `TYPE RAIN` | 中心 y = 43 | `TITLE_NAME_MIN_Y`（ゲーム一覧のリンクの下） |
| デモの領域 | 上端 `demoTop` = 70、下端 `demoBottom` = H − 99 | 名前の下端（43 + 21）から 6、BEST の上端から 8 |
| 自己ベスト `BEST 1230` / `BEST ---` | 中心 y = H − 83 | START の上端（H − 70）から 5、文字の半分 8 |
| START ボタン | 中心 y = H − 44、180 × 52 | `BUTTON_FROM_BOTTOM` / `BUTTON_W` / `BUTTON_H` |

- 手計算の例:

| H | デモの領域（高さ） | BEST の中心 | START の中心 |
|---|---|---|---|
| 240（375 × 550 は 528） | 70〜141（71） | 157 | 196 |
| 321（キーボードが出た縦） | 70〜222（152） | 238 | 277 |
| 528（375 × 550） | 70〜429（359） | 445 | 484 |
| 779（390 × 844） | 70〜680（610） | 696 | 735 |

- デモの領域の中（幅 W は 360）:
  - **場**（左）: 左端 `MARGIN` = 8、右端 W − 8 − `DEMO_SIDE_W`(88) − 8 = 256、幅 248。床の線は y = `demoBottom` に幅 `fieldWidth`・高さ 2 px の赤（`COLOR.floor`）。単語の上端は `wordTop` = `demoTop` + 2（= 72）から始まり、`fallDistance` = `floorY` − `wordTop` − `WORD_H`（26）だけ落ちる（H = 240 で 43 px、H = 528 で 331 px、H = 779 で 582 px）。単語は場の中央に置く（左端 x = `fieldLeft` + (`fieldWidth` − 文字数 × `CHAR_W`) / 2。3 文字で 112.5、8 文字で 80）。
  - **側の列**（右）: 中心 x = W − `MARGIN` − `DEMO_SIDE_W` / 2 = 308。上に 3 つのハートの枠（中心 y = `demoTop` + 12 = 82、中心 x = 292・308・324、`DEMO_HEART_FONT` 16 の `♥`）、下にキーキャップ（中心 x = 308、中心 y = `demoBottom` − `DEMO_KEY_BOTTOM_PAD`(8) − `DEMO_KEY_H`/2 = `demoBottom` − 26、52 × 36、角丸 6、塗り `COLOR.button`、白の枠 2 px、文字 `DEMO_KEY_FONT` 22）。ハートの下端（90）とキーキャップの上端（H = 240 で 97）は重ならない。
- 単語の見た目は `Game` と同じ: 通常 `COLOR.word`、打ち始めたらロックオンした単語のように本文は白（`COLOR.locked`）で打った部分は黄（`COLOR.typed`）、金の単語は `COLOR.gold` の文字・背面に金の枠（`GOLD_FRAME_WIDTH`・`GOLD_FRAME_ALPHA`、`lockBandRect` と同じ位置・大きさ）で、打った部分は白（`COLOR.locked`）。文字の大きさは `FONT_WORD` 22。
- ハートが増えたときの `+1` は場の右端（`fieldRight` 256）とキーキャップの左端（`keyX` − `DEMO_KEY_W`/2 = 282）の間の中央（269）に出る。ハートの中心（`heartsY`）の下 8 px から 12 px 上がる。H = 240 でもハート・キーキャップ・ゲーム名に重ならない。
- 描画順: 背景 → デモの層（床の線・ハート・キーキャップ・単語と金の枠・演出）→ ゲーム名・自己ベスト・START ボタン → 回転の案内（スマホと回る矢印の絵。最前面）。デモの層は 1 つの Container で、走りの作り直しのときは、その層だけを `runner.opacity()` で透明にする。
- 縮小の表示（`Scale.FIT`）でもデモの領域は H に追従して伸縮する（リサイズでは走りを作り直さず配置だけを直し、落ちている単語は進み p を保つ）。デモを置けない画面は無い（常に描く）。

### 状態（`DemoDirector` との対応）

共有パッケージ `title-demo` の `DemoDirector` を `TitleDemoRunner`（時計・開始の門・透明度）経由で使う。

| `DemoDirector` の要素 | このゲームでの内容 |
|---|---|
| 状態 `S` | `TitleDemoState`（`beat`・`word`・`lives`・`score`・`combo`・`cleared`）。ワードは 1 つ（`{ text, gold, typed }`） |
| ラウンド | 1 語の見せ場（`DEMO_ROUNDS` = 3: 打って消す → 床でライフ減 → 金の単語で回復） |
| `start()` | `{ beat: 0, word: null, lives: LIVES(3), score: 0, combo: 0, cleared: 0 }` |
| `plan(state)` | `beat` に応じた台本の手順（下の「台本」）を返す。`beat` が 3 以上なら `[]` |
| `play(state, action)` | 台本の 1 手（`spawn` / `key` / `hold` / `land`）を進め、`detail` を返す。詳細は下の「台本」 |
| `advance` | 使わない |
| `timing` | `stepMs` = 450、`waitMs` = 600、`fadeMs` = 350 |

- 乱数は使わない（台本は固定）。
- 時計は `TitleDemoRunner` が `update` の delta の合計で数える（Title に入るたびに 0 から）。開始が受け付けられたら（`requestStart()` が `true`）、以後は時計も進行も止める。
- 透明化は `fade-out`（350 ms かけて 1 → 0）→ `start()` で新しい走り → `fade-in`（350 ms かけて 0 → 1）→ 待ち（600 ms）→ 次の `spawn`。`fade-out` で再生中の演出（消える単語・ポップアップ・増減するハート・床の光）を捨て、`fade-in` で状態から描き直す（ハート 3 つ・キーキャップ空）。
- 単語の落下は、`spawn` のイベントが来た時刻からの経過 `elapsed` で `p = clamp(elapsed / DEMO_FALL_MS, 0, 1)`（`DEMO_FALL_MS` = 4 × 450 = 1800 ms）。床の単語は `land` の手でちょうど p = 1 になる。

### 台本

| ビート | 手順（1 手 = `DEMO_STEP_MS` 450 ms） | 見せること |
|---|---|---|
| 0 `clear`（`cat`） | `spawn(cat, 非金)` → `key(c)` → `key(a)` → `key(t)`（最後で消えて `roundDone`） | キーが打たれて文字が黄になり、単語が黄色に広がって消え、`+30` が出る。得点 30・消した数 1・コンボ 1 |
| 1 `floor`（`dog`） | `spawn(dog, 非金)` → `hold` × 3 → `land`（`roundDone`） | 打たれないまま床に着き、単語が赤く点滅し、床が光り、ハートが 1 つ縮んで消える。ライフ 3 → 2・コンボ 0 |
| 2 `gold`（`key`） | `spawn(key, 金)` → `key(k)` → `key(e)` → `key(y)`（最後で消えて `roundDone`） | 金の枠の単語にキーが打たれ、消えるとハートが 1 つ増え（0.2 → 1 倍に 200 ms）、ハートの列の左（場の右端とキーキャップの間）に `+1` が上がる。ライフ 2 → 3・得点 60 |

- `play` の `detail`（Scene が演出に使う）:
  - `spawn`: その時点のワード（`text`・`gold`・`typed: 0`）。
  - `key`: 打った文字 `ch` と、1 文字進んだワード。最後の文字なら `clear`（`word`・`ch`・`points`・`heal`・`livesBefore`・`livesAfter`・`score`）。
  - `hold`: 現在のワード（無ければ null）。何も変えない。
  - `land`: 落ちたワードと、ライフの前後（`livesBefore`・`livesAfter`）・`score`。
- 得点は `Game` と同じ式（`scoreFor(文字数, そのときのコンボ)`。どちらも 3 文字・コンボ 0 で 30）。金の単語は `GOLD_HEAL`（1、上限 `LIVES`）だけライフを戻し、得点は通常の単語と同じ。床に着いた単語は通常どおりライフを 1 減らし、コンボを 0 に戻す（デモでは盤面の一掃は描かない。単語は 1 つだけ）。
- キーキャップ: `spawn` で打つ単語の 1 文字目を出す（床の単語 `dog` は打たないので空のまま）。`key` のたびに押した文字を出して押された見た目（`COLOR.buttonPressed`、`GUIDE_KEY_PRESS` 2 px 下がる）にし、220 ms 後に次の文字（消えた後は空）に戻す。
- 演出の長さ: 消える広がり `CLEAR_POP_MS`・`CLEAR_POP_SCALE`、得点のポップアップ `SCORE_POP_MS`（`DEMO_POP_RISE` 24 px 上がる）、床に着いた単語の点滅 `LAND_FLASH_MS`、床の線の光 `FLOOR_GLOW_MS`、失ったハートの縮み `HEART_LOSE_MS`、増えたハート `DEMO_HEART_GAIN_MS`（200 ms）、`+1` のポップアップ 600 ms。すべて `waitMs`（600 ms）より前か、次の手と重なってもよい（消える広がり・ポップアップは `waitMs` の 600 ms の間に終わる）。
- 時刻の例（時刻 0 = Title の開始、最初の待ち 600 ms）:

| t (ms) | 起きること |
|---|---|
| 0 | 待ち（何も出ない。床の線・ハート 3 つ・空のキーキャップ） |
| 600 | `cat` が出る（場の上端、p = 0） |
| 1050 / 1500 / 1950 | `c` / `a` / `t` が打たれ、1950 で `cat` が消える（p = 0.75、`+30`） |
| 2550 | `dog` が出る |
| 3000 / 3450 / 3900 | `hold`（落ちるだけ） |
| 4350 | `dog` が床に着く（p = 1、ライフ 2、`+` 無し） |
| 4950 | 金の `key` が出る |
| 5400 / 5850 / 6300 | `k` / `e` / `y` が打たれ、6300 で消える（ライフ 3、`+30`、`+1`） |
| 6900 | `fade-out`（走りの終わり） |
| 7250 | `fade-in`（新しい走り、ライフ 3・得点 0・ビート 0） |
| 7600 | 待ちの終わり（新しい走りの `cat` は 8200 に出る） |

### アイコン

- 床の下の帯のキーボードのアイコン（フォーカスが外れている間）、回転の案内（スマホと回る矢印）、一時停止の再生アイコンは `docs/spec.md` と [`pause.md`](pause.md)。

## ルール

- デモは `Game` の状態・得点・ライフ・自己ベストに影響しない。デモの状態は保存しない（`localStorage` を使わない）。
- デモの最後の状態（ライフ 3・得点 60・消した数 2・コンボ 2・ビート 3）は、走りを作り直すと初期状態に戻る。
- `Title` の見た目・操作のうち、デモ以外（名前・自己ベスト・START・ゲーム一覧へのリンク）は変えない。

## パラメータ表

| 名前 | 初期値 | 意味 |
|---|---|---|
| `DEMO_ROUNDS` | 3 | 1 走りの見せ場（単語）の数 |
| `DEMO_CLEAR_WORD` / `DEMO_FLOOR_WORD` / `DEMO_GOLD_WORD` | `cat` / `dog` / `key` | 台本の単語（すべて `WORDS` にある 3 文字の語） |
| `DEMO_STEP_MS` | 450 | 1 手の間隔（ms） |
| `DEMO_WAIT_MS` | 600 | 最初・各ビートの後・作り直しの後の待ち（ms） |
| `DEMO_FADE_MS` | 350 | 透明化（片道）の長さ（ms） |
| `DEMO_FALL_STEPS` | 4 | `spawn` から `land` までの手数（`DEMO_FALL_MS` = 4 × 450 = 1800 ms） |
| `DEMO_SIDE_W` | 88 | デモの側の列（ハート・キーキャップ）の幅 |
| `DEMO_HEART_FONT` / `DEMO_HEART_STEP` / `DEMO_HEART_Y_OFFSET` | 16 / 16 / 12 | ハートの文字の大きさ / 中心の間隔 / デモ上端からの y のずれ |
| `DEMO_KEY_W` / `DEMO_KEY_H` / `DEMO_KEY_FONT` / `DEMO_KEY_BOTTOM_PAD` | 52 / 36 / 22 / 8 | キーキャップの大きさ・文字の大きさ・デモ下端からの余白 |
| `DEMO_FIELD_TOP_PAD` | 2 | 単語の出る位置（`demoTop` + 2） |
| `DEMO_POP_RISE` | 24 | 得点ポップアップの上がる距離 |
| `DEMO_HEART_GAIN_MS` | 200 | 増えたハートが 0.2 → 1 倍になる長さ（ms） |
| 押したキーの見た目 | 220 ms | 押した文字を `COLOR.buttonPressed` で下げて見せる長さ（`GUIDE_KEY_PRESS` 2 px） |
| `+1` のポップアップ | 600 ms・12 px 上 | 金の単語で増えたハートの列の左（場の右端とキーキャップの間の中央 x = 269）に出る `+1` |

## テスト観点

- `demoLayout`（手計算）: W 360・H 240 で demoTop 70・demoBottom/floorY 141・wordTop 72・fallDistance 43・fieldLeft 8・fieldRight 256・fieldCenterX 132・sideX 308・heartsY 82・heartX [292, 308, 324]・key (308, 115) 52 × 36。H 240・321・528・779・800 で領域が名前と BEST の間に収まり、fallDistance > 0、キーキャップとハートが重ならず画面の内側、場の幅が 8 文字の単語に足りる。
- `demoWordX` / `demoWordY` / `demoFallProgress`: 3 文字の x 112.5・8 文字 80、p = 0 で 72・p = 1 で床（下端 141）、p = 0.75 で 104.25、`DEMO_FALL_MS` で 1・その外は 0 / 1 に丸める。
- 台本（`DemoDirector` を 50 ms ごとに進める）: 最初の `spawn` は 600 ms。`cat` は `c`・`a`・`t` の順に打たれて 1950 ms に消え、得点 30・ライフ変化なし。`dog` は 2550 ms に出て 4350 ms（出てから 1800 ms）に着き、ライフ 3 → 2・コンボ 0。金の `key` は 4950 ms に出て 6300 ms に消え、ライフ 2 → 3・得点 60・`heal` 1。13 手の後 `fade-out`（6900 ms）→ `fade-in`（7250 ms）で状態が初期化され、次の `cat` の `spawn` が 8200 ms に来る。
- 縁の動き: ビートが 3 以上の `plan` は `[]`。ワードが無いときの `key` と `land` は `moved: false`、`hold` は `moved: true`、間違った文字の `key` は `moved: false` でビートが進まない。

## 完了条件

- Title で、デモが `cat` を打って消す → `dog` が床に着きハートが 1 つ減る → 金の `key` を打ってハートが戻る、を繰り返し見せる（単体テスト、QA のスクリーンショット）。
- 走りの作り直し（`fade-out` / `fade-in`）で、落ちている単語・演出・ポップアップが残らず、状態が初期化される（単体テスト、QA）。
- 375 × 550・667 × 310・390 × 844・1280 × 720 で、デモの単語・ハート・キーキャップ・床の線が領域に収まり、名前・BEST・START と重ならない（QA のスクリーンショット）。
- デモの再生中・透明化中も START（タップ・Enter）でゲームを始められる（QA。`scripts/qa/typerain-wordless.mjs` と `title-start.mjs`）。
- `window.__qa`（dev のみ）に `scene: 'Title'`・`demoVisible`・`demoPhase`・`demoRounds`・`demoBeat`・`demoWord`・`demoGold`・`demoTyped`・`demoLives`・`demoScore` を出す（`shared/title-demo/README.md` の形）。
- `npm run lint`・`npm run test:coverage`（90% 以上）・`npm run build` が通る。

## 実装裁量

- デモの単語・ハート・キーキャップの細かい見た目（角丸・線の太さ・ポップアップの色や動きのイージング）。
- 押したキーの見た目を戻すまでの時間（`DEMO_STEP_MS` より短い範囲）。
- 演出の開始・終了の正確なフレーム（`waitMs` の間に収まる範囲）。
- 台本の単語の選び方（`WORDS` にある 3 文字の語であれば変えてよい。ただし、打って消す・床でライフが減る・金の単語で戻る、の 3 つは必ず見せる）。
- モジュールの分け方（`logic/titleDemo.ts` と `scenes/Title.ts` の境目）。