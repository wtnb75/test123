# Title とデモ

`docs/spec.md` の拡張。`Title` の背後で、ボットが操作する本物のゲーム（`Demo` Scene）を流す。見た目だけの変更で、ルール・得点・数値・保存・操作は変えない。

## 概要

`Title`（ゲーム名・自己ベスト・START）の背後で、本物の `Game` と同じ台・玉・ブロック・バンパー・弾き・演出を、ボットの入力で動かす `Demo` Scene を流す。レーンで溜めて発射し、フリッパーで打ち上げ、ブロックを崩す様子（面 1 を崩して次の面へ進むこともある）を開始前に見せる。周（走りの作り直し）ごとに、ボットの溜めの量と打つ高さが変わり、打つたびに押すタイミングと押している長さも変わる。操作の説明の文は置かず、ボットの操作（左右のフリッパー、溜めて離す発射）を指の絵で見せる（下の「デモの指」）。

## 操作仕様

- START（ボタンのタップ・クリック）、`Enter`、`Space`: `Game` を始める（従来どおり。最初の 1 回だけ有効）。デモの再生中・幕の閉じ開きの間も働く。`Title` の回転の案内（端末を回す絵）が出ている間は受け付けない（従来どおり）。
- デモは操作を受け付けない（`Demo` はキー・ポインタ・一時停止のきっかけのリスナーを持たない。画面のほかの場所のタップ・クリック・キー入力は何も起こさない）。
- `Game`・`Result` の操作は変わらない。

## 画面・Scene構成

### Scene と受け渡し

| Scene | キー | 役割 |
|---|---|---|
| `Title` | `Title` | 変更あり。`Demo` を背後で起動し、前に暗幕・黒い幕・名前・自己ベスト・START を出す |
| `Demo` | `Demo` | 新設。`Game` を継承した背景用の Scene。本物の `Game` と同じ台・玉・ブロック・演出を、ボットの入力で動かす。操作を伝える指の絵を出す。HUD・最初の操作の誘導・入力・一時停止・回転の案内・フェードイン・`Result` への遷移は無い |
| `Game` / `Result` | 変わらない | 変わらない（Result のボタンの文字だけ RETRY / TITLE） |

- 起動順: `Title`（最初の Scene）→ START で `Game` → `Result` → RETRY で `Game`、TITLE で `Title`（従来どおり）。`Title` に戻ったときも、`Demo` は新しく始まる。
- `Title` は `create` で `Demo` を `scene.launch('Demo', { run })` し、自分を前面に出す（`scene.bringToTop`）。`Demo` には周の番号 `run`（0, 1, 2, …。最初の走りは 0、作り直すたびに 1 増える）を渡す。`Demo` はその番号でボットの溜めの量と打つ高さを決める（下の「ボット」）。
- START: `Demo` を停止し（`scene.stop('Demo')`）、`Title` を終えて `Game` を始める（`scene.start('Game')`）。`Game` は従来どおり面 1・スコア 0・残機 `LIVES` から始まり、`Title` に何秒いても変わらない。`Title` の `shutdown` でも `Demo` を止める。
- `Title` は `localStorage` を読むだけ（自己ベストの表示。`bestStore.load()`）。書かない。

### Title のレイアウト

論理サイズは `W` × `H`（360 × 640）で固定（`docs/spec.md`「画面の大きさ」）。座標は論理座標で、x はすべて中央（`W` / 2 = 180）。`y` は文字の中心。

