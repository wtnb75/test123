# AGENTS.md

このファイルは人間とエージェントの共通ルールです。

## 1. 目的

- Phaser.js で作るブラウザゲームを、壊さず継続的に改善する
- Vite ベースの静的サイト出力を安定して維持する
- ESLint と Vitest を品質ゲートとして運用する
- テストカバレッジ 90% 以上を維持する

## 2. 対象範囲

- このファイルが置かれたディレクトリ配下すべて
- サブディレクトリ配下のゲームロジック、描画、入力処理、ビルド設定、テスト

## 2.1 ディレクトリ構成

- 複数ゲームを同一リポジトリで管理する
- ゲームごとに独立したサブディレクトリを作成して管理する
- 既存ゲームはこの構成方針の参照実装として扱う
- 新規ゲームも同様に、ゲーム単位のディレクトリを作って追加する
- 各ゲームの依存関係・設定・テストは原則としてそのゲームのディレクトリ内で閉じる
- 複数のゲームが使う、ゲーム以外の共有パッケージ（Phaser に依存しない判定と、必要ならその Scene への結線。何を共有にし、どこに置くかの基準は `shared/README.md`）は `shared/<name>` に置き、`pnpm-workspace.yaml` の `packages:` に `'shared/<name>'` として登録する。`/` を含む項目はゲームとして扱わない（`Taskfile.yml` の `ALL_GAMES`・公開の一覧・`task game:*` の対象外）。使うゲームは `package.json` に `"<name>": "workspace:*"` と宣言する。新設・変更は、使うすべてのゲームのテストを通す。`shared/game-list-link`（Title に「← ゲーム一覧」のリンクを出す）は全ゲームの Title が使い、`base.json` 経由で `task newgame` が依存を入れる（4.6 節）

### 2.2 ゲームディレクトリ作成コマンド

- 新規ゲーム作成は `npm create @phaserjs/game@latest` を直接使わず、必ずリポジトリルートの以下タスクを使う
	- `task newgame PACKAGE=<game-dir>`
- 例
	- `task newgame PACKAGE=game-memory-cards`
- ゲームごとに専用ブランチを作ってから作業する（`main` に直接コミットしない）
	- 新規ゲーム追加: `main` から `feat/<game-dir>` を作成（同名が既に存在する場合は `-2`・`-3` 等の空いている名前を使う。中身が分からない既存ブランチを無条件で再利用・上書きしない）
	- 公開後の修正（バグ修正・バランス調整・機能追加など）: 変更内容に応じて `fix/<game-dir>-xxx` / `balance/<game-dir>-xxx` / `feat/<game-dir>-xxx` のように種別を表すprefixを付けた別ブランチを、その都度 `main` から新規に作成する（最初のブランチを使い回さない）
	- 例外: `solo:impl` / `solo:loop` が backlog のアイテムを実装するときのブランチは `solo/<ID>`（10 節）
	- 1ゲームの追加・修正は1PRにスコープを絞る。他の作業中の変更と混在させない
- このタスクは内部で `pnpm create @phaserjs/game@latest <game-dir>` を実行したうえで、以下をまとめて行う
	- `package.json` を `base.json`（モノレポ共通設定）とマージし、依存関係を `pnpm-workspace.yaml` の `catalog:` 参照に統一する
	- `tsconfig.json` / `eslint.config.mjs` / `vitest.config.ts` / `vite/config.{dev,prod}.mjs` を配置する（いずれも `scaffold/` 配下の共通設定を参照する薄いファイル。共通の vitest 設定はカバレッジ90%閾値つき）
	- `pnpm-workspace.yaml` の `packages:` と `Taskfile.yml` の `GAMES`（コメントアウト状態）に登録する
