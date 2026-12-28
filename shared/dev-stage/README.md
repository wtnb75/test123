# dev-stage

開発ビルドだけでステージを指定する共通の解釈です（ゲームではありません。公開の一覧には出ません）。Phaser に依存しません。

## 約束

- `?stage=N` は開発ビルド（`import.meta.env.DEV`）だけで有効。Title の START のたびに読み、そのステージから始める。本番ビルドは `?stage=` を無視する。
- プレイ中は `window.__qa.gotoStage(n)` で同じ解釈のステージへ移る。開発ビルドだけに出す。
- 1 未満の値・数値でない値・整数でない値は無視する。最大ステージを超える値は最大ステージにする。
- 数値は `Number()` で解釈する（前後の空白は無視、数値文字列も可）。`Infinity` や `NaN` は数値でない値として無視する。
- 最大ステージが 1 未満・整数でないときは、どの値も無視する。

## API

- `stageFromQuery(search, maxStage): number | null` — URL の検索文字列（`window.location.search`）の `stage` パラメータを解釈して、1〜`maxStage` の整数を返す。無い・無効な値は `null`。
- `resolveStage(value, maxStage): number | null` — `__qa.gotoStage(n)` などの値と同じ解釈で 1〜`maxStage` の整数を返す。無効な値は `null`。

## 使い方

Title の START で、開発ビルドだけクエリを読み、有効ならそのステージを Game に渡す。

```ts
import { stageFromQuery } from 'dev-stage';

// 例: STAGE_COUNT = STAGES.length
if (import.meta.env.DEV) {
    const stage = stageFromQuery(window.location.search, STAGE_COUNT);
    if (stage !== null) {
        this.exit.to('Game', { stage });
        return;
    }
}
this.exit.to('Game');
```

Game の `window.__qa` に、開発ビルドだけ `gotoStage` を足す（処理は `if (import.meta.env.DEV)` の中に直接書き、本番の bundle に残さない）。

```ts
import { resolveStage } from 'dev-stage';

if (import.meta.env.DEV) {
    // 既存の __qa の読み取り値は変えず、gotoStage だけを足す
    Object.defineProperty(window, '__qa', {
        configurable: true,
        get: () => ({
            scene: 'Game',
            stage: this.stage,
            gotoStage: (n: unknown) => {
                const stage = resolveStage(n, STAGE_COUNT);
                if (stage !== null) this.scene.restart({ stage });
            },
        }),
    });
}
```

`?stage=` は START のときだけ読み、Result の「もう一度」やステージクリア後の自動遷移では読まない。`gotoStage` はゲームの現在のステージを問わず、有効な値ならそのステージを新しく始める。

## 確認

- 開発ビルド: `?stage=N` を付けて START するとステージ N から始まり、`__qa.gotoStage(n)` でステージ n に移る（`scripts/qa/stage.mjs`）。
- 本番ビルド: `rg -c '__qa|gotoStage' <game>/dist*/assets` が何も出さず、`?stage=` を付けてもステージ 1 のまま。
