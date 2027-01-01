# 日替わりの盤面（`daily-board`）

`docs/spec.md` の拡張。Title にモード選択（`STAGE` / `DAILY`）を足す。`DAILY` は端末のローカル日付から決まる乱数の種で、その日は誰が何度遊んでも同じ初期盤面・（同じ打ち方なら）同じ補充の列になる 30 手のスコア勝負。交換のルール（交換できる相手）は日付で基本・ナナメ・桂馬の 3 つから決まる。その日のベストだけを別に保存する。

## 概要

- 何を足すか: 日付から決まる乱数の種で、その日の初期盤面と補充の列が決まるモード。盤面の形・色数・手数はステージ 1 と同じ（8 × 8・6 色・30 手）で、交換のルールは日付で基本（上下左右の隣）・ナナメの隣・桂馬の位置の 3 つから決まる（「日付と交換ルール」）。1 回のプレイは 30 手を使い切ると終わる。
- コアループへの効き方: 広げる — 同じ盤面で打ち方を変えて比べる遊び方と、日によって交換のルールが変わる読み方が加わる。1 手ごとの判断は変わらない。
- その日のベストは日付つきで別のキーに保存し、日付が変わったら読まない（消える）。通常の自己ベスト（`match3.best`）は更新しない。ステージの目標と進行（保存は無い）にも影響しない。
- コアループの他の部分（消去・連鎖・特殊な石・得点）と、ヒント・手詰まりのシャッフルの決め方は変えない（使う交換のルールはその日）。

## 操作仕様

### Title

- モード選択の `STAGE` / `DAILY` の 2 ボタンをタップで切り替える（押した位置のボタンの上で離したとき。ボタンの決まりは `docs/spec.md`「ボタン（Title・Result）」と同じ）。選んでいるモードは塗りと枠で強調する。押しても Game は始まらない。
- START（タップ・Space / Enter）で選んでいるモードのプレイを始める。`STAGE` は今までどおり（開発ビルドの `?stage=N` も `STAGE` のときだけ読む）。
- 自己ベストの行は、選んでいるモードのベストを出す: `STAGE` は `BEST 1230` / `BEST ---`（今までどおり）、`DAILY` は `DAILY BEST 1230` / `DAILY BEST ---`（その日のベスト）。
- モードは Result から戻ったときと、画面の大きさが変わって Title を作り直すときに引き継ぐ。Title を新しく開いたときは `STAGE`。
- Title のデモは選んでいるモードの交換ルールで流れる。`STAGE` は今までどおりのデモ（基本ルール）、`DAILY` はその日の交換ルールのデモ（[Title とデモ](title-demo.md)）。モードのボタンを押して切り替えると、デモは切り替えたモードのルールの新しい走りになる（窓の位置と大きさは変わらない）。

### Game（DAILY）

- 操作はその日の交換ルールに従う（基本はステージ 1、ナナメはステージ 4〜6、桂馬はステージ 7〜9 と同じ操作。[ステージ](stages.md)）。ヒント、手詰まりのシャッフル、特殊な石、得点は今までどおり。目標も面の切り替えも無い。

### Result（DAILY）

- 「もう一度」で `DAILY` の新しいプレイ（そのときのローカル日付の盤面）、「タイトルへ」で `DAILY` を選んだ Title へ。押した場所で離したとき・Space / Enter で「もう一度」の決まりは今までどおり。

## 画面・Scene構成

### Title