- `task newgame` 実行後、必ず以下を行う
	- `<game-dir>/package.json` の `description` をゲーム内容に合わせて書き換える
	- `pnpm install` を実行してロックファイルを更新する
	- `task game:favicon PACKAGE=<game-dir>` を実行し、テンプレート既定の `public/favicon.png` をゲーム名から生成した identicon（jdenticon）に置き換える
	- 初回公開は labs が既定。準備ができたら `Taskfile.yml` の該当行（`GAMES` 末尾のコメント行）を `LAB_GAMES` の末尾に移してコメントアウトを外す。トップページには出ず `labs.html`（試作・実験作）に載る
		- トップページに載せるのは別の変更。ユーザーが望んだときだけ、該当行を `LAB_GAMES` から `GAMES` に移す
		- `GAMES` は追記順（古い順）に書く。トップページ（`scripts/build-index.mjs`）は新しいものを上に並べ、カードの `tags` で絞り込める
	- MVP に入らなかった項目・途中で落とした項目は backlog（`docs/solo/`。10 節）のアイテムとして残し、初回公開の PR に含める（`game-spec` / `game-publish`）

### 2.3 オプション指定ルール

- `task newgame` の `PACKAGE=` にはフォルダ名のみを指定する（テンプレート種別・Bundler 選択などは内部で `Web Bundler` -> `Vite` に固定される）
- 言語は TypeScript を用いる（既存ゲームはすべて TypeScript）
- 新規ゲーム作成後は、ルートの `.gitignore` 共通ルールに合うよう除外設定を確認する

### 2.4 アイデア仕様ファイル

- 各ゲームの仕様は、ゲームディレクトリ配下の `docs/spec.md` に記述する
- 新規ゲーム作成時は `docs/spec.md` を最初に作成してから実装に入る
	- 例外: 最初の版は、短い spec-lite（ゲーム名・コンセプト・コアループ・操作仕様・パラメータ表のみ）で使い捨てのプロトタイプ（`src/proto/`）を作り、遊んで固めてよい（`game-proto`）。プロトタイプにはテスト・カバレッジ・Scene 分離を求めない。実装（`game-impl`）に入る前に、固まった内容を上記の必須項目すべてを満たす完全版の spec に仕上げる
- 仕様変更時は `docs/spec.md` を先に更新し、実装・テストを追従させる

`docs/spec.md` の必須項目:

- ゲーム名（仮称可）
- コンセプト（1-3 行）
- ターゲットプレイヤー
- コアループ（プレイ中に繰り返す行動）
- 操作仕様（入力デバイスと主要操作。新規ゲームは、各操作・目的・失敗条件を、文を使わず画面の何で伝えるかも書く。4.7 節）
- 画面・Scene 構成
- ルール（勝利条件、失敗条件、スコア条件）
- パラメータ表（サイズ・速度・時間・個数・確率・スコア係数など、ゲーム性に関わる数値とその初期値）
- MVP 範囲（初版で作る範囲）
- 非MVP範囲（今回は作らない範囲）
- 技術要件（Phaser/Vite/ESLint/Vitest での実装方針）
- テスト観点（最低限の単体テスト対象）
- 完了条件（受け入れ条件）
- 実装裁量（仕様に書かず実装側の判断に委ねる事項。書き漏れと意図的な委任を区別するため）

spec.md は会話の文脈を知らない実装者がそれだけで実装できる粒度で書く。
プレイヤーから見える挙動・数値のうち、仕様にも実装裁量にも無いものは仕様の不足として扱う。

公開後の拡張で仕様が大きくなる場合に備え、spec は `docs/spec.md` と、その `## 拡張` 節からリンクされた `docs/spec/*.md` 群で構成してよい（すべてを合わせて spec とみなす）。

- 独立した要素（新モード・ステージ群・独立したシステム・新 Scene）は `docs/spec/<slug>.md` に分け、既存要素の変更・小さな追加は `docs/spec.md` を直接書き換える
- 各ファイルは常に現在の仕様を表す（差分や履歴を積み重ねない）。frontmatter は `docs/spec.md` にのみ置く
- 詳細（分割ファイルの必須項目など）は `game-spec` スキルを参照

## 3. 作業前チェック

- 変更の目的を 1 つに絞る（1 変更 1 目的）
- 既存の操作感（入力レスポンス、速度感、UI 遷移）を壊さない
- `npm run build` で静的サイトが生成できることを前提にする
- ESLint と Vitest の運用方針を満たす実装にする

## 4. 実装規約

### 4.1 基本方針

