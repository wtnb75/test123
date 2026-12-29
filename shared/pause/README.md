# pause

時間で進むゲームの自動一時停止の状態を、ゲームに依存しない形でそろえる共有パッケージです（ゲームではありません。公開の一覧には出ません）。

- 状態は Phaser に依存しない純粋なクラス `PauseState`（`absorb` の実装を切り出したもの）。Scene への結線 `bindPauseTriggers` と幕の表示 `createPauseOverlay` は `src/scene.ts` にあり、Phaser は型だけを使う。
- 停止のきっかけ（ページが見えなくなった・ウィンドウがフォーカスを失った）で止まり、戻っても勝手には動き出さない。再開はプレイヤーの操作（停止の後に押し直した再開キー、またはクリック・タップ）だけ。
- 各ゲームの Scene に置くのは、再開の操作の受け方（どのキー・指を捨てるか）と、停止が始まったときに飛行中の入力や揺れを片付ける処理だけ。

## 約束

| 項目 | 内容 |
|---|---|
| 停止のきっかけ | `trigger()`。`HIDDEN` と `BLUR` のどちらが先でも、両方でも 1 回の停止。次の `frame()` から止まる |
| 再開 | 停止中に押し下げた再開キー（`acceptKeyDown(code, false)`）か、`acceptPointerDown()`。自動リピート（`repeat: true`）と、停止のきっかけより前（同じフレームを含む）に届いた操作では再開しない |
| 再開に使った操作 | ゲームに渡さない（`acceptKeyDown` も `acceptPointerDown` も `false` を返す。`true` はゲームが扱ってよい操作） |
| 時間 | `frame(deltaMs)` が、そのフレームで進める秒数を返す。停止中は 0、それ以外は `maxDt` で切り詰めた delta（再開したフレームも） |

## 使い方

```ts
import { bindPauseTriggers, createPauseOverlay, PauseState } from 'pause';

const pause = new PauseState({ maxDt: 0.05, resumeKeyCodes: [32, 88, 13] }); // both optional

// Scene.create: stop on the game's hidden / blur events (removed on scene shutdown)
bindPauseTriggers(this, pause);
// hidden veil with a title and a hint; fixed to the screen, shown by the scene
const veil = createPauseOverlay(this, {
    width, height, dimAlpha: 0.6, depth: 80,
    title: { x: width / 2, y: height / 2 - 30, text: 'PAUSED', style: { fontSize: '40px' } },
    hint: { x: width / 2, y: height / 2 + 20, text: 'タップで再開', style: { fontSize: '18px' } },
});

// keydown: act only when the game may handle the key
if (pause.acceptKeyDown(event.keyCode, event.repeat)) doAction();
// pointerdown: return when the pause takes the tap
if (!pause.acceptPointerDown()) return;

// Scene.update
const dt = pause.frame(delta); // seconds; 0 while paused
veil.setVisible(pause.isPaused);
if (pause.pausedThisFrame) dropInputInFlight();
if (pause.isPaused) return;
```

使うゲームは `package.json` に `"pause": "workspace:*"` と宣言する。

## API

- `new PauseState({ maxDt?, resumeKeyCodes? })` — 既定は `maxDt = 0.05`（秒）、`resumeKeyCodes = [32, 88, 13]`（Space・X・Enter）。
- `trigger()` / `acceptKeyDown(keyCode, repeat)` / `acceptPointerDown()`（どちらも、ゲームが扱ってよいときに `true`） / `frame(deltaMs)`
- `bindPauseTriggers(scene, pause)` — `hidden` と `blur` で `pause.trigger()` を呼び、Scene の `shutdown` で外す。`create()` のたびに 1 回呼ぶ。
- `createPauseOverlay(scene, { width, height, dimAlpha, depth, title, hint })` — 黒い幕と 2 行の文字（中心が `x`・`y`）をまとめた `Container`。非表示で、画面に固定（`setScrollFactor(0)`）。
- `isPaused` — 停止中か。`pausedThisFrame` — 停止が始まったフレームだけ `true`（飛行中の入力を捨てるのに使う）。`takesInput` — 入力が一時停止に取られる状態か（停止中、または停止のきっかけを受けてから次の `frame()` まで）。
