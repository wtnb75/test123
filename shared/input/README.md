# input

入力の受け付けを、ゲームに依存しない形でそろえる共有パッケージです（ゲームではありません。公開の一覧には出ません）。Phaser にも `shared/pause` にも依存しません。

## FreshPressGate

一時停止をまたいで押し続けたキーを、**押し直すまで無視**します。ブラウザは再開後も、押し続けたキーの自動リピート（`repeat: true`）を送るので、キーは押下扱いに戻ります。

| 場面 | `isHeld(key)` |
|---|---|
| まだ一度も一時停止していない | `key.isDown` のまま（Scene をまたいで押し続けたキーも効く） |
| 一時停止の前から押し続けている | `false`。自動リピートが届いても同じ |
| 一時停止が始まった後に新しく押した（停止中を含む） | `key.isDown` |

```ts
import { FreshPressGate } from 'input';

// Scene.create: a new gate each time (Scene instances are reused)
this.gate = new FreshPressGate();
this.input.keyboard!.on('keydown', this.noteKey, this); // remove it on shutdown
// noteKey: this.gate.noteKeyDown(event.keyCode, event.repeat)

// when a pause begins, next to resetKeys()
this.gate.requireFreshPress();

// read a movement key
const left = this.gate.isHeld(this.cursors.left);
```

## 結果画面の入力ガード

結果画面に入ってから `RESULT_INPUT_MS`（500 ms）の間は、ボタン・タップ・キーを受け付けません（終わりの瞬間の連打で、結果を読む前に次へ進まないため）。

`resultInputReady(経過ミリ秒)` は、499 ms では `false`、500 ms 以上で `true` です。経過の測り方（Scene の `update` の `delta`・ゲームループの時計・`performance.now`）は、ゲームごとに決めます。Scene の時計 `this.time.now` は `create()` の時点では古いので、起点にしません。

## キーのハンドラ

Scene への結線です。どちらも、Scene の `shutdown` でリスナーを外します。

```ts
import { onKeyDown, onKeyPress } from 'input';

onKeyDown(this, (key) => this.onKey(key));
onKeyPress(this, ['ENTER', 'SPACE'], () => this.start());
```

`onKeyDown(scene, handler, options?)` は、`keydown` を受けて、キーの名前（と元のイベント）を渡します。次の入力は無視します。

- Phaser が同じイベントをもう一度配ったもの（1 フレームに複数のキーが来ると起きる）
- Ctrl / Alt / Meta との組み合わせ
- 自動リピート（`{ allowRepeat: true }` で受ける）
- IME の変換を確定する Enter / Space

キーの名前は `event.key` です。IME がオンで `Process` が来たときは、文字・Enter・Space・Escape・Backspace・矢印を `event.code` から求めます。

`{ raw: true }` は、`event.key` をそのまま渡します。変換中はどのキーも無視し、再配信は除きません（shogello の挙動）。

`onKeyPress(scene, keys, handler)` は、`keydown-<キー>`（Phaser のキー名）を受けます。無視するのは自動リピートだけです。

使うゲームは `package.json` に `"input": "workspace:*"` と宣言する。