- 大きな設計変更より、段階的な改善を優先する
- 仕様変更時は README またはテストを同時に更新する
- 各ゲームの README.md に、ゲームの目的・ルール・操作方法が分かる説明を必ず記載する
- 無関係なリファクタリングを同じ変更に混ぜない
- 日付で切り替える互換の分岐（`*FromDate` などで開始日より前の挙動を残す条件）は作らない。新しい機能・変更は追加した時点から常に有効にし、古い日付の生成結果を固定する回帰テストも置かない。日付ごとに問題の中身が変わる DAILY などは残す

### 4.2 Phaser.js 実装

- Scene の責務を分離する（初期化、進行、結果表示など）
- `preload`, `create`, `update` の責務を混在させない
- 毎フレーム処理は最小限にし、不要なオブジェクト生成を避ける
- ゲーム状態は明示的に管理し、グローバル汚染を避ける
- 入力イベントは重複登録を防ぎ、Scene 終了時に後始末を行う

### 4.3 Vite / 配布

- 配布物は静的サイトを前提とし、`vite build` 成果物で動作確認する
- ビルドは 2 種類ある（設定は `scaffold/vite/config.prod.mjs`、切り替えは環境変数 `SHARED_VENDOR`）
	- 単体ビルド（`npm run build`）: Phaser を含めて `dist/` に出力する。`dist/` だけで動く。ゲーム単位の確認（QA など）はこちらで行う
	- 共有ビルド（`task build`、CI）: Phaser を含めず `dist-shared/` に出力し、ゲームは import map で `../vendor/phaser-<version>.esm.min.js` を読む。`task build` が全ゲームの Phaser を `output/vendor/` に 1 つだけ置く（バージョンが違えば別名で並ぶ）。GitHub Pages に載るのはこちら
- 共有ビルドの成果物は `dist-shared/` 単体では動かない。確認するときは `task build` で `output/` を作り、サブパス（例 `/<repo>/`）で静的配信して開く。1ゲームだけ確認するなら `scripts/qa/up.sh <game-dir> --shared`（そのゲームを `SHARED_VENDOR=1` でビルドし、`output/` と同じ並びでサブパス配信する。9節）
- ビルド設定や `index.html` を触ったときは、単体ビルドと共有ビルドの両方で起動を確認する（Phaser 以外のバンドル方法を変えると、片方だけ壊れることがある）
- セーフエリア（iOS のホーム画面 Web アプリで、半透明のステータスバーが画面の上端に重なる問題）は、`scaffold/vite/safe-area.mjs` の Vite プラグインが全ゲームに注入する（`viewport-fit=cover` と、`#app` の `env(safe-area-inset-*)` の padding・`100dvh`）。ゲームごとの `index.html` / `style.css` には書かない（`task scaffold:update-base-template` で上書きされる）。`#app` / `#game-container` を作り直すゲームは、この padding を消さない。確認は `scripts/qa/safe-area.mjs`
	- ノッチのない iPhone は、ホーム画面モードでもインセットが 0 で、ページはステータスバーの下から始まる（iOS 27.2.1 の実機で確認）。iOS 27 のホーム画面 Web アプリでは、上端に固定要素が無いと WebKit が判断すると、OS がページの上端に暗いぼかしの帯（ステータスバーの下に約 35pt）を重ね、上端の HUD・ボタンが暗くぼやける（Safari のタブには出ない）。同じプラグインが、iOS のホーム画面モード（`navigator.standalone`）のときだけ、上端に高さ 11px の `position: fixed` の透明な要素（`#ios-blur-fix`。`background-clip: text` で何も描画しない）を置き、これを防ぐ。画面は狭くならない。`opacity: 0` / `visibility: hidden` / `display: none` で隠すと効かない。ゲームごとの対応は要らない。参考: https://qiita.com/na-trium-144/items/0add98a80ca2391e3f17
- 実行時に Node.js サーバー専用機能へ依存しない
- 画像・音声などのアセットパスはビルド後の解決を壊さない

### 4.4 コード品質（ESLint）

- lint エラーは 0 件で完了扱いとする
- 各ゲーム・共有パッケージの `lint` は、型チェック（`tsc --noEmit -p tsconfig.json`）のあとに ESLint を実行する。型エラーも 0 件にする
- 例外的な無効化コメントは理由を明記し、最小範囲に限定する
- 可読性のため、関数は短く保ち、意図が読める命名を優先する

