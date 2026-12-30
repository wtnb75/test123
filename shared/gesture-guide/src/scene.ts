// Scene-side drawing of the hand. Only types are imported from Phaser, so the package has no runtime
// dependency on it.
import type { GameObjects, Scene } from 'phaser';
import {
    HAND_FILL,
    HAND_OUTLINE,
    HAND_OUTLINE_COLOR,
    HAND_PARTS,
    HAND_SHADOW_ALPHA,
    HAND_SHADOW_COLOR,
    HAND_SHADOW_OFFSET,
    handScale,
} from './hand';

export interface HandOptions {
    /** Clockwise rotation in radians; 0 hangs the hand down (+y) from the fingertip. */
    angle?: number;
    /** Fill colour of the hand (default white). */
    color?: number;
    /** Fill colour of the outline (default dark navy). */
    outline?: number;
    /** Draw the offset dark shadow behind the hand (default true). */
    shadow?: boolean;
}

/**
 * Adds a pointing-hand icon whose fingertip sits at the container's origin. The hand is
 * `size * HAND_LENGTH_RATIO` long from the fingertip and extends downwards (+y) before `angle` is applied;
 * rotate the container or pass `angle` to point it elsewhere. Drawn with Graphics, no image assets.
 */
export function addHand(scene: Scene, size: number, options: HandOptions = {}): GameObjects.Container {
    const { angle = 0, color = HAND_FILL, outline = HAND_OUTLINE_COLOR, shadow = true } = options;
    const scale = handScale(size);
    const fillParts = (g: GameObjects.Graphics, grow: number, fill: number, alpha = 1) => {
        g.fillStyle(fill, alpha);
        for (const part of HAND_PARTS) {
            g.fillRoundedRect(
                (part.x - grow) * scale,
                (part.y - grow) * scale,
                (part.width + grow * 2) * scale,
                (part.height + grow * 2) * scale,
                (part.radius + grow) * scale,
            );
        }
    };
    const objects: GameObjects.GameObject[] = [];
    if (shadow) {
        // One opacity for the whole shadow: per-part alpha would double-blend where the parts overlap.
        const shadowGfx = scene.add.graphics()
            .setPosition(size * HAND_SHADOW_OFFSET.x, size * HAND_SHADOW_OFFSET.y)
            .setAlpha(HAND_SHADOW_ALPHA);
        fillParts(shadowGfx, 0, HAND_SHADOW_COLOR);
        objects.push(shadowGfx);
    }
    const hand = scene.add.graphics();
    // Outline first, then the fill over it, so that the parts merge into one shape.
    fillParts(hand, HAND_OUTLINE, outline);
    fillParts(hand, 0, color);
    objects.push(hand);
    return scene.add.container(0, 0, objects).setRotation(angle);
}