- モード行をデモ窓と説明 3 行の間に置く。ボタンは 2 つ横並び、幅 `TITLE_MODE_W` 108・高さ `TITLE_MODE_H` 44（タップの的は 44 以上）、間 `TITLE_MODE_GAP` 12。中心 x は 120（`STAGE`）と 240（`DAILY`）、中心 y は `H − TITLE_MODE_FROM_BOTTOM`（`TITLE_MODE_FROM_BOTTOM` = 204）。ラベルは `STAGE` / `DAILY`、`FONT_BUTTON` 18。
- 選んでいるボタンは `COLOR.button`（押すと `buttonPressed`、ホバーで `buttonHover`）に白の枠 3、ラベル白。選んでいないボタンは `COLOR.panel` に `COLOR.modeStroke` の枠 2、ラベル `COLOR.sub`（ホバーで `COLOR.modeHover`、押すと `COLOR.modePressed`）。押している間は `BUTTON_PRESS_SCALE`。
- デモ窓を縮めてモード行の場所を作る（[Title とデモ](title-demo.md) の `DEMO_BOTTOM_FROM_BOTTOM` 236）。ゲーム名・`MATCH 3`・説明 3 行・自己ベスト・START の位置は変えない。
- 手計算（H は論理の高さ）:

| H | モード行の中心 y | デモ窓の上端〜下端 |
|---|---|---|
| 528 | 324 | 116〜292 |
| 520 | 316 | 116〜284 |
| 779 | 575 | 173〜485 |

- デモ窓とモード行、モード行と説明の 1 行目の上端（中心 − 9）の間は、H = 520〜800 のすべてで 6 以上空く。

### Game の HUD（DAILY）

- 中央上の行を `DAILY`（`FONT_HUD_LABEL`・`COLOR.accent`）、その下の行をラウンドの日付（`YYYY-MM-DD`・`FONT_HUD_GOAL`・`COLOR.text`）、いちばん下の行を `BEST x`（その日のベストと今のスコアの大きい方。記録が無くスコア 0 のときは `BEST ---`）にする。ほかの HUD（SCORE・MOVES・警告・強調）は今までどおり。目標の行は無い。
- 通知は今までどおり（`NO MOVES` / `SHUFFLE`、`FINISH`）。`ALL CLEAR!`・`STAGE n CLEAR!` は出ない。

### Result（DAILY）

- 見出しは `RESULT`（`ALL CLEAR!` にはならない）。スコアの見出しは `DAILY  SCORE`（`STAGE n  SCORE` の代わり）。
- 自己ベストの行は、その日のベストで新記録なら `NEW BEST!`、そうでなければ `DAILY BEST x`（記録が無ければ `DAILY BEST ---`）。新記録の判定・保存はその日の daily best だけに対して行い、通常の自己ベスト（`match3.best`）には触れない。
- ほかの配置・ボタン・入力ガード・スコアの数え上げは今までどおり。

## ルール

### 日付と種

1. 日付キー `dateKey` = 端末のローカル日付を `YYYY-MM-DD` にした文字列（`best-store` の `localDateString`。月・日は 0 埋め 2 桁）。
2. シード文字列 = `match3-daily:` + `dateKey`（例: `match3-daily:2026-12-31`）。
3. `seed` = シード文字列を ASCII のバイト列として 32 bit FNV-1a（初期値 `0x811C9DC5`、素数 `0x01000193`、各バイトを XOR してから `Math.imul` の 32 bit 乗算）にかけた符号なし 32 bit。
4. 乱数 = mulberry32（`state = seed >>> 0`、呼ぶたびに `state = (state + 0x6d2b79f5) >>> 0`。`diggle` の `createRng` と同じ式）。最初の値から順に使う。

手計算の例:

| 日付 | `seed` | 最初の 3 値 |
|---|---|---|
| 2026-12-31 | 2948218206 | 0.2819293364882469 / 0.8591127931140363 / 0.9224360145162791 |
| 2027-01-01 | 1891076570 | 0.9274492133408785 / 0.20894310157746077 / 0.25219856132753193 |

### 日付と交換ルール

交換のルール（交換できる相手）は 3 つ（`DAILY_RULES` = `basic`・`diagonal`・`knight`）で、`dailyRule(dateKey)` が日付から決める。