### 4.5 テスト（Vitest）

- 単体テストは Vitest で実装する
- テスト名は挙動が分かる形式にする（何をすると何が起きるか）
- 境界値・異常系・再現しやすい回帰ケースを優先する
- 時刻・乱数・外部依存は注入またはモックで再現性を確保する
- カバレッジ目標は 90% 以上（ステートメント、分岐、関数、行）

### 4.6 画面構成（読みやすさ）

スマホの小さい画面で、画面を見ただけで遊べること。新規ゲームの spec・実装・QA と、既存ゲームの見た目の改善（`game-polish`）で、次を確かめる。数値は「FIT のあとの実寸」（論理サイズの px × 縮小率 `min(幅 / W, 高さ / H)`）で数える。

- **見る画面の大きさ**: iPhone SE の Safari 縦（375 × 550）と横（667 × 310）、スマホ縦（390 × 844）、PC（1280 × 720）。すべての Scene・状態で確かめる（Title だけで終えない）。
- **文字の大きさ**: 主な情報（スコア・残り時間・目標・現在値・問題文・結果）は実寸 14 px 以上。補助の文字（凡例・ラベル。4.7 節の対象外の画面では操作の説明も）は 11 px 以上。最小画面で届かないものは、大きくするか、削るか、折り返す。**主な情報が、補助の文字より小さくならない**。
- **切れ・重なり**: すべての文字・ボタンが画面の中に収まり、重ならない。状態行などの長い文は、折り返すか、短くする（画面の右端で切れない）。
- **盤面の占有**: 主役の盤面・場（遊ぶ領域）は、HUD や操作 UI を除いた領域を広く使い、中央に置く。片側に寄って残りが空いている状態にしない。余白は、使えない理由（操作 UI の置き場など）が説明できるものだけにする。
- **黒帯**: 固定の論理サイズ（540 × 960 など）を FIT で縮めると、スマホ縦で上下に黒帯が出る。黒帯が画面の 15% を超える場合は、画面の縦横比に合わせて論理サイズを決める（`computeScreenSize` / `pickLayout` の方式。幅を固定する縦向きの計算は `shared/screen`）か、許容する理由を spec に書く。PC の横長画面で細い縦帯になる場合も、同じく理由を書く。
- **操作 UI**: タップの的は実寸 44 px 以上（届かない画面は Space / Enter などの別の手段で補う）。主操作は親指の届く画面の下 1/3 に置き、同じ操作の対になる UI を画面の対角に離さない。
- **一覧へ戻るリンク**: 公開サイトでは、Title の左上（セーフエリアの内側。見た目は高さ 24 px・幅 100 px 程度、タップ領域は高さ 44 px）に「← ゲーム一覧」のリンクが重なって出る（`shared/game-list-link` の `showGameListLink(this)` を Title の `create()` で呼ぶ。Title 以外では出ない）。この領域に主な文字・ボタンを置かない。呼び忘れは `task game:check-title-link`（`task build` の先頭でも実行）が検出する。
- **確かめ方**: `scripts/qa/look.mjs`（3 つの画面の大きさで操作しながら撮り、1 枚にまとめる）で全体を見て、問題のある状態は `scripts/qa/run.sh` の個別のシナリオで撮る。

### 4.7 言葉に頼らない画面

遊ぶ人の言語に関係なく、説明文を読まずに遊べること。すべての画面に適用する（公開後の改訂も含む）。例外は、この節を足した時点（2026-12-29）で公開済みだったゲームの既存の画面だけで、backlog で順に直すので、ほかの改訂のついでには直さない。そのゲームでも、新しく作る画面（`game-title` の Title など）には適用する。

