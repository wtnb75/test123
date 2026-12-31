# shared/ の設計の基準

`shared/<name>` は、複数のゲームが使う、ゲーム以外の共有パッケージです。登録と使い方の約束（`pnpm-workspace.yaml`・`workspace:*`・テスト）は `AGENTS.md` の 2.1 節にあります。ここには、何をどこまで共有にするかの基準を書きます。

## 基準

1. 置き場は関心事で決める（近いパッケージに足さない）。
2. 共有するのは、2 本以上が同じ挙動を求めるものだけ。
3. 判定は Phaser に依存しない形にする。Scene への結線は同じパッケージの `scene.ts` に置いてよく、Phaser は型だけを読む。
4. API の時間はミリ秒。
5. 省略できる引数はオプションのオブジェクトで渡す。

基準は、新設・変更する API に適用します。今あるコードの違反は、直さず下の「既存の例外」に載せます。

## 非目標

- 独自の枠組みにしない。
- 写しを全部なくすことは目指さない。
- 先回りの API を作らない。

## 関心事の割り当て

| パッケージ | 受け持つ関心事 |
|---|---|
| [`best-store`](best-store/README.md) | ベスト記録 |
| [`screen`](screen/README.md) | 画面の大きさ |
| [`pause`](pause/README.md) | 一時停止（再開の操作を含む） |
| [`input`](input/README.md) | 入力の受け付け（キー、押し直し、結果画面の入力ガード） |
| [`scene`](scene/README.md) | Scene の出入り |
| [`title-demo`](title-demo/README.md) | Title のデモと開始の受け付け |
| [`game-list-link`](game-list-link/README.md) | Title の「← ゲーム一覧」のリンク |
| [`dev-stage`](dev-stage/README.md) | 開発ビルドの段階選択 |
| [`gesture-guide`](gesture-guide/README.md) | 操作の案内（手の絵、タップと左右ドラッグの誘導） |
| [`progress`](progress/README.md) | 到達した最高のレベル・ステージの番号 |

## 既存の例外

| 場所 | 合わない基準 |
|---|---|
| `pause` の `PauseState`: `maxDt` と `frame()` の戻り値が秒（`frame()` の引数はミリ秒） | 4（時間はミリ秒） |
| `game-list-link` の `showGameListLink(scene, doc)`: `doc` が位置引数 | 5（省略できる引数はオプション） |
| `best-store` の `bestKey(game, mode?)`: `mode` が位置引数 | 5 |
| `best-store` の `localDateString(now?)`: `now` が位置引数 | 5 |