1. `basic`: 上下左右の隣（`swapPartners`）。
2. `diagonal`: ナナメの 4 マス（右下・左下・左上・右上。`diagonalPartners`。[ステージ](stages.md) の 4〜6 面と同じ）。
3. `knight`: 桂馬の位置の最大 8 マス（下 2・右 1、下 2・左 1、下 1・右 2、下 1・左 2、上 1・右 2、上 1・左 2、上 2・右 1、上 2・左 1。`knightPartners`。[ステージ](stages.md) の 7〜9 面と同じ）。

- `dateKey` が `DAILY_RULE_FROM_DATE`（`2027-01-05`）より前の日付は、すべて `basic`。初期盤面も今までと同じ（日付が同じなら、これまでどおりの盤面・補充になる）。
- `DAILY_RULE_FROM_DATE` 以降の日付は、開始日からの日数（`dateKey` を UTC の日番号にして引いた差）を 3 で割った余りで、`DAILY_RULES` の順に割り当てる（開始日が `basic`、翌日が `diagonal`、翌々日が `knight`、その翌日は `basic` …）。3 つのルールはどれも同じ割合で出る（例: 開始日から 90 日で 30 日ずつ）。
- 開始日は、この変更の PR がマージされる時点でまだ配信されていない日付にする。マージがその日以降になるなら、開始日を後ろへ直す。

### 乱数を引く順

ゲームの乱数の使い方は今までどおり（`docs/spec.md` の技術要件、`board.ts`）で、その列をこの種の 1 本の乱数から取る。

1. 初期盤面: 左上から行ごとに、各マスで 1 回引き、そろいを作らない色の中から `floor(r × 候補の数)` 番目を置く。そろいがある、または動かせる手が無い盤面は捨てて、続きの値から作り直す（`createBoard`）。
2. プレイ中の消去: 色の石の効果で色を選ぶとき、その都度 1 回引く（`planClear`）。
3. 補充: 列ごとに左から右、各列は上から下の空きマスごとに 1 回引く（`refill`）。連鎖のたびにこの順で引く。
4. 手詰まりの並べ直し: `shuffleBoard` の順（既存のとおり）。

- 同じ日付で同じ手順（同じ交換の列）なら、引く回数と順が同じなので、初期盤面も補充も一致する。打ち方が違えば、それ以降の補充は一致しない（同じ盤面から始まる）。
- 日付が違えば初期盤面は（ほぼ）別になる。
- デモ・Title のボット・通常のプレイの乱数（`Math.random`）とは別。それらを先に動かしても、その日の盤面は変わらない。

### 基本ルール

- 盤面は 8 × 8、6 色。そろい・消去・落下・補充・連鎖・特殊な石・得点は `docs/spec.md` と同じ。交換はその日の交換ルール（`dailyPartners(dateKey)`）だけ（「日付と交換ルール」）。スライドの面は無い。
- 盤面はその日の交換ルールで作る（「そろい」が無く、そのルールで動かせる手がある）。ヒントの手と手詰まりのシャッフルも、その日のルールで行う（[ステージ](stages.md) と同じ仕組み）。
- 手数は 30（`MOVES`）。目標は無い（`goal` は無限大で、スコアがいくら高くても面クリアにはならない）。
- 手数が 0 になると、最後の連鎖の得点が入ってから `ending` → `FINISH` → Result（今までの終わりと同じ）。
- プレイの途中経過は保存しない。「もう一度」・Title の START からは同じ日の同じ盤面で始め直す。

### 保存