| 要素 | 位置・大きさ | 見た目 | 深さ |
|---|---|---|---|
| `Demo`（背後のゲーム） | 画面全体 | 本物の `Game` と同じ | 奥 |
| 暗幕 | 画面全体（`W` × `H`） | 黒、不透明度 `TITLE_VEIL_ALPHA` | 0 |
| 黒い幕（走りの作り直し） | 画面全体（`W` × `H`） | 黒、不透明度 `1 − runner.opacity()` | 1 |
| ゲーム名「フリップブレイク」 | 中心 y = 140 | `TITLE_FONT_SIZE` px、白、黒の縁取り | 2 |
| 自己ベスト（`BEST 1200 STAGE 3` / `BEST ---`） | 中心 y = 210 | `BEST_FONT_SIZE` px、`#ffe680`、黒の縁取り | 2 |
| START ボタン | 中心 y = 470、`BUTTON_W` × `BUTTON_H` | 従来どおり（塗り `#2f6fd6`・白の枠・ラベル `RESULT_FONT_SIZE`）。脈打ちも従来どおり | 2 |
| デモの指（左右のフリッパー、発射。下の「デモの指」） | `Demo` の中（`DEMO_FINGER_LEFT` / `DEMO_FINGER_RIGHT` / レーンの玉の中心） | 白い指の絵（`DEMO_FINGER_R`）。発射を離したときは玉の位置に白い輪 | `Demo` の中（`DEPTH.pop`） |

- 描画順（奥から）: `Demo`（台・玉・演出・デモの指）→ 暗幕 → 黒い幕 → 名前・自己ベスト・START →（回転の案内）。START と文字は走りの作り直しの間も隠さない。
- 縁取りは黒・太さ 4 px（実装裁量。暗幕越しの台の上でも読めるようにするため）。文字・START は従来の位置のまま。操作の説明の文は置かない（デモの指と、ゲーム中の誘導で伝える）。
- フェードイン: `Title` の開始時の黒からのフェードイン（`SCENE_FADE_DURATION`）は従来どおり。`Title` のカメラで掛かるので、背後の `Demo` も同じく黒から現れる。フェード中も入力を受け付ける。
- 置けない画面は無い（どの画面でも同じ論理座標で描き、`Scale.FIT` で縮小する）。`Demo` は常に描く（`__qa.demoVisible` は常に `true`）。`667 × 310` のような横長で小さい画面では回転の案内（端末を回す絵）が全面に載るが、その下で `Demo` は流れている。
- 手計算の例（論理座標はどの画面でも同じ。実寸 = 論理 × 縮小率）:

  | 画面（幅 × 高さ） | 縮小率（`min(幅 / W, 高さ / H)`） | 黒帯（合計） | 名前 | ベスト | START | 案内 |
  |---|---|---|---|---|---|---|
  | 375 × 550（iPhone SE の Safari 縦） | 0.859 | 左右 18% | 120 | 180 | 404 | なし |
  | 667 × 310（同 横） | 0.484 | 左右 74% | 68 | 102 | 228 | 回転の案内（端末を回す絵） |
  | 390 × 844 | 1.083 | 上下 18% | 152 | 228 | 509 | なし |
  | 1280 × 720 | 1.125 | 左右 68% | 158 | 236 | 529 | なし |

  どの大きさでも、全ての要素が画面の中に収まり、重ならない。縮小率が 0.7 以上の画面では、主な文字・START の高さは AGENTS.md 4.6 の実寸（主 14 px・タップ 44 px）を満たす（SE の縦: 名前 34 px・ベスト 19 px・START の文字 21 px・START の高さ 48 px）。SE の横など縮小率 0.7 未満の画面では回転の案内が出る（`docs/spec.md`「画面の大きさ」）。

### デモの指

ボットの操作を、文の代わりに指の絵で見せる（AGENTS.md 4.7）。`Demo` の中に、`shared/gesture-guide` の白い手の絵（大きさ `DEMO_FINGER_R`、暗い影と縁取り付き）を 3 本と、離したときの広がる輪（白、太さ 2）を置く。描画は `Demo` の Scene、出すかどうかと時間は Phaser に依存しない `logic/demoGuide.ts` で決める。

