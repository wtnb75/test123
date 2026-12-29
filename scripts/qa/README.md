# scripts/qa — ブラウザ QA の共通ヘルパー

AGENTS.md 9節（Playwright でヘッドレスブラウザ確認）の手順をスクリプト化したもの。
`game-qa`（と `game-polish`・`game-balance` の画面確認）から使う。

```bash
scripts/qa/up.sh <game-dir> [port] [--shared]           # dev サーバー（--shared なら公開と同じ共有ビルドをサブパスで配信）+ ブラウザ（下の実行モード）
scripts/qa/run.sh <game-dir> <script.mjs> <out-dir> [extra files…]   # シナリオを実行して画面を <out-dir> に回収
scripts/qa/down.sh <game-dir>                           # このチェックアウトの（あれば）コンテナ・dev サーバー・トンネルを片付ける（QA が失敗しても必ず）
scripts/qa/share.sh <game-dir> [port]                   # dev サーバーを Cloudflare Quick Tunnel で公開し、URL を出す（別の端末で遊ぶ用）
```

## 実行モード

`up.sh` が環境を調べて自動で選び、`mode: <名前> (<理由>)` を表示する。`run.sh` / `down.sh` は状態ファイルに記録したモードに従うので、引数はどれも同じ。

| モード | 選ばれる条件 | サーバー | ブラウザ |
|---|---|---|---|
| `docker` | 自セッションの Docker ネットワークと IP が分かる（コンテナ内のセッション） | 自セッションの IP | 同じネットワークの Playwright コンテナ |
| `host-docker` | 分からないが Docker が応答する（ホストで動くセッションなど） | ホストの `127.0.0.1`（Linux は bridge のゲートウェイ） | Playwright コンテナ（`host.docker.internal` で接続） |
| `local` | Docker が無い・応答しない、またはコンテナからサーバーに届かない | `127.0.0.1` | この環境の Playwright |

- `local` では Chromium を自動でダウンロードしない。無いときは `up.sh` が表示する `npx playwright@<版> install chromium` を一度だけ手で実行する
- システムライブラリが足りず Chromium が起動しない環境では、`local` は使えない（Docker を使えるセッションか、Playwright のイメージの中で実行する）
- 以下で「コンテナ」とあるのは `docker` / `host-docker` モードの場合。`local` モードの作業場所は状態ディレクトリの `<game-dir>-work/`

| ファイル | 役割 |
|---|---|
| `up.sh` | 実行モードを選び、dev サーバーを空きポート（5191 から順。`<port>` を指定したらそのポートで、使用中ならエラー）で起動し（全インターフェースには公開しない）、ブラウザ側に `playwright` を用意する。モード、接続先 URL、UTC 日付を表示する。`--shared` では、そのゲームを `SHARED_VENDOR=1` でビルドして `output/` と同じ並び（`<repo>/<game>/` と `<repo>/vendor/`）にし、`/<repo>/<game>/` で静的配信する |
| `run.sh` | スクリプトと追加ファイルを作業場所（コンテナへは `docker cp`、`local` はコピー）に置いて実行し、画面を回収する（実行のたびに空にする） |
| `serve.mjs` | `--shared` の静的配信（`node` のみ。Playwright の新しいイメージには `python3` が無い） |
| `check-browser.mjs` | `local` モードで Chromium が起動できるかを、サーバーを起動する前に確かめる |
| `down.sh` | このチェックアウトが記録した、そのゲームのコンテナの削除とサーバー・トンネルの停止（dev サーバーも `--shared` の静的サーバーも `share.sh` のトンネルも）。残っていればエラーにする。`<port>` を足すと、そのポートの QA サーバー・トンネルも止める（状態を失ったとき用。他の実行のものも止まる） |
| `share.sh` | `cloudflared tunnel --url` で dev サーバーを `https://*.trycloudflare.com` に公開し、URL を最後の行に出す。`127.0.0.1` で dev サーバーを起動する（ポートの選び方は `up.sh` と同じ）。このチェックアウトで `share.sh` が起動したサーバーが残っていれば使い回す。`cloudflared` が無ければエラーで止まる |
| `lib.mjs` | シナリオ用ヘルパー（`launch` / `newPage` / `shot` / `burst` / `tap` / `setHidden` / `waitForQa` / `fps` / `report`） |
| `test-isolation.sh` | 並行実行で衝突しないことのテスト（docker・npm・cloudflared をスタブにする。`bash scripts/qa/test-isolation.sh`。Linux と macOS で動く。macOS は `lsof` が必要） |
| `title-viewports.mjs` | Title を、スマホ・PC の画面サイズ（iPhone SE の Safari の縦 375 × 550・横 667 × 310 を含む）に順に切り替えて撮り、`window.__qa.demoVisible` を確かめる。サイズごとの期待値は JSON（`title-cases.json`）で渡せる。既定は 1 つのページを順にリサイズする。Title の開始時に画面サイズを決めるゲーム（absorb）は、ケースに `"fresh": true` を付けると、そのサイズで開いた新しいページで撮る。`__qa` の形は `shared/title-demo/README.md` |
| `title-start.mjs` | Title の標準シナリオ。長く待ってから Enter・Space・クリックで START し、Title を抜けたこと、1 秒後の `__qa`（ゲームが最初から始まるか）を確かめる。`cycle` を付けると、デモの幕が閉じて走りが作り直される様子も撮る。設定は JSON（`title-start.json`）で渡せる |
| `stage.mjs` | 共有部品 `dev-stage` を使うゲームのステージ指定の確認（dev のみ）。`?stage=999` が最大ステージに丸まることから最大ステージを読み、`__qa.gotoStage(n)` で n ステージへ移れることと 999 の丸め、`?stage=2` の START、`?stage=0` が無視されてステージ 1 から始まることを確かめる。読み取りは `__qa.stage`（moleroll・match3）または `__qa.state.stage`（stepup） |
| `look.mjs` | どのゲームにも使える「見た目の全体像」。スマホ縦（390 × 844）・SE（375 × 550）・PC（1280 × 720）で、読み込み → Enter → 中央クリック → Space → 中央クリック → 下寄りクリックと進めて、各段の画面を横に並べた 1 枚（`montage_phone.png` / `montage_se.png` / `montage_pc.png`）にする。AGENTS.md 4.6 の画面構成の確認の入口（結果画面や選択後の画面には届かないことがある。そのときは個別のシナリオで撮る） |
| `smoke.mjs` | どのゲームにも使える最小の確認（デスクトップとスマホ、フレームレート、中央を1回タップ、コンソールエラーと 4xx/5xx のリクエスト）。失敗時は原因のリクエストを表示する |