- キー: `match3.best.daily`（`best-store` の `<game-dir>.best.<mode>` の約束。mode は `daily`）。値は `{ "score": number, "label": "DAILY <score>", "date": "YYYY-MM-DD" }`。
- 読むとき: 保存された値の `date` が今日のローカル日付と一致するときだけ記録として読む。一致しない値（日付なし・前の日・壊れた値）は記録なしとして扱い、次の記録で上書きする。
- 新記録の判定は `docs/spec.md` の Result と同じ（記録なしでスコア 1 以上、または保存されたベストを厳密に超えたとき）。スコア 0 は記録しない。
- ラウンドの日付はプレイを始めたときのローカル日付で固定する（日付をまたいで遊び続けても、そのプレイの盤面・記録の日付は変わらない）。「もう一度」・Title の START で始め直すときは、そのときのローカル日付を使う。
- 保存が使えないときは、そのページの間だけメモリに持つ（`best-store` と同じ）。日付が変わったら、その日の新しい記録を書くかページを開き直すまで、古い日付の記録は読まない。
- `match3.best`（通常の自己ベスト）とトップページの一覧には影響しない。

## パラメータ（追加分）

| 名前 | 初期値 | 意味 |
|---|---|---|
| `DAILY_STAGE` | `{ goal: Infinity, moves: MOVES }` | 日替わりの 1 プレイの面データの基本（目標なし・30 手。交換のルールは `dailyStage(dateKey)` が足す） |
| `DAILY_SEED_PREFIX` | `match3-daily:` | シード文字列の接頭辞 |
| `DAILY_RULES` | `['basic', 'diagonal', 'knight']` | 日付に割り当てる交換ルールの順 |
| `DAILY_RULE_FROM_DATE` | `2027-01-05` | 交換ルールが日付で変わり始める日（`YYYY-MM-DD`。この日より前は基本ルールのまま） |
| `TITLE_MODE_FROM_BOTTOM` | 204 | Title のモード行の中心 y = H − この値 |
| `TITLE_MODE_W` / `TITLE_MODE_H` / `TITLE_MODE_GAP` | 108 / 44 / 12 | モードボタンの幅・高さ（タップの的）・間 |
| 保存キー | `match3.best.daily` | その日のベストの保存キー |

## 変えないもの

ステージのルール・目標・手数・進行（12 面）、通常の自己ベスト `match3.best` とその表示、1 手ごとのルール（消去・落下・補充・連鎖・特殊な石・得点）、操作の方法（タップ 2 回・スワイプ・キー。相手はその日の交換ルール）、`STAGE` のデモの動き、画面の大きさの決め方、HUD の SCORE / MOVES / BEST の位置、Title のゲーム名・`MATCH 3`・説明 3 行・自己ベスト・START の位置と文言。

## 技術要件（追加分）

- 純ロジックは `src/game/logic/daily.ts` に置く: `modeOf`・`dailyDateKey`・`fnv1a32`・`dailySeed`・`mulberry32`・`dailyRng`・`DAILY_STAGE`・`DAILY_RULES`・`DAILY_RULE_FROM_DATE`・`dailyRule`・`dailyPartners`・`dailyStage`・`createDailyRound`・`createDailyBestStore`・`recordDailyBest`・`dailyBestLabel`・`formatDailyBest`・`pageDailyBest`。
- `dailyRule(dateKey)` は `dateKey` が `DAILY_RULE_FROM_DATE` より前なら `'basic'`、それ以外は `dateKey` の日番号（`Date.UTC` を 86400000 で割った値）と `DAILY_RULE_FROM_DATE` の日番号の差を 3 で割った余りで `DAILY_RULES` から選ぶ（`basic` は `swapPartners`、`diagonal` は `diagonalPartners`、`knight` は `knightPartners`）。`dailyPartners(dateKey)` はその `Partners` を返し、`dailyStage(dateKey)` は `{ ...DAILY_STAGE, swapPartners: dailyPartners(dateKey) }` を返す。
- `createDailyRound(dateKey)` は `new Round(dailyRng(dateKey), { stages: [dailyStage(dateKey)], index: 0, score: 0 })`。`Round` は変えない。
- `Title` のデモは `demoPartners(mode, dateKey)`（`daily` は `dailyPartners(dateKey)`、それ以外は `swapPartners`。[Title とデモ](title-demo.md)）を `createDemoGame` に渡す。モードを切り替えると、古いデモを片付けて（`DemoView.destroy`）新しいルールでデモを作り直す。
- `createDailyBestStore(dateKey, { storage })` は `BestStore('match3', { mode: 'daily', ... })` に、`date === dateKey` の値だけを返す `getItem` の包みを渡す。`today` は `dateKey` を返す。`recordDailyBest(store, score)` は新記録の判定（`isNewBest`）と、新記録のときだけ `DAILY <score>` での保存を行う。
- Scene は `modeOf(data)` でモードを読み、日付は Scene で `new Date()` から `dailyDateKey` で作る（`Game` の開始と `Title` の表示）。`Game` は daily のときだけ `createDailyRound` を使い、`Result` へ `{ score, mode: 'daily', date }` を渡す。`Result` は daily のときだけ `pageDailyBest(date)` を読み書きし、`Game`・`Title` へ `{ mode: 'daily' }` を渡す。
- 期待値は変えない（回帰）: 既存のステージ・ヒント・入力・スコア・特殊な石・配置のテストは、Title のデモ窓の寸法（[Title とデモ](title-demo.md) の更新値）を除いて期待値を変えずに通る。

