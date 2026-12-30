import { describe, expect, it, vi } from 'vitest';
import { HAND_OUTLINE, HAND_PARTS, HAND_SHADOW_ALPHA, HAND_SHADOW_COLOR, HAND_SHADOW_OFFSET, handScale } from './hand';
import { addHand } from './scene';

function fakeGraphics() {
    const g = {
        fillStyle: vi.fn(),
        fillRoundedRect: vi.fn(),
        setPosition: vi.fn(),
        setAlpha: vi.fn(),
    };
    g.setPosition.mockReturnValue(g);
    g.setAlpha.mockReturnValue(g);
    return g;
}

function fakeScene() {
    const graphics: ReturnType<typeof fakeGraphics>[] = [];
    const layer = { setRotation: vi.fn() };
    layer.setRotation.mockReturnValue(layer);
    const add = {
        graphics: vi.fn(() => {
            const g = fakeGraphics();
            graphics.push(g);
            return g;
        }),
        container: vi.fn().mockReturnValue(layer),
    };
    return { scene: { add } as never, add, graphics, layer };
}

describe('addHand', () => {
    it('draws the shadow, then the dark outline and the white fill with the scaled parts', () => {
        const { scene, add, graphics, layer } = fakeScene();

        const result = addHand(scene, 8);

        expect(result).toBe(layer);
        expect(add.graphics).toHaveBeenCalledTimes(2);
        const [shadow, hand] = graphics;
        const scale = handScale(8);
        // Shadow: the parts in dark, offset towards the lower right.
        expect(shadow.fillStyle).toHaveBeenCalledTimes(1);
        expect(shadow.fillStyle).toHaveBeenCalledWith(HAND_SHADOW_COLOR, 1);
        expect(shadow.setAlpha).toHaveBeenCalledWith(HAND_SHADOW_ALPHA);
        expect(shadow.fillRoundedRect).toHaveBeenCalledTimes(HAND_PARTS.length);
        expect(shadow.fillRoundedRect).toHaveBeenNthCalledWith(
            1,
            HAND_PARTS[0].x * scale,
            HAND_PARTS[0].y * scale,
            HAND_PARTS[0].width * scale,
            HAND_PARTS[0].height * scale,
            HAND_PARTS[0].radius * scale,
        );
        expect(shadow.setPosition).toHaveBeenCalledWith(8 * HAND_SHADOW_OFFSET.x, 8 * HAND_SHADOW_OFFSET.y);
        // Outline first, then the fill over it, so the parts merge into one hand shape.
        expect(hand.fillStyle).toHaveBeenCalledTimes(2);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(1, 0x020617, 1);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(2, 0xffffff, 1);
        expect(hand.fillRoundedRect).toHaveBeenCalledTimes(HAND_PARTS.length * 2);
        expect(hand.fillRoundedRect).toHaveBeenNthCalledWith(
            1,
            (HAND_PARTS[0].x - HAND_OUTLINE) * scale,
            (HAND_PARTS[0].y - HAND_OUTLINE) * scale,
            (HAND_PARTS[0].width + HAND_OUTLINE * 2) * scale,
            (HAND_PARTS[0].height + HAND_OUTLINE * 2) * scale,
            (HAND_PARTS[0].radius + HAND_OUTLINE) * scale,
        );
        expect(hand.fillRoundedRect).toHaveBeenNthCalledWith(
            HAND_PARTS.length + 1,
            HAND_PARTS[0].x * scale,
            HAND_PARTS[0].y * scale,
            HAND_PARTS[0].width * scale,
            HAND_PARTS[0].height * scale,
            HAND_PARTS[0].radius * scale,
        );
        expect(add.container).toHaveBeenCalledWith(0, 0, [shadow, hand]);
        expect(layer.setRotation).toHaveBeenCalledWith(0);
    });

    it('takes the direction, colours and dropping the shadow', () => {
        const { scene, add, graphics, layer } = fakeScene();

        addHand(scene, 7, { angle: -Math.PI / 2, color: 0xffcc00, outline: 0x112233, shadow: false });

        expect(add.graphics).toHaveBeenCalledTimes(1);
        const [hand] = graphics;
        expect(add.container).toHaveBeenCalledWith(0, 0, [hand]);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(1, 0x112233, 1);
        expect(hand.fillStyle).toHaveBeenNthCalledWith(2, 0xffcc00, 1);
        expect(layer.setRotation).toHaveBeenCalledWith(-Math.PI / 2);
    });

    it('uses the image origin for the fingertip and scales the parts with the size', () => {
        const small = fakeScene();
        addHand(small.scene, 4);
        const big = fakeScene();
        addHand(big.scene, 8);
        expect(big.add.container).toHaveBeenCalledWith(0, 0, expect.any(Array));
        const smallWidth = (small.graphics[0].fillRoundedRect.mock.calls[0] as number[])[2];
        const bigWidth = (big.graphics[0].fillRoundedRect.mock.calls[0] as number[])[2];
        expect(bigWidth).toBeCloseTo(2 * smallWidth, 12);
    });
});
