import type { GameObjects, Scene } from 'phaser';

/**
 * A pointing-hand icon whose fingertip sits at the container's origin (used by the first-operation guide
 * and the Title demo finger). Drawn with Graphics, no image assets; `radius` is the fingertip radius in
 * canvas pixels.
 */
export function createFinger(scene: Scene, radius: number, color: number = 0xffffff): GameObjects.Container {
    const r = radius;
    const draw = (g: GameObjects.Graphics, fill: number) => {
        g.fillStyle(fill, 1);
        g.fillCircle(0, 0, r);
        g.fillRoundedRect(-r * 0.95, 0, r * 1.9, r * 3.1, r * 0.9);
        g.fillEllipse(r * 0.35, r * 3.2, r * 3.0, r * 2.2);
    };
    // A dark offset copy and rim keep the finger readable over light (movable) blocks.
    const shadow = scene.add.graphics();
    draw(shadow, 0x10161f);
    shadow.setAlpha(0.55).setPosition(r * 0.28, r * 0.32);
    const hand = scene.add.graphics();
    draw(hand, color);
    hand.lineStyle(Math.max(2, r * 0.18), 0x10161f, 1);
    hand.strokeCircle(0, 0, r);
    hand.strokeRoundedRect(-r * 0.95, 0, r * 1.9, r * 3.1, r * 0.9);
    // The hand points leftwards at the cell: the fingertip stays on the cell centre and the hand reaches right.
    return scene.add.container(0, 0, [shadow, hand]).setRotation(-Math.PI / 2);
}
