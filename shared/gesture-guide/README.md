# gesture-guide

操作の案内を描く共有パッケージです（ゲームではありません。公開の一覧には出ません）。いまは手の絵と、タップ・左右ドラッグの誘導を持ちます。

- 手の形（部品・縁取り・影・色）は Phaser に依存しないデータ（`src/hand.ts`）、Phaser での描画は `src/scene.ts`（Phaser は型だけ使う）。`src/index.ts` が入口。
- 形は `marumatch` の手（人差し指・他の指 2 本・親指・手のひらの角丸の部品を、縁取り → 塗りの順に描く）を写したもの。部品は重ねて 1 つの手の形に見せる。
- 指先が描画の原点で、向きと大きさを指定できる。
- ゲームごとの写し（`pushline` の `createFinger`、`flipbreak` の `addFinger`）はこれに置き換えた。`marumatch`・`matchello`・`bouncewave`・`first-game` の指はまだ自前のものを持つ。

## タップと左右ドラッグの誘導

- 動き・表示時間・フェード・操作で消す・停止中は時間を進めない、の判定は Phaser に依存しない `src/guide.ts`（`GestureGuide` / `guideFrameAt` / `guideMarks`）。Scene への結線は `src/scene.ts` の `createGestureGuideView`（Phaser は型だけ使う）。
- 1 周期はドラッグを示す `dragMs`（指が左右に往復する）と、タップを示す `tapMs`（指が押し込まれ、輪が広がって薄れる）。`tapPeriodMs` を `tapMs` より短くすると、タップ phase の中でその間隔ごとに複数回タップする。
- `showMs` が経つと消える。`fadeMs` を指定すると `showMs` の最後で直線的に薄れる。`dismissOnAction`（既定 `true`）では `act()` で即座に消える。
- `advance(dtMs, active)` は `active` が `false` の間は時間を進めない（一時停止や、プレイが止まっている間）。
- 形と位置は `guideMarks(frame, cx, cy, params)` が純粋な図形リスト（線・三角形・輪・手）で返す。手は `addHand` で描き、指先が指の位置に来る。手の向きは `style.finger.angle`（既定 0）。
- ゲームごとの数値は `GuideParams` で渡す（タイミング、`GuideGeometry`、`GuideStyle`）。`moleroam` と `minoclimb` は同じ部品を別の設定で使う。
- 初回だけ出す記録は持たない（`moleroam` と `minoclimb` は毎回出す）。

## 使い方

使うゲームは `package.json` に `"gesture-guide": "workspace:*"` と宣言する。

```ts
import { addHand } from 'gesture-guide';

// 指先を (x, y) に向け、手を下へ 32 px（= 4 × size）伸ばす
const finger = addHand(this, 8).setPosition(x, y).setDepth(depth);
// 手を左へ向ける（手は右へ伸びる）
const pointing = addHand(this, 12, { angle: -Math.PI / 2 });
```

```ts
import { GestureGuide, createGestureGuideView, type GuideParams } from 'gesture-guide';

const params: GuideParams = {
    timing: { dragMs: 1200, tapMs: 1200, showMs: 6000, dismissOnAction: true },
    geometry: { slideHalf: 60, trackHalf: 90, ringMin: 26, ringMax: 64 },
    style: {
        pressDepth: 4,
        finger: { size: 14, angle: -Math.PI / 2, ring: 24, ringWidth: 4, ringAlpha: 0.85 },
        track: { width: 5, alpha: 0.6, arrowAlpha: 0.8, arrowHead: 16, arrowHalf: 11 },
        tapRingWidth: 5,
        tapRingAlpha: 0.8,
    },
};
const guide = new GestureGuide(params);
const view = createGestureGuideView(this, params, { depth: 62, fixed: true });

// Scene.update（dtMs はこのフレームの経過ミリ秒）
guide.advance(dtMs);
view.draw(guide, viewW / 2, viewH * 0.7);
// プレイヤーが操作したら
guide.act();
```

## API

### 手

```ts
interface HandOptions {
    angle?: number;     // 手の向き（ラジアン、時計回り）。0 は指先から下へ伸びる（既定）
    color?: number;     // 手の塗り（既定 0xffffff）
    outline?: number;   // 縁取りの色（既定 0x020617）
    shadow?: boolean;   // 暗い影を後ろに描くか（既定 true）
}

function addHand(scene: Scene, size: number, options?: HandOptions): GameObjects.Container;
```

- `size`: 手の大きさ。手は指先から下へ `size × HAND_LENGTH_RATIO`（4）の長さ、横は約 2.9 × `size` の幅になり、外接矩形は 4.3 × `size` に収まる（`handBounds(size)`）。以前の指の「先端の半径」と同じ値が渡せる。
- 戻り値は `Container`。原点が指先で、`setPosition` で対象を指す位置に置く。`setRotation` / `setAlpha` / `setScale` / `setVisible` / `setDepth` はそのまま使える。
- 形のデータだけを使うときは `HAND_PARTS`（`{ x, y, width, height, radius }` の配列。設計単位で、指先が (0, 0)、手は +y へ `HAND_DESIGN_LENGTH` = 108）、`HAND_OUTLINE`（縁取りの太さ、4）、`HAND_DESIGN_LENGTH`、`HAND_LENGTH_RATIO`、`handScale(size)`、`handBounds(size)`、色の定数を公開する。
- 影（`HAND_SHADOW_*`）は手の右下へ `size × 0.28` / `size × 0.32` ずらして描く。縁取りは部品を `HAND_OUTLINE` だけ大きく描いてから塗りを重ねる。

### 誘導

- `GuideParams`: `timing`（`dragMs`, `tapMs`, `tapPeriodMs?`, `showMs`, `fadeMs?`, `dismissOnAction?`, `maxAlpha?`）、`geometry`（`slideHalf`, `trackHalf`, `ringMin`, `ringMax`）、`style`（`pressDepth`, `finger`, `track`, `tapRingWidth`, `tapRingAlpha`, `tapArrow?`）。時間はすべてミリ秒、距離は論理 px。
- `guideFrameAt(elapsedMs, params)`: その時刻の `GuideFrame`（`phase` は `'drag'` / `'tap'`、`progress`, `fingerX`, `press`, `ringRadius`, `ringAlpha`, `alpha`）。
- `new GestureGuide(params)`: `advance(dtMs, active?)`, `act()`, `visible`, `elapsedMs`, `frame()`（見えていないときは `null`）。
- `guideMarks(frame, cx, cy, params)`: そのフレームの `GuideMark[]`（`'line'` / `'triangle'` / `'ring'` / `'hand'`、すべて白。`alpha` は全体の不透明度を含む）。
- `createGestureGuideView(scene, params, { depth?, fixed? })`: `draw(guide, cx, cy)`, `clear()`, `destroy()` を持つ `GestureGuideView`。`fixed` で画面に固定（カメラのスクロールの影響を受けない）、`depth` で描画順を指定する。

## テスト

形のデータ（部品・大きさの比・外接矩形）と、`addHand` の描画（影 → 縁取り → 塗りの順、向き・色・影なしの指定）、誘導の動き・表示時間・フェード・操作で消す・停止中は進まない・図形と手、`createGestureGuideView` の描画・消去・破棄を単体テストする。カバレッジはリポジトリ共通の閾値（90%）を守る。
