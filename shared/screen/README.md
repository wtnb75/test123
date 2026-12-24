# screen

画面の大きさの計算を、ゲームに依存しない形でそろえる共有パッケージです（ゲームではありません。公開の一覧には出ません）。Phaser に依存しません。

## API

- `portraitSize(viewWidth, viewHeight, { width, minHeight, maxHeight })` — 縦向きの論理サイズ。幅は固定で、高さは画面の縦横比に合わせて下限・上限に収める。画面の大きさが分からない（どちらかが 0 以下か数値でない）ときは下限の高さ。
- `fitScale(viewWidth, viewHeight, size)` — Phaser の `Scale.FIT` がかける倍率。
- `createRotatePrompt({ threshold, realFontPx, maxFontPx })` — 「画面を縦にしてください」の案内の計算を返す。
  - `rotatePromptScale(viewWidth, viewHeight, size)` — 横長で倍率が `threshold` 未満なら、その倍率。それ以外は `null`。
  - `promptFontSize(scale)` — 画面上で約 `realFontPx` になる論理フォントサイズ（上限 `maxFontPx`。`scale` が 0 以下なら上限）。

## 使い方

各ゲームの `logic/screen.ts` で定数を渡して出し直し、ゲームの他のコードはそこから import する。案内の文言と折り返しはゲームごとに持つ。

```ts
import { createRotatePrompt, portraitSize, type ScreenSize } from 'screen';

export const computeScreenSize = (viewWidth: number, viewHeight: number): ScreenSize =>
    portraitSize(viewWidth, viewHeight, { width: SCREEN_WIDTH, minHeight: SCREEN_HEIGHT_MIN, maxHeight: SCREEN_HEIGHT_MAX });
export const { rotatePromptScale, promptFontSize } = createRotatePrompt({
    threshold: ROTATE_PROMPT_SCALE,
    realFontPx: PROMPT_REAL_FONT_SIZE,
    maxFontPx: PROMPT_MAX_FONT_SIZE
});
```

使うゲームは `package.json` に `"screen": "workspace:*"` と宣言する。