- **左右のフリッパーの指**: ボットがその側のフリッパーを押している間（入力の `left` / `right` が真）、その側のフリッパーの下に指を出す。先の位置は左が `DEMO_FINGER_LEFT` (100, 588)、右が `DEMO_FINGER_RIGHT` (220, 588) で、指は下向き（手は画面の下へ伸びる。先から下へ約 33 px、下端 621 まで）。
- **発射の指**: 玉がレーンにあって（`ready`）`playing` の間、ボットが溜めている間（入力の `charge` が真）は、レーンの玉の中心 (`LANE_BALL_X`, `LANE_FLOOR_Y` − `BALL_R`) に指を出す。指は右向き（先が玉に触れ、手は台の側へ左へ約 33 px 伸びる）。
- **離したときの輪**: 溜めていた指を離した次のステップから `DEMO_RELEASE_PULSE` 秒、玉の位置に白い輪を出す。半径は `DEMO_RELEASE_RING_MIN_R` → `DEMO_RELEASE_RING_MAX_R` へ広がり、不透明度は 1 → 0 になる（`demoGuideFrame` の `releaseRadius` / `releaseAlpha`）。輪が終わるまでの間に、ボットが溜めていないときは出さない。
- 状態は `stepDemoGuide(state, view, dt)` が進める（`state = { holding, releaseT }`、`view = { left, right, ready, charge, phase }`）。`holding` は `phase === 'playing' && ready && charge`。`holding` が真から偽になったステップで `releaseT = 0` にし、以後 `dt` を足して `DEMO_RELEASE_PULSE` で -1 に戻す。フリッパーの指は入力の `left` / `right` をそのまま映す。
- 指と輪は演出だけで、ボット・`GameSession`・スコア・自己ベスト・走りの作り直しには触れない（`Demo` の `update` は `Game` の `update` のあとに指を描くだけ）。

### Demo（背景のゲーム）

`Game`（`docs/spec.md`）と同じ `GameSession`・同じ描画・同じ演出を使い、次の点だけが違う。

- 入力はボットが決める（下の「ボット」）。キー・ポインタ・一時停止のきっかけのリスナーを持たない。
- HUD（`SCORE`・`BALL`・`STAGE` の文字）と最初の操作の誘導（玉のまわりの輪と指）を描かない。代わりに上の「デモの指」を出す。溜めの棒と目安の線、中央の文字（`STAGE n CLEAR` / `ALL CLEAR`）、得点の文字（「+100」など）、白い四角・赤い重ね・画面の揺れ・脈打ち・玉の軌跡は `Game` と同じく出す。
- 一時停止しない（画面が隠れても、フォーカスが外れても止めない。PAUSED の暗幕も出さない）。
- 開始時にフェードインしない（`Title` 側でフェードインする）。
- 回転の案内を出さない（`Title` の案内が前にある）。
- `Game` と同じ規則（面・ブロック・バンパー・弾き・スペシャルブロック・硬いブロック・連鎖・玉を落としたときの救済・詰まりの救済・面クリアで次の面・残機 0 で `ending`）で進む。面 1 から始まり、面をクリアすると `CLEAR_PAUSE` 後に次の面へ進む。`ending` が終わっても `Result` へは進まず、最後の画面のまま止まる（次の作り直しまで）。
- `Demo` のスコア・面・残機は、`Game` と共有しない（別の `GameSession`）。自己ベストの保存（`Result` の `init` で行う）には触れないので、デモは自己ベストを書き換えない。`Demo` の盤面の値は dev 専用の `window.__qaDemo`（読み取り専用）で読める。`Game` の `__qa` は `Demo` からは公開しない。

### 走りの作り直し（TitleDemoRunner の対応）

| `DemoDirector` の要素 | このゲームでの内容 |
|---|---|
| 状態 `S` | 無い（`null`） |
| ラウンド | 1 つの走り（`rounds` = 1） |
| `start()` | `null` を返す（作り直しでも同じ） |
| `plan(state)` | 何もしない 1 つの手順（`[0]`） |
| `play(state, action)` | `{ moved: true, roundDone: true, detail: null }`（`waitMs` 後に `action` が 1 回出てラウンドが終わる。イベントは無視する） |
| `advance` | 無い |
| `timing` | `stepMs` は使われない。`waitMs` = `DEMO_RUN_SECONDS` × 1000 / 2、`fadeMs` = `DEMO_FADE_SECONDS` × 1000 |

