# gesture-guide

操作の案内を描く共有パッケージです（ゲームではありません。公開の一覧には出ません）。いまは手の絵（指先で対象を指す手）の入口だけを持ちます。

- 手の形（部品・縁取り・影・色）は Phaser に依存しないデータ（`src/hand.ts`）、Phaser での描画は `src/scene.ts`（Phaser は型だけ使う）。`src/index.ts` が手の絵の入口。
- 形は `marumatch` の手（人差し指・他の指 2 本・親指・手のひらの角丸の部品を、縁取り → 塗りの順に描く）を写したもの。部品は重ねて 1 つの手の形に見せる。
- 指先が描画の原点で、向きと大きさを指定できる。
- ゲームごとの写し（`pushline` の `createFinger`、`flipbreak` の `addFinger`）はこれに置き換えた。`marumatch`・`matchello`・`bouncewave`・`first-game` の指はまだ自前のものを持つ。

## 使い方

使うゲームは `package.json` に `"gesture-guide": "workspace:*"` と宣言する。

```ts
import { addHand } from 'gesture-guide';

// 指先を (x, y) に向け、手を下へ 32 px（= 4 × size）伸ばす
const finger = addHand(this, 8).setPosition(x, y).setDepth(depth);
// 手を左へ向ける（手は右へ伸びる）
const pointing = addHand(this, 12, { angle: -Math.PI / 2 });
```

## API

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

## テスト

形のデータ（部品・大きさの比・外接矩形）と、`addHand` の描画（影 → 縁取り → 塗りの順、向き・色・影なしの指定）を単体テストする。カバレッジはリポジトリ共通の閾値（90%）を守る。
