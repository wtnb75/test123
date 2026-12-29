# scene

Scene の出入りをそろえる共有パッケージです（ゲームではありません。公開の一覧には出ません）。Phaser を読み込みません。

## SceneExit

Scene を出るのは 1 回だけにします。同じフレームに入力が 2 つ来ると（Enter とボタンを離す操作など）、Scene の開始が 2 つ積まれて、両方が動いてしまうためです。

```ts
import { SceneExit } from 'scene';

// Scene.create: a new one each time (Scene instances are reused)
this.exit = new SceneExit(this);

this.exit.to('Result', { score }); // later calls do nothing
this.exit.leaving; // true once it has been called
```

データを省くと `{}` を渡します（Phaser は、データが無いと前回の開始データを残すため）。

使うゲームは `package.json` に `"scene": "workspace:*"` と宣言する。