- 時計は `Title` の `update` の `delta` を累積して数える（`time.now` を使わない）。時刻列（構築時を 0 とする）: 20000 で `action`（無視）、40000 で `fade-out`（黒い幕が閉じ始める。不透明度は 1 → 0。40250 で 0.5）、40500 で `fade-in`（このとき `Demo` を `scene.stop('Demo')` → `scene.launch('Demo', { run })` で作り直す。`run` は 1 増える）、41000 で `waiting`、61000 で `action`、81000 で `fade-out`。幕が閉じ始めるのは、最初が 40 秒、以降は 41 秒ごと（`DEMO_RUN_SECONDS` + 2 × `DEMO_FADE_SECONDS`）。
- `Demo` の作り直しで、キー・ポインタのリスナーとタイマーは増えない（`Demo` はどれも登録しない）。

### ボット

`GameSession` の状態と、ボット自身の状態から 1 フレームの入力を決める。乱数を使わず、同じ状態と同じ経過時間なら同じ入力になる。出力は `{ left, right, charge }`（`FrameInput`）。人が遊んでいるように見せるため、打つたびに押すのが早かったり遅かったりし、押したフリッパーはしばらく上げたままにする。

**入力（見える情報）**: フェーズ（`phase`）、玉がレーンにあって発射できるか（`ready`）、溜めの量（`charge`）、台にある玉の位置（`x`, `y`。先頭の玉 `world.ball` と追加の玉 `world.extras`）、1 刻みの経過秒 `dt`（下の「固定刻み」）。

**固定刻み**: `Demo` は画面のフレームレートに関係なく、1/60 秒の刻みでボットと `GameSession` を進める（`takeDemoStep`）。フレームの経過秒を貯め、貯まりが 0.75 刻み以上なら 1 刻みだけ進めて 1 刻み分を引く（残りは 1 刻みを上限に切る）。満たないフレームは何も進めない。1 フレームに進めるのは最大 1 刻みなので、60 fps 未満の画面ではデモがゆっくりになる。

**ボット自身の状態**: 打った数 `strikes`（`Demo` の開始時は周の番号 `run` を `DEMO_VARIANTS` の数で割った余り）と、左右のフリッパーそれぞれの段階（待機・押す前の遅れ・押している・休み）と残り秒。`Demo` の開始（作り直し）で新しくする。

1. `phase` が `playing` でないときと、`ready` のときは、左右とも待機に戻し（`strikes` はそのまま）、フリッパーは押さない。
2. `phase` が `playing` で `ready` のとき: `charge` がその周の目標 `charge` 未満なら `charge: true`（溜める）、目標以上なら `false`（離す → そのフレームで `GameSession` が発射する）。`phase` が `playing` でなければ `charge` も `false`。
3. それ以外（玉が台にある・レーンを上がっている・バウンドしている）は、左、右の順に、フリッパーごとに次を行う。まずそのフリッパーの残り秒から `dt` を引き、そのあと段階を進める。
   - **待機**: レーンにない玉（`x` ≤ `LANE_X`）のうち最も低い玉（`y` が最大のもの。同じ高さなら先頭の玉）がその側にあり（`x` < `W` / 2 は左、それ以外は右）、その `y` が「その周の `strikeHeight` + 今回の打ち方の `dy`」以上なら、打ち方 `DEMO_STRIKES[strikes mod 長さ]` を選んで `strikes` を 1 増やし、「押す前の遅れ」（残り秒 = `delay`）に移る。判定に使う `dy` は、選ぶ打ち方（`strikes` を増やす前の番号）のもの。
   - **押す前の遅れ**: 残り秒が 0 以下なら「押している」（残り秒 = その打ち方の `hold`）に移る。`delay` が 0 なら、待機から移ったそのフレームで押し始める。
   - **押している**: フリッパーを押す。玉がどこへ行っても `hold` のあいだは上げたままにする。残り秒が 0 以下になったフレームで離し、「休み」（残り秒 = `DEMO_REFLIP_SECONDS`）に移る（玉がまだ低くても離す）。
   - **休み**: 残り秒が 0 以下なら待機に戻る。このフレームでは打たない。