## テスト観点

- 日付キー: ローカルの `2026-12-31 23:59:59` → `2026-12-31`、`2027-01-01 00:00:00` → `2027-01-01`、`2026-01-05 12:00:00` → `2026-01-05`。
- 種と乱数: `fnv1a32('match3-daily:2026-12-31')` = 2948218206、`dailySeed('2027-01-01')` = 1891076570、mulberry32 の最初の 3 値が手計算の表と一致する。同じ日付は同じ列、別の日付は別の列。
- 同じ日付: 初期盤面（盤面と石の種類）が一致する。同じ手順（同じ交換を 6 回）で、各手の結果（`steps`）・盤面・スコアが一致する。盤面は 8 × 8・6 色・そろい無し・手あり。ナナメの日・桂馬の日も同じ（交換ルール・初期盤面・同じ手順の補充が一致する）。
- 日付が違うと初期盤面が違う。開始日から 3 日で 3 つの交換ルールとそれぞれの盤面になる。
- 日付と交換ルール: `DAILY_RULES` が `['basic', 'diagonal', 'knight']`、`DAILY_RULE_FROM_DATE` が `2027-01-05`。開始日より前の日付（`2026-12-31`・`2027-01-01`・`2027-01-04`）はすべて `basic` で、`dailyPartners` が `swapPartners`。開始日は `basic`、翌日は `diagonal`、翌々日は `knight`、その翌日は `basic`。開始日から 90 日で 3 つがそれぞれ 30 日。`dailyPartners` はルールどおりに `swapPartners` / `diagonalPartners` / `knightPartners` を返す。
- 開始日より前の日付の盤面は今までと同じ（`2026-12-31` の盤面が固定した期待値と一致し、`2027-01-04` の盤面が `new Round(dailyRng(date), { stages: [DAILY_STAGE], index: 0 })` の盤面と一致する）。`dailyStage(date)` は `DAILY_STAGE` と同じ `goal`（無限大）・`moves`（30）で、`swapPartners` がその日のルール、`slide` は無い。
- ナナメの日: `createDailyRound` の `partners` が `diagonalPartners`（`isDiagonalRule` で true）、`hasMove` がそのルールで真、`findHint` の 2 マスがナナメの隣（`|dr| = |dc| = 1`）、その手を `swap` が受け付け、上下左右の隣の交換は受け付けない。
- 桂馬の日: `partners` が `knightPartners`（`isKnightRule` で true）、`findHint` の 2 マスが桂馬の位置（`|dr| × |dc| = 2`）、その手を `swap` が受け付け、上下左右の隣の交換は受け付けない。
- 基本ルール: 手数 `MOVES`（30）・スコア 0・面 1・スライドでない。手数を 1 にした Round で成立する交換をすると `next` が `ending`（`stageClear` / `allClear` にならない）。`afterTurn([DAILY_STAGE], 0, 10 億, 5)` は `continue`、手数 0 で `fail`。
- その日のベスト: `match3.best.daily` に `{ score, label: 'DAILY 1200', date }` で保存する。同点・下回る・0 は記録しない（記録なしなら何も書かない）。高いスコアは更新する。日付が違えば読めず、新しい日付で書くと前の日の記録は読めなくなる。日付なし・別の日付・壊れた値は記録なし。通常の `match3.best` とは互いに影響しない。保存が無くてもメモリで働く。ページ内では同じ日付の store を使い回し、日付が変わると別の store になる。
- 表示: `dailyBestLabel(1234)` = `DAILY 1234`、`formatDailyBest(null)` = `DAILY BEST ---`、`formatDailyBest(best)` = `DAILY BEST 1234`（日本語を含まない）。
- `modeOf`: `'daily'` だけが `daily`、それ以外は `stage`。
- Title の配置: `titleLayout` の `modeY`（H = 528 → 324、520 → 316、779 → 575）・`modeLeftX` 120・`modeRightX` 240。デモ窓の新しい手計算（H = 528 → cell 21・side 176・y 116、779 → 38・312・173、520 → 20・168・116、800 → 38・312・184）、H = 520 で窓あり・519 で窓なし。H = 520〜800 で、窓が `H − 236` に収まり、字幕・モード行・説明と 6 以上空き、モード行と説明の 1 行目の上端が 6 以上空く。
- 実ブラウザ（manual）: 375 × 550 と 667 × 310 の Title で、モードの選択が他と重ならず押せる（667 × 310 の「縦にしてください」の案内は今までどおり）。

