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

使うゲームは `package.json` に `"input": "workspace:*"` と宣言する。