**周ごとの狙い**: `demoRunParams(run)` は `DEMO_VARIANTS` の `run mod 4` 番目を返す（負の `run` は折り返す）。溜めの量と打つ高さの両方が、周るたびに変わる。打ち方の並びは、`strikes` の初期値が `run mod 4` なので、周ごとに始まる位置が変わり、4 周で元に戻る。

**品質（走りの性質）**: `DEMO_RUN_SECONDS`（40 秒）・60 fps の走りを、4 通りの周（`run` = 0, 1, 2, 3）でそれぞれ進めると、どの周も、発射が 1 回以上、左右両方のフリッパーを操作、面 1 のブロックが 0 になる（面 1 クリア）、玉を落とさない（残機 3 のまま）。テストでは、`GameSession` を同じ規則で進めて確かめる。

## ルール

デモは `Game` のルール・得点・数値・保存に影響しない（`Demo` は `Game` の別のインスタンスで、状態を共有しない）。デモは `Result` へ進まないので、自己ベストを保存しない（`Result` の `init` が保存の唯一の場所）。`Demo` のコード（`DemoGame.ts`・`Game.ts`・`Title.ts`・`demoBot.ts`・`demoRun.ts`）に、自己ベストの記録やブラウザの保存の呼び出しは無い。

## パラメータ表

| 名前 | 初期値 | 意味 |
|---|---|---|
| `DEMO_RUN_SECONDS` | 40 s | 1 つの走りの長さ（`TitleDemoRunner` の `waitMs` はこの半分） |
| `DEMO_FADE_SECONDS` | 0.5 s | 走りの作り直しの、幕が閉じる・開く時間（それぞれ） |
| `DEMO_STRIKES` | 5 通り（`dy` px / `delay` s / `hold` s）: 3 / 0.08 / 0.43、−14 / 0.05 / 0.49、−13 / 0.04 / 0.39、6 / 0 / 0.42、−14 / 0.03 / 0.46 | 打つたびに順に使う打ち方。`dy` は打つ高さのずれ（負は早め）、`delay` は押すまでの遅れ、`hold` は押している長さ |
| `DEMO_REFLIP_SECONDS` | 0.15 s | 離してから次に打てるようになるまでの時間 |
| `TITLE_VEIL_ALPHA` | 0.35 | デモの上の暗幕（黒）の不透明度 |
| `DEMO_VARIANTS` | 4 通り: `charge` 0.9 / 0.93 / 0.88 / 0.95、`strikeHeight` 540 / 515 / 545 / 520 | 周ごとのボットの狙い（周の番号 mod 4）。溜めの量（0〜1）と、フリッパーを押す玉の高さ y |
| `DEMO_FINGER_LEFT` / `DEMO_FINGER_RIGHT` | (100, 588) / (220, 588) | 左右のフリッパーの指の先の位置（論理 px。指は下向き。先から下へ約 33 px で下端 621） |
| `DEMO_FINGER_R` | 8 px | デモの手の絵の大きさ（手は指先から 4 倍の長さ） |
| `DEMO_RELEASE_PULSE` | 0.35 s | 発射を離したあと、玉の位置に広がる輪を出す時間 |
| `DEMO_RELEASE_RING_MIN_R` / `DEMO_RELEASE_RING_MAX_R` | 8 / 13 px | 輪の半径の始まりと終わり（2 px の線の半分を含めて右端 345 + 13 + 1 = 359 で画面に収まる） |
| Title の位置・文字の大きさ・縁取り | 「Title のレイアウト」の表 | 既存の `TITLE_FONT_SIZE`・`BEST_FONT_SIZE`・`BUTTON_W` / `BUTTON_H` と、表の y |

## テスト観点