## 共有ビルド（公開と同じ形）の確認

公開されるのは `SHARED_VENDOR=1` のビルド（Phaser を含めず、import map で `../vendor/` から読む）で、サブパスの下で配信される。dev サーバーでは動いても、アセットのパスや vendor の欠落はここでしか見えない。

```bash
scripts/qa/up.sh <game-dir> --shared
scripts/qa/run.sh <game-dir> scripts/qa/smoke.mjs <out-dir>
scripts/qa/down.sh <game-dir>
```

全ゲームを作る `task build`（`output/`、CI が行う）は、ここでは動かさない。

## 別の端末（スマホ等）で遊ぶ

```bash
scripts/qa/share.sh <game-dir> [port]   # 最後の行の https://….trycloudflare.com をスマホ等で開く
scripts/qa/down.sh <game-dir>          # 終わったら必ず止める
```

- `cloudflared` を事前に入れておく（アカウント不要）。URL は実行のたびに変わる
- `qrencode` があれば、URL の QR コードも標準エラーに表示する（スマホのカメラで読み取って開く）。無ければ URL だけを出す
- dev サーバーに認証は無く、URL を知る人は誰でも開ける。短時間だけ公開し、URL は見せたい相手にだけ渡す
- `.trycloudflare.com` の Host を許可するのは、`share.sh` が環境変数 `SHARE_TUNNEL=1` で起動した dev サーバーだけ（`scaffold/vite/config.dev.mjs`）。そのため、普通の `npm run dev` や `up.sh` で起動済みのサーバーは使い回さない（ポートを省略すれば、別の空きポートで起動する）。他のサービスのドメインを使うときは許可に足す
- ログは状態ディレクトリ（下記）に出る
- 発行された URL は、出力から数秒おいてから開く。直後に名前を引くと、その環境では 40 秒以上引けない状態が続くことがある（`curl` で即座に確認しない。8 秒待てば 200 になった）
- ビルド成果物（`--shared`）の公開は対象外。`up.sh --shared` はコンテナ内の QA 用

## 並行実行

別のゲーム、または別のチェックアウト（worktree）の QA は、同時に動かせる。

- コンテナ名（`<game-dir>-qa-<key>`）と状態ファイルの置き場所は、`hostname` とリポジトリの場所から作る `<key>` で分かれる。引数は増えない
- ポートは指定しない。`up.sh` / `share.sh` が空きを選び、出力に表示する
- 同じチェックアウトで同じゲームを同時に QA することはできない（`up.sh` の再実行は、前のサーバーを止めて起動し直す）

## 状態ファイルの置き場所

`up.sh` / `run.sh` / `down.sh` / `share.sh` が受け渡す状態（`<game-dir>.env`、`<game-dir>.share.env`、サーバーのログ、`--shared` のサイト）は
`${TMPDIR:-/tmp}/qa-<uid>/<key>/` に置く（共通処理は `_state.sh`）。

- 0700 で作成し、シンボリックリンクや他ユーザー所有のディレクトリなら使わずに止まる（予測可能な `/tmp/qa-<game>.env` を他のユーザーに先回りされないため）
- `.env` は `source` せず、`MODE` / `BASE_URL` / `CONTAINER` / `PORT` / `SERVER_PID` / `TUNNEL_PID` だけを検証して読む。書き換えられていても何も実行されない
- `<game-dir>` は `[A-Za-z0-9._-]`（先頭にドットを付けない）のみ、`port` は数字のみ

## シナリオを書くときのルール（どれも一度は QA を無駄にした）

- **Playwright のクロック（`page.clock.*`）を使わない**: ゲーム内の時間が実時間より遅れる。日付で内容が決まるゲームは、コンテナの UTC 日付（`up.sh` が表示）に合わせて期待値を作る。
- **ページは1つずつ**: 複数ページを同時に開くとソフトウェア GPU を奪い合い、どれも大きく遅れる。次のシナリオの前に `page.context().close()` する。
- **時間ではなく状態を待つ**: 固定の `sleep` のあとにクリックすると、ステージクリアの一時停止中に当たって無視される。開発ビルドでゲームが `window.__qa`（`{ phase, stage, timeLeft }` のような読み取り専用の状態）を出していれば `waitForQa(page, () => window.__qa?.phase === 'clear')` で待つ。出していなければ、画面で確認してから操作する。
- `fps` が 60 を大きく下回るときは、ゲームではなくハーネスを疑う（上の2点）。
- ホストのパスを `-v` でコンテナにマウントしない（空ディレクトリになる）。受け渡しは `docker cp`（`run.sh` がやる）。

## ゲーム側の約束（任意）

開発ビルドだけ `window.__qa` に状態を出すと、シナリオが堅くなる。本番ビルドには出さない。

```ts
if (import.meta.env.DEV) (window as unknown as { __qa: unknown }).__qa = { /* 読み取り用の getter */ };
```