- **操作とルールは文で説明しない**: 動き・形・色と形の組み合わせ・アイコン・最初の 1 手の誘導（的の脈動、仮想の指やキーが操作して見せる）・失敗しても困らない最初の場面・Title のデモで伝える。端末を回す案内は回る端末の絵、ポーズの再開は PAUSE と再生アイコンのように示す。
- **画面に残せる文字**: 数字・記号と、ゲームをする人が共通で知っている英単語（START / SCORE / BEST / PAUSE / CONTINUE / RETRY / CLEAR / GAME OVER など）。長い英文に置き換えない。
- **例外**: ゲーム名、サイト共通の「← ゲーム一覧」、言葉そのものが題材の内容（`wordfall` の単語など）、`index.html` の `<title>` など画面の外の文字。これ以外の例外は spec に理由を書く。
- **README と仕様書**: 対象外（操作とルールは、これまでどおり日本語で書く）。
- **確かめ方**: 説明文が無い状態で、ルールを知らない人が、最初に何を操作し、何を目指し、どう再挑戦するかが分かる。静止画だけでなく、連続撮影やデモの動きも含めて判断する。

## 5. 変更提案の出し方

- 変更理由を 1-3 行で説明する
- 影響範囲（ゲーム挙動、ビルド、lint、テスト）を明示する
- 未確認事項がある場合は前提条件として先に共有する

## 6. 完了条件

- 少なくとも以下を実行してから提案する
	- `npm run lint`
	- `npm run test`
	- `npm run test:coverage`
	- `npm run build`
- Vitest のカバレッジ結果が 90% 未満の場合は、未到達分岐を特定してテストを追加する
- 目標未達のまま提案する場合は、未達理由と補完計画を変更説明に明記する

## 7. 禁止事項

- lint/test/build の失敗を残したまま完了扱いにしない
- 失敗時の挙動を黙って変更しない
- 不要な依存追加や大規模フォルダ構成変更を無断で行わない

## 8. 推奨 npm scripts

以下が未定義なら追加を推奨する。

- `lint`: 型チェック（`tsc --noEmit`）と ESLint 実行
- `test`: Vitest 実行
- `test:coverage`: Vitest カバレッジ実行
- `build`: Vite ビルド（定義済み）

## 9. ヘッドレスブラウザでの動作確認（Playwright）

- 単体テストでは検証できない見た目・操作感（速度感、当たり判定の体感、演出）は、可能な限り実ブラウザで確認する
- 手順は `scripts/qa/` にスクリプト化されている（`up.sh` でサーバーとブラウザを用意、`run.sh` でシナリオを実行して画面を回収、`down.sh` で後片付け。詳細は `scripts/qa/README.md`）。ポートは指定しない（空きを自動で選ぶ）。別のゲーム・別のワークツリーの QA は同時に動かせる
- `up.sh` は実行モードを自動で選ぶ（引数は同じ）
	- `docker`: セッションがコンテナ内で Docker も使える。同じ Docker ネットワークに Playwright コンテナ（`mcr.microsoft.com/playwright:<tag>`）を立てる
	- `host-docker`: Docker は使えるが、セッションが Docker ネットワーク上に無い（ホストで動く場合など）。サーバーはホストで動かし、Playwright コンテナから `host.docker.internal` で接続する
	- `local`: Docker が使えない、またはコンテナからサーバーに届かない。この環境の Playwright を使う。Chromium は自動でダウンロードしないので、無いときは表示されるコマンドで手でインストールする
- 以下は `docker` モードの中身と、手で行う場合の注意
	1. 確認したいゲームのディレクトリで dev サーバーを起動する（例: `npm run dev -- --port <PORT> --host <自セッションの IP>`。IP の調べ方は次項。`0.0.0.0` にすると全インターフェースに認証なしで公開される。`up.sh` は自セッションの IP にバインドする）
	2. **エージェントセッション自体が Docker コンテナ内で動いている場合の注意**: QA 用コンテナに `--network host` を指定しても、それは dockerd 側ホストのネットワークを指すのであって、このセッションの `localhost` には届かない
		- 自セッションが属する Docker ネットワークを先に調べる: `hostname` でコンテナIDを取得し、`docker inspect <そのID> --format '{{json .NetworkSettings.Networks}}'` でネットワーク名と自分の IP を確認する
		- QA 用コンテナは `--network host` ではなく、自セッションと同じネットワーク名を指定して起動する: `docker run -d --name <name> --network <自分と同じネットワーク名> mcr.microsoft.com/playwright:<tag> sleep infinity`
		- dev サーバーへは `localhost` ではなく自セッションの IP（例 `http://192.168.x.x:<PORT>`）でアクセスする
	3. ホストのファイルを直接コンテナへ bind mount (`-v`) しない。dockerd が別VM/別マウント名前空間で動いている環境では、bind mount したパスがコンテナ内で空ディレクトリになる（サイレント失敗）。スクリプトの受け渡しや結果の回収は `docker cp` で行う
	4. Playwright イメージにはブラウザ本体のみプリインストールされているため、コンテナ内で `npm install playwright@<バージョン>`（イメージのタグと合わせる）を実行してから使う
	5. Phaser などキャンバス描画のゲームは結果を DOM から読めないため、`page.screenshot()` で撮ったスクリーンショットを `docker cp` で取り出し、目視で確認する（クリア／ゲームオーバー等の判定も同様）
	6. 確認が終わったら QA 用コンテナ（`docker rm -f <name>`）と dev サーバープロセスを必ず後片付けする