- `demoRunParams`: `DEMO_VARIANTS` の 4 通りを順に返し、4 周で最初に戻る。隣り合う周で `charge` と `strikeHeight` の両方が変わる。値の範囲（`charge` 0.85〜1.0、`strikeHeight` 515〜550）。負の周は折り返す（−1 → 4 番目、−4 → 1 番目）。
- ボットの手計算の例（`decideDemoInput`。`strikeHeight` 530、`strikes` 0 なら打ち方は `dy` 3 / `delay` 0.08 / `hold` 0.43）:
  - `phase` が `stageClear` / `ending` → すべて `false`。押している途中でも左右とも待機に戻る。
  - `ready`・`charge` 0 → `charge: true` のみ。目標の直下（0.8999、目標 0.9）→ `true`。ちょうど 0.9 と 1 → `false`（離す）。
  - 待機で、玉の `y` が 532.99 → 何もしない。ちょうど 533（530 + 3）→ その側が「押す前の遅れ」に入り `strikes` が 1 になる。`x = 179.99` は左、`x = 180`（`W` / 2）は右。
  - 遅れ 0.08 秒: 経過の合計が 0.08 秒未満の間は押さず、0.08 秒以上になったフレームから押す。`delay` 0 の打ち方は、打つと決めたフレームから押す。
  - 押し始めたあと玉が上へ離れても、`hold`（0.43 秒）のあいだ押し続け、経過したフレームで離す。玉が低いままでも離す。
  - 離してから 0.15 秒（`DEMO_REFLIP_SECONDS`）の間は、玉が低くても打たない。そのあと次の打ち方（`strikes` 1 → `dy` −14 / `delay` 0.05）で打つ。
  - 玉が複数あるときは最も低い玉。同じ高さなら先頭（`world.ball`）の側。
  - 玉がレーンにある（`x` > `LANE_X`）間は打たない。片方を押している間も、もう片方は打てる。`ready` で待機に戻っても `strikes` は保たれる。
  - `takeDemoStep`: 60 Hz（1/60 秒ずつ）は毎フレーム進む。120 Hz は 2 フレームに 1 回進む。30 Hz は毎フレーム 1 刻みだけ進み、貯まりは 1 刻みを超えない。
  - `strikes` の初期値は `run mod 4`。同じ状態と経過で 2 回進めると同じ入力になる。`sight` は書き換えない。
- `DEMO_STRIKES`: 5 通り。`delay` は 0 以上 0.1 以下、`hold` は 0.3 以上 0.5 以下で、押すタイミング（`dy` と `delay`）が隣り合う打ち方で同じでない。
- 走りの性質（40 秒・60 fps・`run` = 0〜3 の 4 通り）: 発射 ≥ 1、左右のフリッパーを両方操作、面 1 のブロックが減って 0 になる、玉を落とさない（残機 3）。空振りの検査として、入力を足し合わせた回数が 0 でないことも見る。
- 走りの時刻列（`TitleDemoRunner`、`rounds` 1、`waitMs` 20000、`fadeMs` 500）: 19999 まで動かない、20000 で `action`、40000 で `fade-out`（40250 で不透明度 0.5）、40500 で `fade-in`（不透明度 0）、40750 で 0.5、41000 で `waiting`（不透明度 1）、61000 で `action`、81000 で `fade-out`。`requestStart` は最初の 1 回だけ `true`、その後は時計が止まり `update` は `null`。
- デモは自己ベストを保存しない: デモのファイル（`DemoGame.ts`・`Game.ts`・`Title.ts`・`demoBot.ts`・`demoRun.ts`）のソースに `recordPlay`・`.record(`・`localStorage`・`sessionStorage`・`indexedDB` が無い。`DemoGame` は `Result` を始めない（`onResult` で何もしない）。
- 回帰: 既存のテスト（物理・入力・状態遷移・自己ベスト・連鎖・マルチボール・一時停止）は書き換えずに通る（自己ベストの表示形式と、案内のアイコンに関するテストは新しい画面に合わせて書き直す）。`Game` → `Result` → `Game` / `Title` の流れ、操作、ルール・数値は変わらない。`Title` に何秒いても、`Game` は面 1・スコア 0・残機 `LIVES` から始まる。
- デモの指（`demoGuide`。上の「デモの指」）: `stepDemoGuide` / `demoGuideFrame` の状態遷移（`hold` → `release` → `none`、`DEMO_RELEASE_PULSE` での終わり、溜めていなかったときは `release` を出さない、`playing`・`ready`・`charge` の条件、2 回目の発射でまた輪が出る）、左右の指の反映、指の位置が画面の中に収まること、40 秒の走りで左右の指・`hold`・`release` がすべて現れること
- 単体テストの対象外: 描画・暗幕・縁取り・幕の見た目、`Demo` の HUD を描かないこととデモの指の絵の見た目（QA のスクリーンショットと連写で確かめる）。

