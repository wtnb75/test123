// Scene-side drawing of the hand and the guide. Only types are imported from Phaser, so the package
// has no runtime dependency on it.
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
import { guideMarks, type GuideParams, type GestureGuide } from './guide';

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

const GUIDE_COLOR = 0xffffff;

export interface GuideViewOptions {
    /** Draw order of the marks and the hand; omitted keeps the Scene's default order. */
    depth?: number;
    /** Keep the guide fixed to the screen (not moved by the camera's scroll). */
    fixed?: boolean;
}

/** Draws one guide on a Scene: its marks on a Graphics layer and the fingertip's hand on top. */
export interface GestureGuideView {
    /** Draws the guide's current frame centred at (cx, cy), or hides it when the guide is not showing. */
    draw(guide: GestureGuide, cx: number, cy: number): void;
    /** Hides the guide without waiting for the next draw. */
    clear(): void;
    /** Removes the Graphics layer and the hand from the Scene. */
    destroy(): void;
}

export function createGestureGuideView(
    scene: Scene,
    params: GuideParams,
    options: GuideViewOptions = {},
): GestureGuideView {
    const g = scene.add.graphics();
    const hand = addHand(scene, params.style.finger.size, { angle: params.style.finger.angle ?? 0 }).setVisible(false);
    if (options.depth !== undefined) {
        g.setDepth(options.depth);
        hand.setDepth(options.depth);
    }
    if (options.fixed) {
        g.setScrollFactor(0);
        hand.setScrollFactor(0);
    }
    return {
        draw(guide, cx, cy) {
            g.clear();
            const frame = guide.frame();
            hand.setVisible(false);
            if (!frame) return;
            for (const mark of guideMarks(frame, cx, cy, params)) {
                switch (mark.kind) {
                    case 'line':
                        g.lineStyle(mark.width, GUIDE_COLOR, mark.alpha).lineBetween(mark.x1, mark.y1, mark.x2, mark.y2);
                        break;
                    case 'triangle':
                        g.fillStyle(GUIDE_COLOR, mark.alpha).fillTriangle(...mark.points);
                        break;
                    case 'ring':
                        g.lineStyle(mark.width, GUIDE_COLOR, mark.alpha).strokeCircle(mark.x, mark.y, mark.r);
                        break;
                    case 'hand':
                        hand.setPosition(mark.x, mark.y).setAlpha(mark.alpha).setVisible(true);
                        break;
                }
            }
        },
        clear() {
            g.clear();
            hand.setVisible(false);
        },
        destroy() {
            g.destroy();
            hand.destroy();
        },
    };
}