### 9.1 別の端末（スマホ等）から遊んで確認する

- ユーザーが別のマシンやスマートフォンで dev サーバーの動作を見たいときは、`scripts/qa/share.sh <game-dir>` で Cloudflare Quick Tunnel を張る（`cloudflared` が必要。アカウント・設定は不要で、実行のたびにランダムな `https://*.trycloudflare.com` の URL が払い出される）
- dev サーバーに認証は無い。URL を知っていれば誰でも開けるため、エージェントが自動で公開せず、ユーザーが望んだときだけ実行して URL を渡す。確認が終わったら `scripts/qa/down.sh <game-dir>` でトンネルと dev サーバーを止める
- ユーザーが自分の端末で、いまのチェックアウトを変えずに、リモートのブランチ（PR）のゲームを共有したいときは `task share:branch [BRANCH=<branch>]`（一時的なワークツリーで `share.sh` を実行する。対話式で、Ctrl-C まで動き続けるので、エージェントは実行せず、ユーザーに案内する）
- 共有せず手元で動かすだけなら `task dev:branch [BRANCH=<branch>] [PORT=<port>]`（同じくブランチを選び、一時的なワークツリーで `pnpm run dev` を実行する。localhost のみ、既定ポート 8080。Ctrl-C でワークツリーを片付ける。これも対話式なので、ユーザーに案内する）
- `.trycloudflare.com` の Host を許可するのは、`share.sh` が起動した dev サーバー（環境変数 `SHARE_TUNNEL=1`。`scaffold/vite/config.dev.mjs` の `server.allowedHosts`）だけ。普通の `npm run dev` で起動済みのサーバーには許可が入っていないので、`share.sh` は使い回さず、空きポートで自分のサーバーを起動する。他のトンネルサービスを使う場合は、そのドメインを許可に足す必要がある

## 10. 開発ワークフロー（Claude Code スキル）

Claude Code を使う場合、2〜9節のゲーム開発フローは `.claude/skills/game-*` と
してスキル化されている。各スキルは `task game:status` 系タスク
（`scripts/game-status.sh`、`docs/spec.md` のフロントマターに進捗を記録）を
使って現在の進捗を追跡するので、次に何をすべきかは基本的に機械的に判断できる。

段階と対応スキル:

| 段階 | スキル | 内容 |
|---|---|---|
| アイデア | `game-idea` | 2 段階。**メモ**: 思いついたアイデアを `docs/ideas.md`（リポジトリ直下。新規ゲームのアイデアの backlog。Inbox → 候補 → 採用済み / 見送り）に一行で足す。**詳細化**: そこから 1 件を取り出し、コンセプト・コアループ・MVP範囲をユーザーと対話して固めて `game-init` に進む（`docs/ideas.md` 以外のファイルはまだ作らない。採用済みへの移動は `game-init` が `feat/<game-dir>` ブランチで行う） |
| 初期化 | `game-init` | `feat/<game-dir>` ブランチを作成し `task newgame` でディレクトリをスキャフォールド（2.2節） |
| プロトタイプ | `game-proto` | spec-lite を書き、使い捨てのプロトタイプ（`src/proto/`）を作って、ユーザーが遊んで直すループを回す。固まった数値・ルールが `game-spec` への入力になる（2.4節。新規ゲームの初版のみ） |
| 仕様 | `game-spec` | `docs/spec.md` を作成・改訂する（2.4節）。仕様変更のたびに呼ばれ、公開後の改訂ならブランチも新規に作る |
| 実装 | `game-impl` | 承認済みの spec.md に対して Phaser.js コードを実装（4節） |
| テスト | `game-test` | Vitest 単体テストをカバレッジ90%以上で追加（4.5節） |
| 品質ゲート | `game-check` | lint/test/coverage/build を通す（6節） |
| コードレビュー | `game-codereview` | `/code-review` 相当のレビュー → 指摘の採否をユーザーが決める → 修正、を指摘が出なくなるまで（最大3周。規模 S の改訂は軽いレベルで最大2周）ループする |
| ビジュアルQA | `game-qa` | Playwright で実ブラウザの描画・操作感を確認（9節） |
| 見た目・UI調整 | `game-polish` | エフェクト、入力へのフィードバック、動線・操作の分かりやすさを改善する。spec→impl→test→check→codereview→qa をループする（ゲームバランスに関わる数値は扱わない） |
| バランス調整 | `game-balance` | 実際に遊んで、仕様通りでも面白くない点を調整する。気に入るまで spec→impl→test→check→codereview→qa→polish をループする |
| 公開 | `game-publish` | 初回は `Taskfile.yml` の `LAB_GAMES`（labs）に登録（トップページ `GAMES` は希望時のみ）し、その変更だけにスコープを絞ったPRを作成する |
| 拡張候補 | `solo:idea` / `solo:prio` | 公開済みゲームの拡張アイデアを backlog のアイテム（`docs/solo/<ID>.md`、状態 `todo`）にする。優先度（P1〜P3）は `solo:prio` で見直す |
| 拡張の詳細化 | `solo:refine` | `todo` のアイテムの方針を対話で決め、受け入れ条件を書いて `ready` にする。ゲームのアイテムには、コアループへの効き方・変えないもの・spec の置き場所・`modules` を書く |
| 拡張の実装 | `solo:impl` / `solo:loop` | `ready` のアイテムを `solo/<ID>` ブランチで実装し、PR を開く。`solo:loop` は対話なしで続けて流し、未マージの PR があるモジュール（ゲーム）は避ける。マージはしない（`.solo/config.toml` の `merge = "never"`） |
| 拡張の実装（対話） | `game-item` | `ready` のアイテムを 1 件、`solo/<ID>` ブランチで game-\* の工程（spec の承認・QA・polish を含む）に通す。`game-publish` がアイテムを `done` にする。手触りが大事な拡張向け。PR が開くまでは `solo:loop` を回さない |
| テストプレイ・マージ | `game-playtest` | 開いている PR を選び、dev サーバをトンネルで公開（9.1節）してユーザーが遊ぶ。OK なら CI を確認して squash マージ、注文があれば同じ PR のブランチに反映して繰り返す。PR 本文に残った「未対応の指摘」などは、残すものをマージ前に backlog のアイテムにする。マージ後は、開いている次の PR へ続けられる |
| Title・デモ | `game-title` | 公開済みゲームに Title（名前・START。操作は 4.7 節のとおり文でなくデモや絵で見せる）とデモ（背景でボットが遊ぶ・縮小盤面の再生）を足す。方式の選択（簡略描画 / 本物のゲームを背景で動かす / デモ無し）、最低画面の配置表、ボット、変えないものを対話で固める（ファイルは作らない）。常に presentation-only。合意後は `game-spec` の公開後改訂から spec→…→publish を通す。部品と型は `shared/title-demo/README.md` |

- 迷ったら `game-next` を実行するだけでよい。現在どのゲームのどの段階が未完了
  かを自動判定し（`task game:detect` / `task game:next`）、該当スキルへ自動で
  進む。全段階が完了した（公開済みの）ゲームでは、`solo:refine`（backlog の
  アイテムを詰める）、`solo:impl` / `solo:loop`（PR を開く）、`game-playtest`
  （開いている PR を遊んでマージ）、`game-title`（Title・デモが無いとき）、
  `solo:idea`（アイデアを足す）、`game-balance`（再調整）を案内する