## 完了条件

- `Title` の背後でデモが流れ、ボットが発射・フリッパー操作をして面 1 のブロックが減る（スクリーンショット・`__qaDemo` で確認）。デモの左右のフリッパーの指、発射の指（留めている間）と離したときの輪が見える（連写で確認）。
- 約 40 秒ごとに黒い幕で作り直され、作り直しのたびに `__qa.demoRun` が 1 増え、ボットの狙い（溜めの量・打つ高さ）が変わる（`scripts/qa/title-start.mjs` の `cycle` と単体テスト）。
- 375 × 550 / 667 × 310 / 390 × 844 / 1280 × 720 で、`Title` の全ての要素（名前・自己ベスト・START）が画面の中に収まり、暗幕越しの台と重なっても読め、デモと指が見える（`scripts/qa/title-viewports.mjs` と `scripts/qa/title-start.mjs`、`scripts/qa/flipbreak-wordless.mjs`）。操作の説明の文は出ない。
- START（ボタン・`Enter`・`Space`）ですぐ `Game` が始まり、`Title` に 12 秒いても面 1・スコア 0・残機 `LIVES` から始まる（`scripts/qa/title-start.mjs`）。
- デモは自己ベストを保存しない（単体テストのソース検査と、デモを見たあとも `BEST` が変わらないこと）。
- `pnpm --filter flipbreak run lint`・`test:coverage`（90% 以上）・`build` が通る。単体ビルド・共有ビルドの両方で起動する。dev 専用の `window.__qa` / `__qaDemo` が本番の bundle に残らない。

## 技術要件

- `flipbreak/package.json` に `"title-demo": "workspace:*"` を宣言する（`TitleDemoRunner` を使う）。`shared/title-demo/README.md` の「使うゲーム」に flipbreak を足す。`pnpm install` でロックファイルを更新する。
- `Demo` は `Game` を継承し、通常の経路（`Game` → `Result`）の挙動・見た目は変えない。`Game` の `private` のうち `Demo` が使うものを `protected` にし、差し替える部分（フェードイン、入力の登録、一時停止、案内、HUD、フレームの入力、`Result` への遷移）は小さな hook に分ける（`shared/title-demo/README.md` の「本物のゲームを背景で動かす型」）。
- ボットと走りの設定は Phaser に依存しない純粋なロジックにして単体テストする。
- `Game` の dev 専用の `__qa` は従来の形（`dropBall` などの操作を含む）のまま。`Demo` は別の名前 `__qaDemo`（読み取り専用）にする（`if (import.meta.env.DEV)` の中に直接書き、Scene のキーで名前を決める。本番の bundle に残さない）。

## 実装裁量

- 純粋ロジックの置き場所とファイル名、関数名（`demoBot.ts` / `demoRun.ts`）。
- `Title` の文字の縁取りの太さ・色、暗幕の細かい色、`DEMO_VARIANTS` の 4 通りの選び方（上の範囲と性質を満たすこと）。
- `Demo` の作り直しの細かな後始末（`scene.stop` → `scene.launch` で Phaser に任せる）。
- `__qa` / `__qaDemo` に足す細かい値（`demoRun` など）。