## 完了条件

- Title に `STAGE` / `DAILY` のモード選択が出て、`DAILY` を選んで START すると、その日の盤面（8 × 8・6 色・30 手）が始まる。別の端末でも同じ日付なら同じ初期盤面と交換ルール。
- 同じ日付・同じ打ち方なら、補充も同じ順になる。日付が変わると盤面（と交換ルール）が変わる。
- DAILY の交換・ヒント・手詰まりのシャッフルは、その日の交換ルール（基本・ナナメ・桂馬）で動く。開始日より前の日付は今までどおり基本ルールと今までの盤面。
- Title のデモは、`STAGE` では今までどおり、`DAILY` ではその日の交換ルールで流れる（文を使わず、交換の仕方が見て分かる）。
- DAILY の Result では `DAILY  SCORE` とその日のベスト（新記録なら `NEW BEST!`）が出る。通常の自己ベスト・ステージの記録には影響しない。日付が変わると前の日のベストは出ない。
- `STAGE` は今までどおり 12 面を遊べ、`?stage=`・`__qa.gotoStage`・既存のテストが期待値のまま通る（Title のデモ窓の寸法は [Title とデモ](title-demo.md) の更新値）。
- DAILY で追加した文字（`STAGE` / `DAILY` / `DAILY BEST x` / `DAILY  SCORE` / `DAILY` / 日付）に日本語の文を使わない。
- `npm run lint` / `npm run test:coverage`（4 指標 90% 以上）/ `npm run build` が通り、単体・共有ビルドの両方で起動する（`rg -c __qa match3/dist*/assets` が何も出さない）。
- 375 × 550 と 667 × 310 の Title で、モード選択が他と重ならず押せる（スクリーンショットで確認）。

## 実装裁量

- モードボタンの塗り・枠の細かい色（選んでいることが分かれば近い色でよい）。
- Title のモード行のボタンの細かい見た目（上の中心 x と 44 px のタップの的の範囲で）。
- 日付・種・保存のファイル内の分け方と内部の関数名（`daily.ts` に置く）。
- DAILY の Game HUD の日付の行の細かい見せ方。