- 時間のあるとき（対話）とトークンのあるとき（実行）を分けられる。時間のある
  ときに `solo:refine` でアイテムを `ready` にし、`deskil solo publish` で
  `main` に反映する。トークンのあるときに `solo:loop` で PR にし、あとで
  `game-playtest` で遊んでマージする
- 段階の間では止まらない。各スキルは完了時に `game-next` へ戻り、ユーザーの
  承認・判断が要る箇所（spec の承認、codereview の採否、polish/balance の
  選択、publish の確認など）か、段階が失敗して `done` にならなかったときだけ
  止まる。承認に答えれば続きから自動で再開する
- 複数ゲームを並行して進めている場合、`game-next` はカレントブランチ名
  （`feat/<game-dir>` など。2.2節）を最優先の手がかりに対象ゲームを判定する
- 全ゲームの進捗一覧は `task game:dashboard` で確認できる
- backlog は 1 件 1 ファイル（`docs/solo/<ID>.md`）で、`deskil solo` で扱う
  （一覧は `deskil solo list --module <game-dir>`、件数は `deskil solo stats`）。
  アイテムには、触るゲーム・共有パッケージを `modules` にすべて書く（ゲーム以外は
  `repo`）。`shared/` を変えるアイテムは、使うゲームも並べる。新しいゲームを
  足したら、`.solo/config.toml` に `[modules.<game-dir>]` を追加する
- 見た目だけの拡張（演出・UI・結果画面。ルールやゲーム性の数値を変えない）
  では、QA 後の polish・balance・PR 作成の確認を 1 回の質問にまとめてよい
  （`game-polish`「Presentation-only revisions」）
- 既存の挙動を文章にするだけの spec 改訂（codereview の「spec (clarify)」
  など、コードの変更が要らないもの）は、QA 以降の段階だけを戻す
  （`game-spec`「Clarification-only revisions」）
- 後から追加された段階（`codereview` / `polish` / `proto`）のキーを持たない既存ゲームは、
  その段階をスキップ扱いにする。次に `game-spec` で改訂したときにキーが
  追加され、以降はその段階も通る
- 各スキルは段階を完了する前に `game-review STAGE=<段階>` でレビューする。
  全段階のレビュー観点は `game-review` に集約されており（チェックリストは段階ごとのファイル `stages/<段階>.md`。その段階の分だけ読む）、「次の段階が推測
  なしに着手できるか」を基準にする
	- spec / impl / test は成果物を次段階が直接使うため、会話の文脈を持たない
	  サブエージェントがレビューする（spec は「この spec（spec.md とリンク先）
	  だけで実装できるか」の実装者ドライラン）
	- それ以外の段階はチェックリストによるセルフレビュー
	- 指摘は blocker / should / nit に分け、段階を止めるのは blocker のみ。
	  ユーザーへの質問は 1 回にまとめ、レビューの往復は最大 2 回とする

### ワークツリー上のセッションでの注意

Claude Code をワークツリー（`--worktree`）で動かすと、git の操作が「ワークツリーの外に出ないと確認できる形」でないと拒否される。スキルの手順は次の形で書く。

- ブランチは `main` ではなく **`origin/main` から切る**（`git fetch origin && git checkout -b <branch> origin/main`）。ワークツリーでは `main` が別の場所で使われていて `git checkout main` が失敗することがあり、ローカルの `main` は古いこともある
- 複数の状態更新は、変数やループを含むコマンドを書かず、タスクかスクリプトにまとめる（下流の段階をまとめて戻す `task game:reset PACKAGE=<game-dir> [FROM=qa]` など）
- コマンドの引数や here-doc に `git` を含む長い文章を渡すと拒否されることがある。文章のあるファイルは `Write` / `Edit` で作り、コマンドは短く分けて実行する
- 変数・ループ・サブシェル・`$(...)` を含むコマンドは拒否される。複数の手順は、`Write` でスクリプトを作って 1 コマンド（`node <script>`、`python3 <script>`）で実行するか、単純なコマンドを順に実行する
- `for`・`$(...)`・heredoc（`cat >> file <<'EOF'`）・`cd X && ...` を書こうとしたら、書く前に `Write` でスクリプトやファイルを作る（拒否の再発が多いため、コマンドを書き始める前に確認する）

以上。
